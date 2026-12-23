const { resolvePreset, createAuthBackend } = require('../index');
const { validateMagicLink } = require('../magicLink');

describe('deployment boundaries', () => {
  it('generates independent ephemeral keys without modifying the environment', () => {
    const env = Object.freeze({ NODE_ENV: 'development' });
    const a = resolvePreset({ preset: 'prototype' }, env);
    const b = resolvePreset({ preset: 'prototype' }, env);
    expect(a.sessionStore).toBe('memory');
    expect(new Set([a.jwtSecret, a.jwtRefreshSecret, a.sessionSecret, b.jwtSecret]).size).toBe(4);
  });

  it('explicit values override environment and preserve deterministic session keys across processes', () => {
    const env = { DIMSEE_PRESET: 'production', JWT_SECRET: 'a'.repeat(48), JWT_REFRESH_SECRET: 'b'.repeat(48) };
    const config = { preset: 'scale', corsOrigin: 'https://app.example.org' };
    const one = resolvePreset(config, env);
    expect(one.sharedRateLimit).toBe(true);
    expect(one.sessionStore).toBe('mongo');
    expect(one.sessionSecret).not.toBe(one.jwtSecret);
    expect(one.sessionSecret).toBe(resolvePreset(config, env).sessionSecret);
  });

  it('fails before connecting if production controls are weakened', () => {
    expect(() => resolvePreset({ preset: 'prototype' }, { NODE_ENV: 'production' })).toThrow(/prototype/);
    expect(() => createAuthBackend({ preset: 'scale', sharedRateLimit: false })).toThrow(/sharedRateLimit/);
    expect(() => createAuthBackend({ preset: 'production', trustProxy: true })).toThrow(/proxies/);
    expect(() => createAuthBackend({ preset: 'production', jwtExpiry: '3d' })).toThrow(/lifetime/);
    expect(() => createAuthBackend({ preset: 'unsupported' })).toThrow(/preset/);
  });

  it.each(['https://other.example.org', 'https://user@app.example.org/', 'https://app.example.org/?x=1',
    'https://app.example.org/#x', 'http://app.example.org/'])('refuses unexpected email destination %s', verifyUrl => {
    expect(() => validateMagicLink({ verifyUrl, send: jest.fn() }, {
      corsOrigin: 'https://app.example.org'
    })).toThrow(/verifyUrl/);
  });
});

it('checks the local denied-password corpus before invoking application policy', async () => {
  const { createHash } = require('node:crypto');
  const password = 'fixture-only blocked password';
  const hashes = new Set([createHash('sha256').update(password).digest('hex')]);
  const custom = jest.fn().mockResolvedValue(true);
  const settings = resolvePreset({ preset: 'production', breachedPasswordHashes: hashes, checkPassword: custom });
  expect(await settings.checkPassword(password)).toBe(false);
  expect(custom).not.toHaveBeenCalled();
  expect(await settings.checkPassword('other fixture')).toBe(true);
  expect(custom).toHaveBeenCalledTimes(1);
});

it.each([9, 16, 10.5, '12'])('rejects invalid bcrypt cost %s', bcryptCost => {
  expect(() => resolvePreset({ bcryptCost })).toThrow(/bcryptCost/);
});
