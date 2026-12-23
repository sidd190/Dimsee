const { createHash, randomUUID } = require('node:crypto');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

// A family identifies one browser login across rotations. MongoDB checks the
// family on every access so all replicas observe a logout, without local caches.
const digest = token => createHash('sha256').update(token).digest('hex');
const legacyMatch = token => ({ $in: [digest(token), token] });
const claims = config => ({
  ...(config.jwtIssuer && { issuer: config.jwtIssuer }),
  ...(config.jwtAudience && { audience: config.jwtAudience })
});

function issueTokens(userId, config, sid = randomUUID()) {
  const sign = (kind, key, expiresIn) => jwt.sign(
    { userId: String(userId), sid, kind }, key,
    { ...claims(config), expiresIn, jwtid: randomUUID(), algorithm: 'HS256' }
  );
  const accessToken = sign('access', config.jwtSecret, config.jwtExpiry || '15m');
  const refreshToken = sign('refresh', config.jwtRefreshSecret, config.jwtRefreshExpiry || '7d');
  const expiresAt = new Date(jwt.decode(refreshToken).exp * 1000);
  return { accessToken, refreshToken, family: { sid, digest: digest(refreshToken), expiresAt } };
}

function verifyToken(token, kind, config) {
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

const sessionFilter = (id, sid) => ({
  _id: id, authSessions: { $elemMatch: { sid, expiresAt: { $gt: new Date() } } }
});

// The record lives on the user. Signup, rotation and credential changes each
// need one atomic write, including on standalone MongoDB without transactions.
const append = family => ({ authSessions: { $each: [family], $slice: -16 } });

async function startFamily(userId, family) {
  const result = await User.updateOne(
    { _id: userId }, { $push: append(family), $unset: { refreshToken: 1 } }
  );
  if (!result.matchedCount) throw new Error('User unavailable');
}

const revokeFamily = (id, sid) => User.updateOne(
  { _id: id }, { $pull: { authSessions: { sid } } }
);

async function rotate(token, config) {
  const data = verifyToken(token, 'refresh', config);
  if (!data || !/^[0-9a-f]{24}$/i.test(data.userId)) return null;
  const { userId, sid } = data;
  const tokens = issueTokens(userId, config, sid);
  if (!sid) {
    const result = await User.updateOne(
      { _id: userId, refreshToken: legacyMatch(token) },
      { $push: append(tokens.family), $unset: { refreshToken: 1 } }
    );
    return result.modifiedCount === 1 ? tokens : null;
  }
  const filter = sessionFilter(userId, sid);
  filter.authSessions.$elemMatch.digest = digest(token);
  const result = await User.updateOne(filter, { $set: { 'authSessions.$': tokens.family } });
  if (result.modifiedCount === 1) return tokens;

  // A valid, superseded token is a replay, including racing requests. Invalidate
  // its descendants, never a later, independent login on the same account.
  const revoked = await revokeFamily(userId, sid);
  if (revoked.modifiedCount) config.onEvent?.({ type: 'refresh.replay' });
  return null;
}

module.exports = { issueTokens, verifyToken, legacyMatch, sessionFilter, startFamily, revokeFamily, rotate };
