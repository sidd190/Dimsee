const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const mongoose = require('mongoose');
const request = require('supertest');
const { createAuthBackend, User } = require('dimsee/backend');

async function verify() {
  const url = new URL(process.env.DIMSEE_TEST_MONGO_URI);
  assert.equal(url.protocol, 'mongodb:');
  assert.equal(url.hostname, '127.0.0.1');
  url.pathname = `/dimsee_smoke_${randomBytes(8).toString('hex')}`;

  try {
    const app = createAuthBackend({ mongoUri: url.href, bcryptCost: 10, sessionFields: user => ({ label: user.username.toUpperCase() }) });
    await app.locals.ready;
    await User.init();

    const browser = request.agent(app);
    const password = 'a new test passphrase';
    const identity = { username: 'smoke_user', email: 'smoke@example.test', password };
    const signup = await browser.post('/api/auth/signup').send({
      ...identity, confirmPassword: password
    }).expect(200);
    assert.equal(signup.body.user.email, identity.email);
    assert.deepEqual(signup.body.user.custom, { label: 'SMOKE_USER' });
    assert.equal(signup.body.user.refreshToken, undefined);
    assert.equal(signup.body.user.authSessions, undefined);
    const row = await User.findOne({ email: identity.email }).select('+authSessions').lean();
    assert.equal(row.refreshToken, undefined);
    assert.match(row.authSessions[0].digest, /^[a-f0-9]{64}$/);
    assert.notEqual(row.password, password);
    assert.equal(require('bcryptjs').getRounds(row.password), 10);

    await browser.get('/api/auth/me').expect(200);
    await browser.get('/api/protected').expect(200);
    const second = request.agent(app);
    const signin = await second.post('/api/auth/signin').send(identity).expect(200);
    const refresh = signup.headers['set-cookie'].find(value => value.startsWith('refreshToken='));
    const cookie = refresh.split(';')[0];
    const responses = await Promise.all([1, 2].map(() =>
      request(app).post('/api/auth/refresh-token').set('Cookie', cookie)));
    assert.deepEqual(responses.map(result => result.status).sort(), [200, 401]);

    // A concurrent replay invalidates all descendants, including the
    // winning response. An independent login must continue working.
    const winner = responses.find(result => result.status === 200);
    await request(app).get('/api/protected')
      .set('Authorization', 'Bearer ' + winner.body.accessToken).expect(401);
    await browser.get('/api/auth/me').expect(401);
    await browser.get('/api/protected').expect(401);
    await second.get('/api/auth/me').expect(200);
    await second.get('/api/protected').expect(200);
    const activeCookie = signin.headers['set-cookie']
      .find(value => value.startsWith('refreshToken=')).split(';')[0];
    const activeAccess = signin.headers['set-cookie']
      .find(value => value.startsWith('authToken=')).split(';')[0];
    await second.post('/api/auth/signout').expect(200);
    await second.get('/api/auth/me').expect(401);
    await request(app).get('/api/protected').set('Cookie', activeAccess).expect(401);
    await request(app).post('/api/auth/refresh-token').set('Cookie', activeCookie).expect(401);
    console.log('MongoDB auth smoke passed: signup, session, protected route, concurrent refresh, signin and signout.');
  } finally {
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === url.pathname.slice(1)) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
}

verify().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
