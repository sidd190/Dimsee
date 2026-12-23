import type { Router, Request, Response, RequestHandler } from 'express';
import type { AuthConfig } from '../../types/backend';
import type { Ready, Issue, Complete, Challenge, Operation } from './state';
import { User } from './state';
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse
} from '@simplewebauthn/server';

type Passkeys = NonNullable<AuthConfig['passkeys']>;
interface Services {
  passkeys: Passkeys;
  origin: string;
  ready: Ready;
  issue: Issue;
  challengeMfa: Complete;
  consume: (req: Request, purpose: string) => Promise<Challenge | null>;
  finish: Complete;
  invalid: (res: Response) => Response;
  recent: RequestHandler;
  operation: Operation;
}

export function validateRP({ rpID, rpName }: Passkeys, origin: string) {
  const url = new URL(origin);
  if (origin !== url.origin || !rpName || typeof rpName !== 'string' ||
      !rpID || typeof rpID !== 'string' || !/^[a-z0-9.-]+$/.test(rpID) ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === 'localhost')) ||
      (url.hostname !== rpID && !url.hostname.endsWith('.' + rpID))) {
    throw new TypeError('Set passkeys.rpName and passkeys.rpID for the trusted HTTPS origin or localhost.');
  }
}

export function passkeyRoutes(router: Router, {
  passkeys: { rpID, rpName }, origin, ready, challengeMfa,
  issue, consume, finish, invalid, recent, operation
}: Services) {
  const policy = { expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true };

  router.post('/passkeys/register/options', recent, operation(async (req, res) => {
    const { keys } = await ready;
    const existing = await keys.find({ owner: req.user.id }, { projection: { _id: 1 } }).toArray();
    if (existing.length >= 16) return res.status(409).json({ success: false, message: 'Remove a passkey first.' });
    const options = await generateRegistrationOptions({
      rpName, rpID, userName: req.user.email, userID: Buffer.from(req.user.id),
      attestationType: 'none', excludeCredentials: existing.map(key => ({ id: key._id })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' }
    });
    await issue(req, 'register', { owner: req.user.id, challenge: options.challenge });
    return res.json(options);
  }));

  router.post('/passkeys/register', recent, operation(async (req, res) => {
    const pending = await consume(req, 'register');
    if (!pending?.challenge || pending.owner !== req.user.id) return invalid(res);
    const result = await verifyRegistrationResponse({
      ...policy, response: req.body?.response, expectedChallenge: pending.challenge
    }).catch(() => null);
    if (!result?.verified) return invalid(res);
    const { credential } = result.registrationInfo;
    const name = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 64) : '';
    const { keys } = await ready;
    try {
      await keys.insertOne({
        _id: credential.id, owner: req.user.id, name: name || 'My passkey', createdAt: new Date(),
        publicKey: Buffer.from(credential.publicKey).toString('base64url'), counter: credential.counter
      });
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 11000) throw error;
      return res.status(409).json({ success: false, message: 'That passkey is already registered.' });
    }
    return res.json({ success: true });
  }));

  router.post('/passkeys/login/options', operation(async (req, res) => {
    const options = await generateAuthenticationOptions({ rpID, userVerification: 'required' });
    await issue(req, 'login', { challenge: options.challenge });
    return res.json(options);
  }));

  router.post('/passkeys/login', operation(async (req, res) => {
    const pending = await consume(req, 'login');
    const response = req.body?.response;
    if (!pending?.challenge || typeof response?.id !== 'string') return invalid(res);
    const { keys } = await ready;
    const key = await keys.findOne({ _id: response.id });
    if (!key || response.response?.userHandle !== Buffer.from(key.owner).toString('base64url')) return invalid(res);
    const result = await verifyAuthenticationResponse({
      ...policy, response, expectedChallenge: pending.challenge,
      credential: { id: key._id, publicKey: Buffer.from(key.publicKey, 'base64url'), counter: key.counter }
    }).catch(() => null);
    if (!result?.verified) return invalid(res);
    const changed = await keys.updateOne(
      { _id: key._id, owner: key.owner, counter: key.counter },
      { $set: { counter: result.authenticationInfo.newCounter, lastUsedAt: new Date() } }
    );
    if (!changed.matchedCount) return invalid(res);
    const user = await User.findById(key.owner);
    if (!user) return invalid(res);
    if (user.mfaEnabled) return challengeMfa(req, res, user as unknown as Express.User);
    return finish(req, res, user as unknown as Express.User);
  }));

  router.post('/passkeys/remove', recent, operation(async (req, res) => {
    const { keys } = await ready;
    if (typeof req.body?.id !== 'string') return invalid(res);
    const owner = req.user.id;
    if (!req.user.hasPassword && !req.user.googleId && !req.user.githubId &&
      await keys.countDocuments({ owner }) < 2) {
      return res.status(409).json({ success: false, message: 'Register a replacement passkey first.' });
    }
    const result = await keys.deleteOne({ _id: req.body.id, owner });
    if (!result.deletedCount) return invalid(res);
    return res.json({ success: true });
  }));
}
