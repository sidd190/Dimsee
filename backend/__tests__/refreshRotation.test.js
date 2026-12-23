const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { createHash } = require('node:crypto');
const User = require('../models/User');
const authRoutes = require('../routes/auth');

const userId = '507f1f77bcf86cd799439011';
const config = { jwtSecret: 'test-access', jwtRefreshSecret: 'test-refresh' };

function createApp() {
  const app = express();
  app.locals.authConfig = config;
  app.use(express.json());
  app.use(require('cookie-parser')());
  app.use((req, res, next) => {
    req.logout = (callback) => callback();
    next();
  });
  app.use('/api/auth', authRoutes);
  return app;
}

afterEach(() => jest.restoreAllMocks());

it('migrates a legacy token and allows a single concurrent winner', async () => {
  const legacyToken = jwt.sign({ userId }, config.jwtRefreshSecret, { expiresIn: '1m' });
  let stored = legacyToken;
  jest.spyOn(User, 'updateOne').mockImplementation(async (filter, update) => {
    if (filter.refreshToken) {
      if (!filter.refreshToken.$in.includes(stored)) return { modifiedCount: 0 };
      stored = update.$push.authSessions.$each[0].digest;
    } else {
      if (filter.authSessions.$elemMatch.digest !== stored) return { modifiedCount: 0 };
      stored = update.$set['authSessions.$'].digest;
    }
    return { modifiedCount: 1 };
  });
  const api = request(createApp());
  const results = await Promise.all([1, 2].map(() =>
    api.post('/api/auth/refresh-token').send({ refreshToken: legacyToken })));
  expect(results.map(result => result.status).sort()).toEqual([200, 401]);

  const winner = results.find(result => result.status === 200);
  const cookies = winner.headers['set-cookie'];
  const rotated = cookies.find(cookie => cookie.startsWith('refreshToken=')).split(';')[0].split('=')[1];
  expect(rotated).not.toBe(legacyToken);
  expect(stored).toBe(createHash('sha256').update(rotated).digest('hex'));
  expect(new User({ password: 'private', refreshToken: stored }).toJSON()).not.toHaveProperty('refreshToken');
  expect((await api.post('/api/auth/refresh-token').send({ refreshToken: rotated })).status).toBe(200);
});

it('revokes only the submitted refresh token at signout', async () => {
  const update = jest.spyOn(User, 'updateOne').mockResolvedValue({ modifiedCount: 1 });
  const token = jwt.sign({ userId }, config.jwtRefreshSecret);
  const result = await request(createApp()).post('/api/auth/signout').set('Cookie', `refreshToken=${token}`);
  expect(result.status).toBe(200);
  expect(update).toHaveBeenCalledWith(
    { refreshToken: { $in: [createHash('sha256').update(token).digest('hex'), token] } },
    { $unset: { refreshToken: 1 } }
  );
});
