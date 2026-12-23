import type { Request, Response, NextFunction, RequestHandler } from 'express';
import type { AuthConfig, ResolvedConfig, Role, OAuthProvider, Sender } from '../types/backend';
import type { AuditOptions, AuditReport, AuthApp, AuthEvent } from '../types/backend';
import type { IndexDescription } from 'mongodb';
const { createOAuth } = require('./oauth');
const { createAccountTools, requireVerifiedEmail, consoleTransport } = require('./accountTools');
const { strongAuth } = require('./strongAuth');
// backend/index.js - Main Backend Export
import express from 'express';
import mongoose from 'mongoose';
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const session = require('express-session');
const { MongoStore } = require('connect-mongo');
const rateLimit = require('express-rate-limit');
const path = require('path');
const { audit } = require('./audit');
const { requireRole } = require('./middleware/rbac');
const Organization = require('./models/Organization');

// Use path.join for proper path resolution
const authRoutes = require(path.join(__dirname, 'routes', 'auth'));
const authMiddleware = require(path.join(__dirname, 'middleware', 'auth'));
const { createPassport } = require(path.join(__dirname, 'config', 'passport'));
const User = require(path.join(__dirname, 'models', 'User'));

const { resolvePreset, lockedControls } = require('./presets');
const MongoRateStore = require('./mongoRateStore');
const { validateMagicLink, magicLinkRouter } = require('./magicLink');

const createAuthBackend = (config: AuthConfig & Record<string, unknown> = {}) => {
  const settings: ResolvedConfig = resolvePreset(config);
  for (const key of lockedControls as Array<keyof ResolvedConfig>) {
    if (Object.hasOwn(config, key) && config[key] !== settings[key]) {
      throw new TypeError('Dimsee: ' + key + ' conflicts with the selected preset');
    }
  }
  const { mongoUri, sessionSecret, corsOrigin, cookieMaxAge, production, onEvent } = settings;
  const { trustProxy, enableOAuth = false, oauth = {} } = config;
  if (typeof onEvent !== 'function' || (settings.checkPassword !== undefined && typeof settings.checkPassword !== 'function')) {
    throw new TypeError('Dimsee: onEvent and checkPassword must be functions');
  }
  if (production && Object.is(trustProxy, true)) throw new Error('Dimsee: configure specific trusted proxies');
  if (production) {
    const report: AuditReport = audit(settings, { resolved: true, env: 'production' });
    if (!report.passed) {
      const errors = report.findings.filter(f => f.severity === 'error').map(item => item.title + ' — ' + item.message);
      throw new Error('Dimsee: ' + errors.join('\n'));
    }
  }
  const magic = config.magicLink && validateMagicLink(config.magicLink, settings);
  if (settings.preset === 'prototype') {
    console.warn('Dimsee prototype uses in-memory sessions. Only use it for local development.');
  }
  settings.onEvent = event => {
    try { Promise.resolve(onEvent(event)).catch(() => {}); }
    catch { /* An observer must not change authentication results. */ }
  };

  const oauthClients: Partial<Record<'google'|'github', ReturnType<typeof createOAuth>>> = {};
  const configuredProviders = { google: false, github: false };
  for (const provider of ['google', 'github'] as const) {
    const prefix = provider.toUpperCase();
    const clientId = oauth[provider]?.clientId || process.env[`${prefix}_CLIENT_ID`];
    const clientSecret = oauth[provider]?.clientSecret || process.env[`${prefix}_CLIENT_SECRET`];
    configuredProviders[provider] = Boolean(enableOAuth && clientId && clientSecret);
    if (configuredProviders[provider]) {
      oauthClients[provider] = createOAuth(provider, {
        clientId,
        clientSecret,
        callbackURL: oauth[provider]?.callbackURL || process.env[`${prefix}_CALLBACK_URL`] ||
          `/api/auth/${provider}/callback`
      }, production);
    }
  }

  const tools = createAccountTools(config, settings);
  // Connect to MongoDB using mongoUri from props
  const database = mongoose.connect(mongoUri);
  database.catch(() => settings.onEvent({ type: 'database.connection-failed' }));
  const sessionClient = database.then(() => mongoose.connection.getClient());
  sessionClient.catch(() => {});

  const app = express() as AuthApp;
  const ready: Promise<unknown>[] = [database];
  // Wait for unique username and email constraints before serving registrations.
  ready.push(database.then(db => db && User.init()));
  function indexedCollection(name: string, indexes: IndexDescription[]) {
    const promise = database.then(async () => {
      const collection = mongoose.connection.db!.collection(name);
      await collection.createIndexes(indexes);
      return collection;
    });
    ready.push(promise);
    return promise;
  }
  const counters = settings.sharedRateLimit && indexedCollection('dimsee_rate_limits', [
    { key: { resetTime: 1 }, expireAfterSeconds: 0 }
  ]);
  const links = magic && indexedCollection('dimsee_magic_links', [
    { key: { expiresAt: 1 }, expireAfterSeconds: 0 }, { key: { hash: 1 }, unique: true }
  ]);
  const strong = strongAuth(config, settings, authRoutes.setAuthCookies, database);
  ready.push(strong.ready);
  app.locals.strongAuth = strong;
  app.locals.ready = Promise.all(ready).then(() => database);
  app.locals.ready.catch(() => settings.onEvent({ type: 'startup.failed' }));
  app.audit = (options?: AuditOptions) => audit(app, options);
  if (trustProxy !== undefined) app.set('trust proxy', trustProxy);

  // Middleware
  app.use(cors({
    origin: corsOrigin,
    credentials: true
  }));
  app.use(express.json({ limit: '32kb' }));
  app.use(cookieParser());
  app.use('/api/auth', helmet());
  app.use(session({
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    store: settings.sessionStore === 'memory' ? new session.MemoryStore() : MongoStore.create({
      clientPromise: sessionClient,
      collectionName: 'sessions'
    }),
    cookie: {
      secure: settings.cookieSecure,
      sameSite: settings.cookieSameSite,
      maxAge: cookieMaxAge
    }
  }));

  // Each app owns its provider registrations.
  const passportInstance = createPassport(settings.bcryptCost);
  app.locals.oauthClients = oauthClients;
  app.locals.authPassport = passportInstance;
  app.use(passportInstance.initialize());
  app.use(passportInstance.session());

  // Make config available to routes
  const effectiveConfig = {
    ...settings,
    enableOAuth,
    configuredProviders,
    mfaConfigured: Boolean(config.mfa),
    sendVerification: tools.sendVerification
  };

  app.locals.authConfig = effectiveConfig;

  // Rate limiting on sensitive auth endpoints
  const authLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    ...(counters && { store: new MongoRateStore(counters) }),
    message: { success: false, message: 'Too many attempts. Please try again later.' }
  });
  app.use('/api/auth', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.once('finish', () => settings.onEvent({ type: 'request', status: res.statusCode, method: req.method }));
    next();
  });
  app.use('/api/auth/signin', authLimiter);
  app.use('/api/auth/signup', authLimiter);
  app.use('/api/auth/refresh-token', authLimiter);
  app.use('/api/auth/set-password', authLimiter);

  app.use('/api/auth', (req, res, next) => {
    const origin = req.get('origin');
    if (req.method === 'POST' && (origin ? origin !== corsOrigin : req.get('sec-fetch-site') === 'cross-site')) {
      return res.status(403).json({ success: false, message: 'Origin is not allowed' });
    }
    next();
  });
  app.use('/api/auth', tools.router(authLimiter));
  app.use('/api/auth', strong.router);
  if (magic) app.use('/api/auth/magic-link', authLimiter, magicLinkRouter(links, magic, settings.onEvent));
  app.use('/api/auth', authRoutes);

  app.use('/api/auth', (error: {status?: number}, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(error);
    const status = [400, 413, 415].includes(error.status ?? 0) ? error.status! : 500;
    settings.onEvent({ type: 'request.failed', status });
    return res.status(status).json({
      success: false, message: status === 500 ? 'Authentication unavailable' : 'Invalid request body'
    });
  });

  // Protected route example
  app.get('/api/protected', authMiddleware, (req, res) => {
    res.json({
      success: true,
      message: 'Protected route accessed successfully',
      user: req.user
    });
  });

  return app;
};

module.exports = { createAuthBackend, authMiddleware, User, audit, resolvePreset, requireRole, Organization, requireVerifiedEmail, consoleTransport };
