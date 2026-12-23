// Integration against the built package, with in-memory mail capture.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { setTimeout: wait } = require('node:timers/promises');
const request = require('supertest');
const mongoose = require('mongoose');
const { createAuthBackend, requireVerifiedEmail, requireRole, User, Organization } = require('dimsee/backend');

async function verify() {
  const uri = new URL(process.env.DIMSEE_TEST_MONGO_URI);
  assert.equal(uri.protocol, 'mongodb:');
  assert.equal(uri.hostname, '127.0.0.1');
  const name = 'dimsee_accounts_' + randomBytes(10).toString('hex');
  uri.pathname = '/' + name;
  const outbox = [];
  const send = async message => { outbox.push(message); };
  const corsOrigin = 'http://localhost:4172';
  const app = createAuthBackend({
    mongoUri: uri.href, corsOrigin, trustProxy: 'loopback',
    organizations: { send, inviteUrl: corsOrigin + '/join' },
    emailVerification: { send, verifyUrl: corsOrigin + '/verify' },
    magicLink: { send, verifyUrl: corsOrigin + '/login' }
  });
  app.get('/test/verified', requireVerifiedEmail, (req, res) => res.sendStatus(204));
  app.get('/test/admin', requireRole('admin'), (req, res) => res.json({ slug: req.organization.slug }));
  const base = '/api/auth';
  const post = (browser, url, body = {}) => browser.post(base + url).send(body);
  const browser = ip => request.agent(app).set('X-Forwarded-For', ip);
  const owner = browser('192.0.2.1');
  const guest = browser('192.0.2.2');
  const visitor = browser('192.0.2.3');
  async function token(to, key) {
    for (let i = 0; i < 80; i++) {
      const index = outbox.findIndex(message => message.to === to && message.url.includes('#' + key + '='));
      if (index >= 0) {
        const url = new URL(outbox.splice(index, 1)[0].url);
        assert.equal(url.origin, corsOrigin);
        return new URLSearchParams(url.hash.slice(1)).get(key);
      }
      await wait(30);
    }
    throw Error('No delivery for ' + key);
  }

  async function signup(client, username) {
    const email = username + '@example.test';
    const password = 'A-Disposable-Password-937!';
    await post(client, '/signup', { username, email, password, confirmPassword: password }).expect(200);
    await client.get('/test/verified').expect(403);
    await client.get(base + '/organizations').expect(403);
    const code = await token(email, 'verify');
    await post(client, '/email-verification/confirm', { token: code }).expect(200);
    await client.get('/test/verified').expect(204);
    return code;
  }
  try {
    await app.locals.ready;
    await Organization.init();
    await visitor.get('/test/verified').expect(401);
    await visitor.get(base + '/organizations').expect(401);
    const proof = await signup(owner, 'owner');
    await signup(guest, 'guest');
    await signup(visitor, 'visitor');
    await post(visitor, '/email-verification/confirm', { token: proof }).expect(400);
    const created = await post(owner, '/organizations', { name: 'Example', slug: 'example' }).expect(201);
    const id = created.body.activeOrgId;
    const invitePath = '/organizations/' + id + '/invitations';
    const switchPath = '/organizations/' + id + '/switch';
    await post(guest, switchPath).expect(403);
    const guestEmail = 'guest@example.test';
    await post(owner, invitePath, { role: 'admin', email: guestEmail }).expect(202);
    const invitation = await token(guestEmail, 'invite');
    const stored = await Organization.findById(id).select('+invitations').lean();
    assert.ok(!JSON.stringify(stored).includes(invitation));
    const accept = '/organizations/invitations/accept';
    await post(visitor, accept, { token: invitation }).expect(400);
    const attempts = await Promise.all([1, 2].map(() => post(guest, accept, { token: invitation })));
    assert.deepEqual(attempts.map(a => a.status).sort(), [200, 400]);
    assert.equal((await Organization.findById(id)).members.length, 2);
    await post(guest, switchPath).expect(200);
    await guest.get('/test/admin').expect(200, { slug: 'example' });
    const orgs = (await guest.get(base + '/organizations').expect(200)).body;
    assert.equal(orgs.activeOrgId, id);
    assert.equal(orgs.organizations[0].role, 'admin');
    assert.ok(!JSON.stringify(orgs).includes('invitations'));
    const visitorEmail = 'visitor@example.test';
    await post(guest, invitePath, { role: 'admin', email: visitorEmail }).expect(403);
    await post(owner, invitePath, { email: visitorEmail }).expect(202);
    const declined = await token(visitorEmail, 'invite');
    await post(visitor, '/organizations/invitations/decline', { token: declined }).expect(200);
    await post(visitor, switchPath).expect(403);
    await User.updateOne({ email: guestEmail }, { $set: { email: 'changed@example.test' } });
    await guest.get('/test/verified').expect(403);
    console.log('Email verification, address change, concurrent invitations, role checks, switching and decline passed.');
  } finally {
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === name) {
      await mongoose.connection.dropDatabase();
    }
    await mongoose.disconnect();
  }
}
verify().catch(error => { console.error(error); process.exitCode = 1; });
