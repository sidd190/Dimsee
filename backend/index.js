// backend/index.js - Main Backend Export
const express = require('express');
const mongoose = require('mongoose');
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
const { createPassport, configureOAuthStrategy } = require(path.join(__dirname, 'config', 'passport'));
const User = require(path.join(__dirname, 'models', 'User'));

const { resolvePreset, lockedControls } = require('./presets');
const MongoRateStore = require('./mongoRateStore');
const { validateMagicLink, magicLinkRouter } = require('./magicLink');

const createAuthBackend = (config = {}) => {
  const settings = resolvePreset(config);
  for (const key of lockedControls) {
    if (Object.hasOwn(config, key) && config[key] !== settings[key]) {
      throw new TypeError('Dimsee: ' + key + ' conflicts with the selected preset');
    }
  }
  const { mongoUri, sessionSecret, corsOrigin, cookieMaxAge, production, onEvent } = settings;
  const { trustProxy, enableOAuth = false, oauth = {} } = config;
  if (typeof onEvent !== 'function' || (settings.checkPassword !== undefined && typeof settings.checkPassword !== 'function')) {
    throw new TypeError('Dimsee: onEvent and checkPassword must be functions');
  }
  if (production && trustProxy === true) throw new Error('Dimsee: configure specific trusted proxies');
  if (production) {
    const report = audit(settings, { resolved: true, env: 'production' });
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

  // Connect to MongoDB using mongoUri from props
  const database = mongoose.connect(mongoUri);
  database.catch(() => settings.onEvent({ type: 'database.connection-failed' }));
  const sessionClient = database.then(() => mongoose.connection.getClient());
  sessionClient.catch(() => {});

  const app = express();
  const ready = [database];
  // Wait for unique username and email constraints before serving registrations.
  ready.push(database.then(db => db && User.init()));
  function indexedCollection(name, indexes) {
    const promise = database.then(async () => {
      const collection = mongoose.connection.db.collection(name);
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
  app.locals.ready = Promise.all(ready).then(([db]) => db);
  app.locals.ready.catch(() => settings.onEvent({ type: 'startup.failed' }));
  app.audit = options => audit(app, options);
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
  const passportInstance = createPassport();
  app.locals.authPassport = passportInstance;
  app.use(passportInstance.initialize());
  app.use(passportInstance.session());

  const configuredProviders = {};
  for (const provider of ['google', 'github']) {
    const prefix = provider.toUpperCase();
    const clientId = oauth[provider]?.clientId || process.env[`${prefix}_CLIENT_ID`];
    const clientSecret = oauth[provider]?.clientSecret || process.env[`${prefix}_CLIENT_SECRET`];
    configuredProviders[provider] = Boolean(enableOAuth && clientId && clientSecret);
    if (configuredProviders[provider]) {
      configureOAuthStrategy(passportInstance, provider, {
        clientId,
        clientSecret,
        callbackURL: oauth[provider]?.callbackURL || process.env[`${prefix}_CALLBACK_URL`] ||
          `/api/auth/${provider}/callback`
      });
    }
  }

  // Make config available to routes
  app.locals.authConfig = {
    ...settings,
    enableOAuth,
    configuredProviders
  };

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
    if (req.method === 'POST' && origin && origin !== corsOrigin) {
      return res.status(403).json({ success: false, message: 'Origin is not allowed' });
    }
    next();
  });
  if (magic) app.use('/api/auth/magic-link', authLimiter, magicLinkRouter(links, magic, settings.onEvent));
  app.use('/api/auth', authRoutes);

  app.use('/api/auth', (error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = [400, 413, 415].includes(error.status) ? error.status : 500;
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

module.exports = { createAuthBackend, authMiddleware, User, audit, resolvePreset, requireRole, Organization };
