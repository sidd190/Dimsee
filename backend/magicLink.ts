import type { Request, Response, NextFunction, RequestHandler } from 'express';
import type { AuthConfig, ResolvedConfig, Role, OAuthProvider, Sender } from '../types/backend';
import type { Collection, ObjectId } from 'mongodb';
type Link = { _id: ObjectId; email: string; hash: string; expiresAt: Date };
'use strict';

const { randomBytes, createHash } = require('node:crypto');
const { z } = require('zod');
import express from 'express';
const { challengeMfa } = require('./strongAuth');
const { sessionUser } = require('./sessionUser');
const User = require('./models/User');
const { setAuthCookies } = require('./routes/auth');

const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const invalid = (res: Response) => res.status(400).json({ success: false, message: 'Invalid or expired link.' });

function validateMagicLink(config: NonNullable<AuthConfig['magicLink']>, settings: ResolvedConfig) {
  if (typeof config.send !== 'function') throw new TypeError('magicLink.send must be a function');
  const target = new URL(config.verifyUrl);
  if (target.origin !== settings.corsOrigin || target.username || target.password || target.search || target.hash ||
    !['http:', 'https:'].includes(target.protocol)) {
    throw new Error('magicLink.verifyUrl must use corsOrigin with no credentials, query or fragment');
  }
  return { send: config.send, verifyUrl: target.href };
}

function magicLinkRouter(collection: Promise<Collection<Link>>, { send, verifyUrl }: NonNullable<AuthConfig['magicLink']>, onEvent: ResolvedConfig['onEvent']) {
  const router = express.Router();

  async function deliver(email: string) {
    const user = await User.findOne({ email }).select('_id').lean();
    if (!user) return;
    const tokens = await collection;
    const token = randomBytes(32).toString('base64url');
    const hash = digest(token);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await tokens.replaceOne({ _id: user._id }, { email, hash, expiresAt }, { upsert: true });
    try {
      await send({ to: email, url: verifyUrl + '#token=' + token, expiresAt });
    } catch (error) {
      await tokens.deleteOne({ _id: user._id, hash });
      throw error;
    }
  }

  router.post('/send', (req, res) => {
    const parsed = z.string().trim().max(254).email().safeParse(req.body?.email);
    if (!parsed.success) return res.status(400).json({ success: false, message: 'Enter a valid email.' });
    res.status(202).json({ success: true, message: 'If the account exists, check your inbox.' });
    deliver(parsed.data).catch(() => onEvent({ type: 'magic-link.delivery-failed' }));
  });

  // A mail scanner following a URL must not consume the credential.
  router.post('/verify', async (req, res) => {
    const token = req.body?.token;
    if (typeof token !== 'string' || !/^[a-zA-Z0-9_-]{43}$/.test(token)) return invalid(res);
    try {
      const tokens = await collection;
      const record = await tokens.findOneAndDelete(
        { hash: digest(token), expiresAt: { $gt: new Date() } }, { includeResultMetadata: false }
      );
      if (!record) return invalid(res);
      const user = await User.findOne({ _id: record._id, email: record.email });
      if (!user) return invalid(res);
      if (user.mfaEnabled) return await challengeMfa(req, res, user);
      await new Promise<void>((resolve, reject) => req.login(user, error => error ? reject(error) : resolve()));
      await setAuthCookies(req, res, user);
      return res.json({ success: true, user: sessionUser(req, user) });
    } catch {
      onEvent({ type: 'magic-link.verification-failed' });
      if (req.user) await new Promise<void>(resolve => req.logout(() => resolve()));
      return res.status(503).json({ success: false, message: 'Request a new link and try again.' });
    }
  });
  return router;
}

module.exports = { validateMagicLink, magicLinkRouter };
