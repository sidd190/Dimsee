const { audit } = require('../backend/audit');

const production = {
  preset: 'production',
  jwtSecret: 'a'.repeat(48),
  jwtRefreshSecret: 'b'.repeat(48),
  corsOrigin: 'https://app.example.com'
};

const effective = {
  ...production,
  production: true,
  sessionSecret: 'c'.repeat(48),
  cookieSecure: true,
  cookieSameSite: 'lax',
  rateLimitEnabled: true,
  jwtExpiry: '15m',
  jwtRefreshExpiry: '7d',
  cookieMaxAge: 604800000,
  refreshRotation: true,
  jwtIssuer: 'dimsee',
  jwtAudience: 'dimsee-api',
  sessionStore: 'mongo'
};

const appReport = overrides => audit({ locals: { authConfig: { ...effective, ...overrides } } });

test('raw config uses secure preset defaults and app checks the effective settings', () => {
  expect(audit(production).passed).toBe(true);
  expect(appReport({}).findings).toEqual([]);
  expect(appReport({ jwtExpiry: 900, jwtRefreshExpiry: 604800 }).passed).toBe(true);
});

test.each([
  ['cookieSecure', false, 'cookie-insecure'],
  ['cookieSameSite', undefined, 'cookie-samesite'],
  ['cookieSameSite', 'not-a-policy', 'cookie-samesite'],
  ['rateLimitEnabled', false, 'rate-limit-disabled'],
  ['refreshRotation', false, 'refresh-rotation-disabled'],
  ['jwtExpiry', '3600', 'access-expiry'],
  ['jwtExpiry', '90m', 'access-expiry'],
  ['jwtExpiry', -1, 'access-expiry'],
  ['jwtRefreshExpiry', '15m', 'refresh-expiry'],
  ['jwtRefreshExpiry', '31d', 'refresh-expiry'],
  ['cookieMaxAge', 0, 'session-expiry'],
  ['cookieMaxAge', 31 * 86400000, 'session-expiry'],
  ['jwtIssuer', ' ', 'jwt-issuer'],
  ['jwtAudience', undefined, 'jwt-audience'],
  ['sessionStore', 'memory', 'session-store'],
  ['sessionSecret', production.jwtSecret, 'session-secret-reused'],
  ['preset', 'unknown', 'invalid-preset']
])('fails closed on effective drift of %s to %p', (key, value, id) => {
  const result = appReport({ [key]: value });
  expect(result.passed).toBe(false);
  expect(result.findings).toContainEqual(expect.objectContaining({ id, severity: 'error' }));
});

test('checks scale-specific distributed limiting and event handling', () => {
  const result = appReport({ preset: 'scale' });
  expect(result.findings.map(f => f.id)).toEqual(expect.arrayContaining(['rate-limit-local', 'events-missing']));
  expect(appReport({ preset: 'scale', sharedRateLimit: true, onEvent() {} }).passed).toBe(true);
});

test('neither a prototype nor an unknown preset can pass as production', () => {
  expect(audit({ ...production, preset: 'prototype' }, { env: 'production' }).passed).toBe(false);
  expect(audit({ ...production, preset: 'unknown' }).passed).toBe(false);
  expect(appReport({ preset: 'prototype' }).passed).toBe(false);
});

test('an explicit production preset cannot be downgraded by audit options', () => {
  const app = { locals: { authConfig: { ...effective, production: false, rateLimitEnabled: false } } };
  expect(audit(app, { env: 'development' }).passed).toBe(false);
});

test('reports use static finding text and never interpolate supplied settings', () => {
  const secret = 'do-not-print-settings';
  const config = { ...effective, jwtSecret: secret, jwtExpiry: secret, corsOrigin: secret };
  for (const format of ['raw', 'human', 'json']) {
    const output = audit({ locals: { authConfig: config } }, { format });
    expect(JSON.stringify(output)).not.toContain(secret);
  }
});

test('legacy settings retain compatibility but disclose unchecked JWT claims', () => {
  const result = audit({ ...production, preset: undefined }, { env: 'production' });
  expect(result.passed).toBe(true);
  expect(result.findings).toContainEqual(expect.objectContaining({ id: 'jwt-issuer', severity: 'warn' }));
});

test('a runtime config cannot inherit a deleted setting from the environment', () => {
  const previous = process.env.JWT_SECRET;
  try {
    process.env.JWT_SECRET = production.jwtSecret;
    const report = appReport({ jwtSecret: undefined });
    expect(report.findings).toContainEqual(expect.objectContaining({ id: 'jwt-secret-missing' }));
  } finally {
    if (previous === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous;
  }
});

test('a conflicting fixed control cannot silently fall back to the preset value', () => {
  const result = audit({ ...production, rateLimitEnabled: false });
  expect(result.findings).toContainEqual(expect.objectContaining({ id: 'preset-override-rateLimitEnabled' }));
  expect(result.passed).toBe(false);
});

test('a production runtime retains policy under a development audit environment', () => {
  const result = audit({ ...effective, preset: undefined, cookieSecure: false }, { resolved: true, env: 'development' });
  expect(result.passed).toBe(false);
});

test('preset inherited from environment controls both findings and report metadata', () => {
  const previous = process.env.DIMSEE_PRESET;
  try {
    process.env.DIMSEE_PRESET = 'scale';
    const report = audit({ ...production, preset: undefined, jwtSecret: 'invalid' });
    expect(report.preset).toBe('scale');
    expect(report.passed).toBe(false);
  } finally {
    if (previous === undefined) delete process.env.DIMSEE_PRESET;
    else process.env.DIMSEE_PRESET = previous;
  }
});
