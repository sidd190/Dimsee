const { createOAuth } = require('../oauth');
const User = require('../models/User');

const config = { clientId: 'client', clientSecret: 'fixture', callbackURL: 'https://api.example.test/callback' };
const profile = { id: '122', email: 'test@example.test', verified_email: true };
const reply = body => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
afterEach(() => jest.restoreAllMocks());

for (const provider of ['google', 'github']) {
  it(provider + ' binds callback to state, exchanges PKCE and accepts only verified identity', async () => {
    const client = createOAuth(provider, config, true);
    const req = { protocol: 'https', get: () => 'api.example.test', session: {} };
    const url = new URL(await client.start(req, '/private'));
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('redirect_uri')).toBe(config.callbackURL);
    const fetch = jest.spyOn(global, 'fetch').mockImplementation(async (url, options) => {
      if (String(url).endsWith('emails')) return reply([{ email: profile.email, primary: true, verified: true }]);
      if (String(url).endsWith('token')) {
        expect(new URLSearchParams(options.body).get('code_verifier')).toBeTruthy();
        return reply({ access_token: 'fixture-access', token_type: 'bearer' });
      }
      return reply(profile);
    });
    jest.spyOn(User, 'findOne').mockResolvedValue(null);
    jest.spyOn(User, 'exists').mockResolvedValue(null);
    jest.spyOn(User, 'create').mockImplementation(async account => account);
    req.originalUrl = '/callback?code=fixture&state=' + url.searchParams.get('state');
    const result = await client.finish(req);
    expect(result.destination).toBe('/private');
    expect(result.user.verifiedEmail).toBe(profile.email);
    expect(result.user[provider + 'Id']).toBe(profile.id);
    await expect(client.finish(req)).rejects.toThrow();
    const calls = fetch.mock.calls.length;
    await client.start(req, '/private');
    await expect(client.finish(req)).rejects.toThrow();
    expect(fetch.mock.calls).toHaveLength(calls);
  });
}
