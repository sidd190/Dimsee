const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { TOTP } = require('otpauth');
const mongoose = require('mongoose');
const request = require('supertest');
const { createAuthBackend, User } = require('dimsee/backend');

async function check() {
  const uri = new URL(process.env.DIMSEE_TEST_MONGO_URI);
  assert.equal(uri.protocol, 'mongodb:');
  assert.equal(uri.hostname, '127.0.0.1');
  const name = 'dimsee_strong_' + randomBytes(12).toString('hex');
  uri.pathname = '/' + name;
  const mfa = { issuer: 'Dimsee tests', encryptionKey: randomBytes(32) };

  try {
    const app = createAuthBackend({
      mongoUri: uri.href, corsOrigin: 'http://localhost:5173',
      passkeys: { rpID: 'localhost', rpName: 'Dimsee tests' }, mfa
    });
    await app.locals.ready;
    const agent = request.agent(app);
    const password = randomBytes(18).toString('hex');
    const credentials = { email: 'tester@example.test', password };
    const post = (path, body = {}) => agent.post('/api/auth/' + path).send(body);
    await post('signup', { username: 'tester', ...credentials, confirmPassword: password }).expect(200);

    const registration = await post('passkeys/register/options').expect(200);
    assert.equal(registration.body.authenticatorSelection.userVerification, 'required');
    assert.equal(registration.body.authenticatorSelection.residentKey, 'required');
    assert.equal(registration.body.rp.id, 'localhost');
    await post('passkeys/register').expect(401);
    const seed = await post('mfa/enroll').expect(200);
    const totp = new TOTP({ secret: seed.body.secret });
    const token = totp.generate();
    const { body: { codes } } = await post('mfa/confirm', { code: token }).expect(200);
    assert.equal(codes.length, 10);
    const stored = await User.findOne({ email: credentials.email }).select('+mfa');
    assert.equal(stored.mfaEnabled, true);
    assert.ok(!JSON.stringify(stored.mfa).includes(seed.body.secret));
    assert.ok(!JSON.stringify(stored.mfa).includes(codes[0]));
    assert.equal(stored.toJSON().mfa, undefined);
    await post('signout').expect(200);

    const first = await post('signin', credentials).expect(202);
    assert.equal(first.body.mfaRequired, true);
    assert.equal(first.body.user, undefined);
    assert.ok(!first.headers['set-cookie'].some(c => /^(authToken|refreshToken)=/.test(c)));
    await agent.get('/api/auth/me').expect(401);
    await post('mfa/verify', { code: token }).expect(401);
    await request(app).post('/api/auth/mfa/verify').send({ code: codes[0] }).expect(401);
    const race = await Promise.all([1, 2].map(() => post('mfa/verify', { code: codes[0] })));
    assert.deepEqual(race.map(r => r.status).sort(), [200, 401]);
    const login = race.find(r => r.status === 200);
    assert.equal(login.body.user.mfa, undefined);
    await agent.get('/api/auth/me').expect(200);
    await post('signout').expect(200);
    await post('signin', credentials).expect(202);
    await post('mfa/verify', { code: codes[0] }).expect(401);
    const next = totp.generate({ timestamp: Date.now() + 30000 });
    await post('mfa/verify', { code: next }).expect(200);
    await post('mfa/disable', { code: codes[1] }).expect(200);
    assert.equal((await agent.get('/api/auth/security').expect(200)).body.enabled, false);
    console.log('Passkey policy, encrypted enrollment, MFA gating, TOTP replay and recovery-code races passed.');
  } finally {
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === name) {
      await mongoose.connection.dropDatabase();
    }
    await mongoose.disconnect();
  }
}

check().catch(error => { console.error(error); process.exitCode = 1; });
