'use strict';

const { randomBytes, createHmac } = require('node:crypto');

const tiers = ['prototype', 'production', 'scale'];
const ephemeral = () => randomBytes(48).toString('base64url');

function resolvePreset(config = {}, env = process.env) {
  const preset = config.preset ?? env.DIMSEE_PRESET;
  if (preset !== undefined && !tiers.includes(preset)) {
    throw new TypeError('Dimsee: preset must be prototype, production or scale');
  }
  const prototype = preset === 'prototype';
  if (prototype && env.NODE_ENV === 'production') {
    throw new Error('Dimsee: prototype is forbidden in production');
  }
  const production = env.NODE_ENV === 'production' || preset === 'production' || preset === 'scale';
  const jwtSecret = config.jwtSecret ?? env.JWT_SECRET ?? (production ? undefined : ephemeral());
  const jwtRefreshSecret = config.jwtRefreshSecret ?? env.JWT_REFRESH_SECRET ?? (production ? undefined : ephemeral());
  const sessionSecret = config.sessionSecret ?? env.SESSION_SECRET ??
    (typeof jwtSecret === 'string' ? createHmac('sha256', jwtSecret).update('dimsee/session/v1').digest('base64url') : undefined);
  const jwtIssuer = config.jwtIssuer ?? env.JWT_ISSUER ?? (preset ? 'dimsee' : undefined);
  const jwtAudience = config.jwtAudience ?? env.JWT_AUDIENCE ?? (preset ? 'dimsee-api' : undefined);
  const corsOrigin = config.corsOrigin ?? env.CORS_ORIGIN ?? env.FRONTEND_URL ?? (production ? undefined : 'http://localhost:5173');
  return {
    preset, production, jwtSecret, jwtRefreshSecret, sessionSecret, corsOrigin, jwtIssuer, jwtAudience,
    mongoUri: config.mongoUri ?? env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/mern-auth',
    jwtExpiry: config.jwtExpiry ?? '15m',
    jwtRefreshExpiry: config.jwtRefreshExpiry ?? '7d',
    cookieMaxAge: config.cookieMaxAge ?? 7 * 86400000,
    cookieSecure: production,
    cookieSameSite: 'lax',
    sessionStore: prototype ? 'memory' : 'mongo',
    refreshRotation: true,
    rateLimitEnabled: true,
    sharedRateLimit: preset === 'scale',
    onEvent: config.onEvent ?? (() => {}),
    checkPassword: config.checkPassword
  };
}

const lockedControls = ['production', 'cookieSecure', 'cookieSameSite', 'sessionStore', 'refreshRotation', 'rateLimitEnabled', 'sharedRateLimit'];
module.exports = { resolvePreset, lockedControls };
