const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { setTimeout: wait } = require('node:timers/promises');
const mongoose = require('mongoose');
const request = require('supertest');
const { createAuthBackend, User } = require('dimsee/backend');

async function until(predicate) {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await wait(25);
  }
  throw Error('Timed out waiting for test transport');
}

async function run() {
  const uri = new URL(process.env.DIMSEE_TEST_MONGO_URI);
  assert.equal(uri.protocol, 'mongodb:');
  assert.equal(uri.hostname, '127.0.0.1');
  const name = 'dimsee_tiers_' + randomBytes(12).toString('hex');
  uri.pathname = '/' + name;
  const events = [];
  const outbox = [];
  const email = 'demo@example.test';
  const config = {
    mongoUri: uri.href, corsOrigin: 'https://app.example.test', preset: 'scale',
    jwtSecret: randomBytes(32).toString('hex'), jwtRefreshSecret: randomBytes(32).toString('hex'),
    onEvent: event => events.push(event),
    magicLink: {
      verifyUrl: 'https://app.example.test/confirm',
      send: async message => outbox.push(message)
    }
  };

  try {
    const first = createAuthBackend(config);
    await first.locals.ready;
    const second = createAuthBackend(config);
    await second.locals.ready;
    assert.equal(first.audit().passed, true);
    await User.init();
    await User.create({ email, username: 'demo', password: randomBytes(32).toString('hex') });
    const a = request(first);
    const b = request(second);
    const send = address => a.post('/api/auth/magic-link/send').send({ email: address }).expect(202);
    const verify = (api, token) => api.post('/api/auth/magic-link/verify').send({ token });
    // Avoid spanning a fixed-window boundary in the shared-limit assertion.
    const remaining = 60000 - Date.now() % 60000;
    if (remaining < 5000) await wait(remaining + 10);
    const unknown = await send('absent@example.test');
    const existing = await send(email);
    assert.deepEqual(existing.body, unknown.body);
    await until(() => outbox.length === 1);
    const token = new URLSearchParams(new URL(outbox[0].url).hash.slice(1)).get('token');
    const record = await mongoose.connection.db.collection('dimsee_magic_links').findOne({});
    assert.ok(token && !JSON.stringify(record).includes(token));
    const results = await Promise.all([verify(a, token), verify(b, token)]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 400]);
    const success = results.find(r => r.status === 200);
    assert.equal(success.body.user.email, email);
    assert.equal(success.body.user.authSessions, undefined);
    assert.equal(success.body.user.password, undefined);
    const access = success.headers['set-cookie'].find(c => c.startsWith('authToken='));
    assert.match(access, /Secure/);
    await b.get('/api/protected').set('Cookie', access.split(';')[0]).expect(200);
    await verify(b, token).expect(400);
    await verify(a, token).expect(429);
    assert.equal(events.some(e => e.status === 429), true);
    assert.ok(!JSON.stringify(events).includes(email));
    assert.ok(!JSON.stringify(events).includes(token));
    console.log('Two apps shared rate limits and session state. Concurrent magic-link redemption had one winner.');
  } finally {
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === name) {
      await mongoose.connection.dropDatabase();
    }
    await mongoose.disconnect();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
