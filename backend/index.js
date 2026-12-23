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

require('dotenv').config();

const createAuthBackend = (config = {}) => {
  const { 
    mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/mern-auth',
    jwtSecret = process.env.JWT_SECRET || 'dimsee-dev-access-token-secret-change-in-production',
    jwtExpiry = '15m', //your-expiry-for-access-token-ideal-set-it-to-15m',
    jwtRefreshSecret = process.env.JWT_REFRESH_SECRET || 'dimsee-dev-refresh-token-secret-change-in-production',
    jwtRefreshExpiry = '7d', //'your-expiry-for-refresh-token-ideal-set-it-to-7d',
    corsOrigin = process.env.CORS_ORIGIN || process.env.FRONTEND_URL || 'http://localhost:5173',
    sessionSecret = process.env.SESSION_SECRET || jwtSecret,
    trustProxy,
    cookieMaxAge = 7 * 24 * 60 * 60 * 1000, // 7 days
    enableOAuth = false, // OAuth disabled by default
    oauth = {}
  } = config;

  if (process.env.NODE_ENV === 'production') {
    for (const [name, secret] of Object.entries({ jwtSecret, jwtRefreshSecret, sessionSecret })) {
      if (typeof secret !== 'string' || Buffer.byteLength(secret) < 32 || /change-in-production$/.test(secret)) {
        throw new Error(`Dimsee: Insecure default or empty ${name}. Configure a random secret of at least 32 bytes.`);
      }
    }
    if (jwtSecret === jwtRefreshSecret) {
      throw new Error('Dimsee: jwtSecret and jwtRefreshSecret must be distinct');
    }
    if (typeof corsOrigin !== 'string' || !/^https:\/\/[^/*]+$/.test(corsOrigin) ||
        new URL(corsOrigin).origin !== corsOrigin) {
      throw new Error('Dimsee: corsOrigin must be an explicit HTTPS origin in production');
    }
  }

  // Connect to MongoDB using mongoUri from props
  const database = mongoose.connect(mongoUri);
  database.catch(error => console.error('MongoDB connection error:', error.message));
  const sessionClient = database.then(() => mongoose.connection.getClient());
  sessionClient.catch(() => {});

  const app = express();
  app.locals.ready = database;
  if (trustProxy !== undefined) app.set('trust proxy', trustProxy);

  // Middleware
  app.use(cors({
    origin: corsOrigin,
    credentials: true
  }));
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/auth', helmet());
  app.use(session({
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({
      clientPromise: sessionClient,
      collectionName: 'sessions'
    }),
    cookie: {
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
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
    jwtSecret,
    jwtExpiry,
    jwtRefreshSecret,
    jwtRefreshExpiry,
    cookieMaxAge,
    corsOrigin,
    enableOAuth,
    configuredProviders,
    mongoUri
  };

  // Rate limiting on sensitive auth endpoints
  const authLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 5,
    message: { success: false, message: 'Too many attempts. Please try again later.' }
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
  }, authRoutes);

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

module.exports = { createAuthBackend, authMiddleware, User, audit, requireRole, Organization };
