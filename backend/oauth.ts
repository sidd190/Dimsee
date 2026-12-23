import type { Request, Response, NextFunction, RequestHandler } from 'express';
import type { AuthConfig, ResolvedConfig, Role, OAuthProvider, Sender } from '../types/backend';

type Provider = 'github' | 'google';
type Profile = { id: string | number; email?: string | false };
'use strict';

const { randomBytes } = require('node:crypto');
const User = require('./models/User');

const providers = {
  google: {
    issuer: 'https://accounts.google.com',
    authorization_endpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
    token_endpoint: 'https://oauth2.googleapis.com/token',
    scope: 'https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile'
  },
  github: {
    issuer: 'https://github.com',
    authorization_endpoint: 'https://github.com/login/oauth/authorize',
    token_endpoint: 'https://github.com/login/oauth/access_token',
    scope: 'read:user user:email'
  }
};

async function read(url: string, token: string) {
  const response = await fetch(url, {
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
    redirect: 'error', signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw Error('Provider profile unavailable');
  return response.json();
}

async function identity(provider: Provider, token: string): Promise<Profile> {
  if (provider === 'google') {
    const profile = await read('https://www.googleapis.com/oauth2/v2/userinfo', token);
    return { id: profile.id, email: profile.verified_email === true && profile.email };
  }
  const profile = await read('https://api.github.com/user', token);
  const emails = await read('https://api.github.com/user/emails', token);
  return { id: profile.id, email: emails.find((item: { primary: boolean; verified: boolean }) => item.primary && item.verified)?.email };
}

async function resolveUser(provider: Provider, profile: Profile) {
  if (!profile.id || !['string', 'number'].includes(typeof profile.id)) return null;
  const key = provider + 'Id';
  const linked = await User.findOne({ [key]: String(profile.id) });
  if (linked) return linked;
  const email = profile.email;
  if (typeof email !== 'string' || !email || await User.exists({ email })) return null;
  const prefix = email.split('@')[0].replace(/[^a-z0-9_]/gi, '').slice(0, 12);
  return User.create({
    username: prefix + '_' + randomBytes(4).toString('hex'),
    email, verifiedEmail: email, emailVerifiedAt: new Date(),
    [key]: String(profile.id), authMethod: provider, hasPassword: false
  });
}

function createOAuth(provider: Provider, { clientId, clientSecret, callbackURL }: Required<OAuthProvider>, production: boolean) {
  const server = providers[provider];
  const client = { client_id: clientId };
  const key = provider === 'google' ? 'googleFlow' : 'githubFlow';
  if (production && (!URL.canParse(callbackURL) || new URL(callbackURL).protocol !== 'https:')) {
    throw Error('Production OAuth requires an absolute HTTPS callbackURL');
  }
  return {
    async start(req: Request, destination: string | null) {
      const oauth = await import('oauth4webapi');
      const state = oauth.generateRandomState();
      const verifier = oauth.generateRandomCodeVerifier();
      const callback = new URL(callbackURL, req.protocol + '://' + req.get('host')).href;
      const url = new URL(server.authorization_endpoint);
      url.search = new URLSearchParams({
        client_id: clientId, redirect_uri: callback, response_type: 'code', scope: server.scope,
        state, code_challenge_method: 'S256', code_challenge: await oauth.calculatePKCECodeChallenge(verifier)
      }).toString();
      req.session[key] = { state, verifier, callback, destination, expires: Date.now() + 300000 };
      return url.href;
    },
    async finish(req: Request) {
      const flow = req.session[key];
      delete req.session[key];
      if (!flow || flow.expires <= Date.now()) throw Error('Expired sign-in');
      const oauth = await import('oauth4webapi');
      const query = new URL(req.originalUrl, flow.callback).searchParams;
      const params = oauth.validateAuthResponse(server, client, query, flow.state);
      const response = await oauth.authorizationCodeGrantRequest(
        server, client, oauth.ClientSecretPost(clientSecret), params, flow.callback, flow.verifier,
        { signal: AbortSignal.timeout(8000) }
      );
      const tokens = await oauth.processAuthorizationCodeResponse(server, client, response);
      const user = await resolveUser(provider, await identity(provider, tokens.access_token));
      if (!user) throw Error('Provider account unavailable');
      return { user, destination: flow.destination };
    }
  };
}

module.exports = { createOAuth };
