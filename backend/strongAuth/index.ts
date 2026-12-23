import express, { type Request, type Response, type RequestHandler } from 'express';
import { rateLimit, type Store } from 'express-rate-limit';
import type { Mongoose } from 'mongoose';
import type { AuthConfig, ResolvedConfig } from '../../types/backend';
import type { Issue, Challenge, Key, Pending, Operation } from './state';
import { User } from './state';
import { sessionUser } from '../sessionUser';
import { randomBytes } from 'node:crypto';
import { digest, enroll, checkStep, recoveryCodes, type MfaOptions } from './factor';
import { passkeyRoutes, validateRP } from './passkeys';
const MongoRateStore = require('../mongoRateStore');

const invalid = (res: Response) => res.status(401).json({ success: false, message: 'Code or challenge invalid. Try another code or sign in again.' });
const busy = (res: Response) => res.status(503).json({ success: false, message: 'Authentication method unavailable.' });
const denied = (res: Response) => res.status(403).json({ success: false, message: 'Sign in again before managing your credentials.' });
const recent: RequestHandler = (req, res, next) => req.isAuthenticated() &&
  (req.session.authenticatedAt ?? 0) > Date.now() - 600000 ? next() : denied(res);
const operation: Operation = handler => (req, res, next) => {
  Promise.resolve(handler(req as Parameters<typeof handler>[0], res)).catch(next);
};
const regenerate = (req: Request) => new Promise<void>((resolve, reject) =>
  req.session.regenerate(error => error ? reject(error) : resolve()));

// Nothing that represents an authenticated account is attached to this session
// until a second factor has been checked.
export async function challengeMfa(req: Request, res: Response, user: Express.User, redirect?: string) {
  const service: { mfa?: boolean; issue?: Issue } = req.app.locals.strongAuth;
  if (!service?.mfa || !service.issue) return busy(res);
  await regenerate(req);
  await service.issue(req, 'signin', { owner: user.id });
  if (redirect) {
    const target = new URL(redirect, req.app.locals.authConfig.corsOrigin);
    if (target.origin !== req.app.locals.authConfig.corsOrigin) return denied(res);
    target.hash = 'dimsee-mfa';
    res.redirect(target.href);
    return res;
  }
  return res.status(202).json({ success: false, mfaRequired: true });
}

export function strongAuth(
  config: AuthConfig,
  settings: Pick<ResolvedConfig, 'corsOrigin' | 'sharedRateLimit'>,
  setAuthCookies: (req: Request, res: Response, user: Express.User) => Promise<void>,
  database: Promise<Mongoose>
) {
  const { passkeys, mfa } = config;
  const router = express.Router();
  if (!mfa && !passkeys) return { router, ready: Promise.resolve() };
  if (mfa && (!Buffer.isBuffer(mfa.encryptionKey) || mfa.encryptionKey.length !== 32 ||
      typeof mfa.issuer !== 'string' || !mfa.issuer.trim())) {
    throw new TypeError('Set mfa.issuer and an independent 32-byte Buffer as mfa.encryptionKey');
  }
  if (!settings.corsOrigin) throw new TypeError('Set corsOrigin before configuring login factors.');
  if (passkeys) validateRP(passkeys, settings.corsOrigin);

  const ready = database.then(async db => {
    const challenges = db.connection.db!.collection<Challenge>('dimsee_challenges');
    const keys = db.connection.db!.collection<Key>('dimsee_passkeys');
    await challenges.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    if (passkeys) await keys.createIndex({ owner: 1 });
    return { challenges, keys };
  });

  function limiter(scope: string) {
    const counters = settings.sharedRateLimit && database.then(db =>
      db.connection.db!.collection('dimsee_rate_limits'));
    return rateLimit({
      windowMs: 60000, max: 12,
      ...(counters && { store: new MongoRateStore(counters) as Store }),
      keyGenerator: req => scope + ':' + req.ip,
      standardHeaders: true, legacyHeaders: false,
      message: { success: false, message: 'Too many attempts. Wait a minute before trying again.' }
    });
  }

  const challengeId = (req: Request, purpose: string) => digest(purpose + ':' + req.sessionID);
  async function issue(req: Request, purpose: string, record: Pending) {
    Object.assign(req.session, { strongAuth: true });
    const { challenges } = await ready;
    const _id = challengeId(req, purpose);
    await challenges.replaceOne({ _id }, {
      ...record, nonce: randomBytes(24).toString('hex'), attempts: 0, expiresAt: new Date(Date.now() + 300000)
    }, { upsert: true });
  }
  async function consume(req: Request, purpose: string) {
    const { challenges } = await ready;
    return challenges.findOneAndDelete({ _id: challengeId(req, purpose), expiresAt: { $gt: new Date() } });
  }
  async function finish(req: Request, res: Response, user: Express.User) {
    await new Promise<void>((resolve, reject) => req.login(user, (error: unknown) => error ? reject(error) : resolve()));
    req.session.authenticatedAt = Date.now();
    try {
      await setAuthCookies(req, res, user);
      return res.json({ success: true, user: sessionUser(req, user) });
    } catch (error) {
      await new Promise(resolve => req.logout(resolve));
      throw error;
    }
  }

  router.get('/security', operation(async (req, res) => {
    if (!req.isAuthenticated()) return denied(res);
    const { keys } = await ready;
    const devices = passkeys ? await keys.find({ owner: req.user.id }, {
      projection: { name: 1, createdAt: 1, lastUsedAt: 1 }
    }).toArray() : [];
    const owner = await User.findById(req.user.id).select('mfaEnabled +mfa');
    if (!owner) return denied(res);
    return res.json({
      success: true, passkeys: Boolean(passkeys), devices,
      mfa: Boolean(mfa), enabled: Boolean(owner.mfaEnabled), remaining: owner.mfa?.recovery.length ?? 0
    });
  }));

  if (mfa) {
    router.use('/mfa', limiter('mfa'));
    router.post('/mfa/enroll', recent, operation(async (req, res) => {
      if (req.user.mfaEnabled) return denied(res);
      const { sealed, uri, secret } = enroll(mfa, req.user.id, req.user.email);
      await issue(req, 'enroll', { sealed, owner: req.user.id });
      return res.json({ success: true, uri, secret });
    }));

    router.post('/mfa/confirm', recent, operation(async (req, res) => {
      const pending = await consume(req, 'enroll');
      if (!pending?.sealed || pending.owner !== req.user.id) return invalid(res);
      const lastStep = checkStep(mfa, pending.owner, pending.sealed, readCode(req));
      if (lastStep === null) return invalid(res);
      const { codes, recovery } = recoveryCodes();
      const result = await User.updateOne({ _id: pending.owner, mfaEnabled: { $ne: true } }, {
        $set: { mfaEnabled: true, mfa: { sealed: pending.sealed, lastStep, recovery } },
        ...invalidateOtherSessions(req)
      });
      if (!result.modifiedCount) return denied(res);
      return res.json({ success: true, codes });
    }));

    router.post('/mfa/verify', operation(async (req, res) => {
      const { challenges } = await ready;
      const pending = await challenges.findOneAndUpdate({
        _id: challengeId(req, 'signin'), expiresAt: { $gt: new Date() }, attempts: { $lt: 5 }
      }, { $inc: { attempts: 1 } });
      if (!pending?.owner) return invalid(res);
      const proof = await verifyCode(mfa, pending.owner, readCode(req));
      if (!proof) return invalid(res);
      if (!(await challenges.deleteOne({ _id: pending._id, nonce: pending.nonce })).deletedCount) return invalid(res);
      const user = await User.findOneAndUpdate(proof.filter, proof.update, { returnDocument: 'after' });
      if (!user) return invalid(res);
      return finish(req, res, user as unknown as Express.User);
    }));

    router.post('/mfa/recovery', recent, operation(async (req, res) => {
      const proof = await verifyCode(mfa, req.user.id, readCode(req));
      if (!proof || !proof.update.$set) return invalid(res);
      const { codes, recovery } = recoveryCodes();
      const result = await User.updateOne(proof.filter, { $set: { ...proof.update.$set, 'mfa.recovery': recovery } });
      if (!result.modifiedCount) return invalid(res);
      return res.json({ success: true, codes });
    }));

    router.post('/mfa/disable', recent, operation(async (req, res) => {
      const proof = await verifyCode(mfa, req.user.id, readCode(req));
      if (!proof) return invalid(res);
      const result = await User.updateOne(proof.filter, {
        ...invalidateOtherSessions(req), $set: { mfaEnabled: false }, $unset: { mfa: 1, refreshToken: 1 }
      });
      if (!result.modifiedCount) return invalid(res);
      return res.json({ success: true });
    }));
  }

  if (passkeys) {
    router.use('/passkeys', limiter('passkey'));
    passkeyRoutes(router, {
      passkeys, origin: settings.corsOrigin, ready, challengeMfa,
      issue, consume, finish, invalid, recent, operation
    });
  }
  return { router, ready, issue, mfa: Boolean(mfa) };
}

function invalidateOtherSessions(req: Request) {
  return {
    $pull: { authSessions: { sid: { $ne: req.session.passport!.user!.sid } } },
    $unset: { refreshToken: 1 }
  };
}

function readCode(req: Request) {
  return typeof req.body?.code === 'string' ? req.body.code.trim() : '';
}

async function verifyCode(mfa: MfaOptions, owner: string, code: string) {
  const user = await User.findById(owner).select('mfaEnabled +mfa');
  if (!user?.mfaEnabled || !user.mfa) return null;
  const filter: Record<string, unknown> = { _id: owner, mfaEnabled: true, 'mfa.sealed': user.mfa.sealed };
  if (/^[a-f0-9]{32}$/i.test(code)) {
    const hash = digest(code.toLowerCase());
    if (!user.mfa.recovery.includes(hash)) return null;
    return { filter: { ...filter, 'mfa.recovery': hash }, update: { $pull: { 'mfa.recovery': hash } } };
  }
  const step = checkStep(mfa, owner, user.mfa.sealed, code);
  if (step === null || step <= user.mfa.lastStep) return null;
  filter['mfa.lastStep'] = { $lt: step };
  return { filter, update: { $set: { 'mfa.lastStep': step } } };
}
