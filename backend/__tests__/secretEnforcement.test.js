const mongoose = require('mongoose');

jest.mock('connect-mongo', () => {
  const session = require('express-session');
  return {
    MongoStore: { create: jest.fn().mockImplementation(() => new session.MemoryStore()) }
  };
});

const { createAuthBackend } = require('../index');

describe('Production Secrets Enforcement (Issue #33 & Issue #32)', () => {
  const originalEnv = process.env.NODE_ENV;
  let connectSpy;

  beforeAll(() => {
    connectSpy = jest.spyOn(mongoose, 'connect').mockResolvedValue(undefined);
  });

  afterAll(() => {
    connectSpy.mockRestore();
  });

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
  });

  it('allows default secrets in development mode', () => {
    process.env.NODE_ENV = 'development';
    expect(() => {
      createAuthBackend({
        mongoUri: 'mongodb://localhost:27017/test-dev'
      });
    }).not.toThrow();
  });

  it('throws an error in production if jwtSecret uses an insecure default', () => {
    process.env.NODE_ENV = 'production';
    expect(() => {
      createAuthBackend({
        jwtSecret: 'your-secret-key-change-in-production',
        jwtRefreshSecret: 'a-secure-production-refresh-secret-12345'
      });
    }).toThrow(/Insecure default or empty jwtSecret/i);
  });

  it('throws an error in production if jwtRefreshSecret uses an insecure default', () => {
    process.env.NODE_ENV = 'production';
    expect(() => {
      createAuthBackend({
        jwtSecret: 'a-secure-production-access-secret-12345',
        jwtRefreshSecret: 'your-secret-key-change-in-production'
      });
    }).toThrow(/Insecure default or empty jwtRefreshSecret/i);
  });

  it('throws an error in production if jwtSecret equals jwtRefreshSecret', () => {
    process.env.NODE_ENV = 'production';
    const sharedSecret = 'identical-secret-shared-across-both-tokens';
    expect(() => {
      createAuthBackend({
        jwtSecret: sharedSecret,
        jwtRefreshSecret: sharedSecret
      });
    }).toThrow(/jwtSecret and jwtRefreshSecret must be distinct/i);
  });

  it('succeeds in production with distinct, secure secrets', () => {
    process.env.NODE_ENV = 'production';
    expect(() => {
      createAuthBackend({
        jwtSecret: 'super-secure-production-access-key-abc-xyz',
        jwtRefreshSecret: 'another-super-secure-production-refresh-key-123-789',
        corsOrigin: 'https://app.example.com'
      });
    }).not.toThrow();
  });
});

it('rejects cross-origin form posts and reports only fully configured OAuth providers', async () => {
  const connect = jest.spyOn(mongoose, 'connect').mockResolvedValue(undefined);
  try {
    const app = createAuthBackend({
      corsOrigin: 'https://app.example.test',
      enableOAuth: true,
      oauth: {
        google: { clientId: 'configured-google', clientSecret: 'test-only-secret' },
        github: { clientId: 'incomplete-github' }
      }
    });
    const api = require('supertest')(app);
    await api.post('/api/auth/signin').set('Origin', 'https://other.example.test').expect(403);
    await api.post('/api/auth/signout').set('Sec-Fetch-Site', 'cross-site').expect(403);
    const status = await api.get('/api/auth/oauth-status').expect(200);
    expect(status.body.providers).toEqual({ google: true, github: false });
    const redirect = await api.get('/api/auth/google').expect(302);
    expect(new URL(redirect.headers.location).searchParams.get('state')).toBeTruthy();
    await api.get('/api/auth/github').expect(403);
  } finally {
    connect.mockRestore();
  }
});
