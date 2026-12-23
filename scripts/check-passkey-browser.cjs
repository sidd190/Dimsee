// Optional Chromium end-to-end check. Install playwright-core and set CHROME_PATH.
const { chromium } = require('playwright-core');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { createAuthBackend } = require('dimsee/backend');

async function check() {
  const uri = new URL(process.env.DIMSEE_TEST_MONGO_URI);
  assert.equal(uri.hostname, '127.0.0.1');
  const name = 'dimsee_webauthn_' + randomBytes(10).toString('hex');
  uri.pathname = '/' + name;
  const app = createAuthBackend({
    mongoUri: uri.href, corsOrigin: 'http://localhost:5297',
    passkeys: { rpID: 'localhost', rpName: 'Dimsee test' }
  });
  let browser, server;
  try {
    await app.locals.ready;
    app.get('/', (req, res) => res.send('<title>Local WebAuthn fixture</title>'));
    server = app.listen(5297, '127.0.0.1');
    await once(server, 'listening');
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
    const page = await browser.newPage();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
      protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true,
      isUserVerified: true, automaticPresenceSimulation: true
    } });
    await page.goto('http://localhost:5297');
    const result = await page.evaluate(async () => {
      async function api(path, body) {
        const response = await fetch('/api/auth/' + path, body && {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
        });
        if (!response.ok) throw Error(path + ' failed ' + response.status);
        return response.json();
      }
      const password = crypto.randomUUID();
      await api('signup', { username: 'tester', email: 'user@example.test', password, confirmPassword: password });
      const creation = await api('passkeys/register/options', {});
      const key = await navigator.credentials.create({
        publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(creation)
      });
      await api('passkeys/register', { response: key.toJSON(), name: 'Chrome test' });
      await api('signout', {});
      const request = await api('passkeys/login/options', {});
      const assertion = await navigator.credentials.get({
        publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(request)
      });
      await api('passkeys/login', { response: assertion.toJSON() });
      const { user } = await api('me');
      const { devices } = await api('security');
      await api('passkeys/remove', { id: devices[0]._id });
      return [user.email, devices[0].name, (await api('security')).devices.length];
    });
    assert.deepEqual(result, ['user@example.test', 'Chrome test', 0]);
    console.log('Virtual WebAuthn registration, login, session and removal passed.');
  } finally {
    await browser?.close();
    server?.close();
    if (mongoose.connection.name === name) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
