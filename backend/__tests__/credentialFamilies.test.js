const { randomBytes } = require('node:crypto');
const { issueTokens, verifyToken, startFamily } = require('../services/credentials');
const User = require('../models/User');

const config = {
  jwtSecret: randomBytes(48).toString('hex'), jwtRefreshSecret: randomBytes(48).toString('hex'),
  jwtIssuer: 'dimsee', jwtAudience: 'dimsee-api'
};

it('scopes token claims to the configured issuer, audience and purpose', () => {
  const id = new User().id;
  const { accessToken, refreshToken, family } = issueTokens(id, config);
  expect(family.digest).toMatch(/^[0-9a-f]{64}$/);
  expect(new User({ authSessions: [family] }).toJSON()).not.toHaveProperty('authSessions');
  for (const [kind, value] of [['access', accessToken], ['refresh', refreshToken]]) {
    expect(verifyToken(value, kind, config)).toMatchObject({ userId: id, sid: family.sid, kind });
    expect(verifyToken(value, kind, { ...config, jwtAudience: 'another' })).toBeNull();
    expect(verifyToken(value, kind, { ...config, jwtIssuer: 'another' })).toBeNull();
  }
  expect(verifyToken(accessToken, 'refresh', { ...config, jwtRefreshSecret: config.jwtSecret })).toBeNull();
});

it('fails closed if the account disappears during sign-in', async () => {
  const update = jest.spyOn(User, 'updateOne').mockResolvedValue({ matchedCount: 0 });
  try {
    await expect(startFamily(new User().id, {})).rejects.toThrow('User unavailable');
  } finally {
    update.mockRestore();
  }
});
