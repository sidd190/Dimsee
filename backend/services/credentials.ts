import { write } from './write';
import type { ResolvedConfig, TTL } from '../../types/backend';
interface LoginFamily { sid: string; digest: string; expiresAt: Date }
type Kind = 'access' | 'refresh';
type Id = string | import('mongoose').Types.ObjectId;
const { createHash, randomUUID } = require('node:crypto');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

// A family identifies one browser login across rotations. MongoDB checks the
// family on every access so all replicas observe a logout, without local caches.
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const legacyMatch = (token: string) => ({ $in: [digest(token), token] });
const claims = (config: ResolvedConfig) => ({
  ...(config.jwtIssuer && { issuer: config.jwtIssuer }),
  ...(config.jwtAudience && { audience: config.jwtAudience })
});

function issueTokens(userId: Id, config: ResolvedConfig, sid: string = randomUUID()) {
  const sign = (kind: Kind, key: string | undefined, expiresIn: TTL) => jwt.sign(
    { userId: String(userId), sid, kind }, key,
    { ...claims(config), expiresIn, jwtid: randomUUID(), algorithm: 'HS256' }
  );
  const accessToken = sign('access', config.jwtSecret, config.jwtExpiry || '15m');
  const refreshToken = sign('refresh', config.jwtRefreshSecret, config.jwtRefreshExpiry || '7d');
  const expiresAt = new Date(jwt.decode(refreshToken).exp * 1000);
  return { accessToken, refreshToken, family: { sid, digest: digest(refreshToken), expiresAt } };
}

function verifyToken(token: unknown, kind: Kind, config: ResolvedConfig) {
  if (!token || typeof token !== 'string') return null;
  try {
    const key = kind === 'access' ? config.jwtSecret : config.jwtRefreshSecret;
    const data = jwt.verify(token, key, { ...claims(config), algorithms: ['HS256'] });
    if (!data || typeof data.userId !== 'string' || !data.userId) return null;
    if (data.sid === undefined && data.kind === undefined) return data; // Legacy JWT.
    return data.kind === kind && typeof data.sid === 'string' && data.sid ? data : null;
  } catch {
    return null;
  }
}

const sessionFilter = (id: Id, sid: string) => ({
  _id: id, authSessions: { $elemMatch: { sid, expiresAt: { $gt: new Date() } } }
});

// The record lives on the user. Signup, rotation and credential changes each
// need one atomic write, including on standalone MongoDB without transactions.
const append = (family: LoginFamily) => ({ authSessions: { $each: [family], $slice: -16 } });

async function startFamily(userId: Id, family: LoginFamily) {
  const result = await User.updateOne(
    { _id: userId }, { $push: append(family), $unset: { refreshToken: 1 } }
  );
  if (!result.matchedCount) throw new Error('User unavailable');
}

const revokeFamily = (id: Id, sid: string) => User.updateOne(
  { _id: id }, { $pull: { authSessions: { sid } } }
);

async function rotate(token: string, config: ResolvedConfig) {
  const data = verifyToken(token, 'refresh', config);
  if (!data || !/^[0-9a-f]{24}$/i.test(data.userId)) return null;
  const { userId, sid } = data;
  const tokens = issueTokens(userId, config, sid);
  const result = await write(async session => {
    if (!sid) {
      const migrated = await User.updateOne(
        { _id: userId, refreshToken: legacyMatch(token) },
        { $push: append(tokens.family), $unset: { refreshToken: 1 } }, { session }
      );
      return migrated.modifiedCount ? 'rotated' : 'invalid';
    }
    const filter = sessionFilter(userId, sid);
    Object.assign(filter.authSessions.$elemMatch, { digest: digest(token) });
    const updated = await User.updateOne(filter, { $set: { 'authSessions.$': tokens.family } }, { session });
    if (updated.modifiedCount) return 'rotated';
    // A superseded token revokes only its own login family.
    const revoked = await User.updateOne({ _id: userId }, { $pull: { authSessions: { sid } } }, { session });
    return revoked.modifiedCount ? 'replayed' : 'invalid';
  });
  if (result === 'replayed') config.onEvent?.({ type: 'refresh.replay' });
  return result === 'rotated' ? tokens : null;
}

module.exports = { issueTokens, verifyToken, legacyMatch, sessionFilter, startFamily, revokeFamily, rotate };
