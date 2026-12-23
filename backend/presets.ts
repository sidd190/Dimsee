import type { AuthConfig, Preset, SessionFields, ResolvedConfig } from '../types/backend';

import { randomBytes, createHmac, createHash } from 'node:crypto';

const tiers: readonly string[] = ['prototype', 'production', 'scale'];
const ephemeral = () => randomBytes(48).toString('base64url');

export function resolvePreset<Fields extends SessionFields = {}>(
  config: AuthConfig<Fields> = {}, env: NodeJS.ProcessEnv = process.env
): ResolvedConfig<Fields> {
  const preset = config.preset ?? env.DIMSEE_PRESET;
  if (preset !== undefined && !tiers.includes(preset)) {
    throw new TypeError('Dimsee: preset must be prototype, production or scale');
  }
  const bcryptCost = config.bcryptCost ?? 12;
  if (!Number.isInteger(bcryptCost) || bcryptCost < 10 || bcryptCost > 15) {
    throw new TypeError('Dimsee: bcryptCost must be an integer from 10 to 15');
  }
  if (config.sessionFields !== undefined && typeof config.sessionFields !== 'function') {
    throw new TypeError('Dimsee: sessionFields must be a synchronous function');
  }
  const corpus = config.breachedPasswordHashes;
  if (corpus !== undefined && typeof corpus?.has !== 'function') {
    throw new TypeError('Dimsee: breachedPasswordHashes must be a local set of SHA-256 hex digests');
  }
  const policy = config.checkPassword;
  if (policy !== undefined && typeof policy !== 'function') throw new TypeError('Dimsee: checkPassword must be a function');
  const checkPassword = corpus ? async (password: string) => {
    if (corpus.has(createHash('sha256').update(password, 'utf8').digest('hex'))) return false;
    return policy ? policy(password) : true;
  } : policy;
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
    preset: preset as Preset | undefined, bcryptCost, sessionFields: config.sessionFields, production, jwtSecret, jwtRefreshSecret, sessionSecret, corsOrigin, jwtIssuer, jwtAudience,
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
    checkPassword
  };
}

export const lockedControls = ['production', 'cookieSecure', 'cookieSameSite', 'sessionStore', 'refreshRotation', 'rateLimitEnabled', 'sharedRateLimit'] as const;
