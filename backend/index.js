// backend/index.js - Main Backend Export
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const rateLimit = require('express-rate-limit');
const path = require('path');

// Use path.join for proper path resolution
const authRoutes = require(path.join(__dirname, 'routes', 'auth'));
const authMiddleware = require(path.join(__dirname, 'middleware', 'auth'));
const { passport: passportInstance, configureOAuthStrategies } = require(path.join(__dirname, 'config', 'passport'));
const User = require(path.join(__dirname, 'models', 'User'));

require('dotenv').config();

const createAuthBackend = (config = {}) => {
  const { 
    mongoUri = 'mongodb://localhost:27017/mern-auth',
    jwtSecret = 'your-secret-key-change-in-production',
    jwtExpiry = '15m', //your-expiry-for-access-token-ideal-set-it-to-15m',
    jwtRefreshSecret = 'your-secret-key-change-in-production',
    jwtRefreshExpiry = '7d', //'your-expiry-for-refresh-token-ideal-set-it-to-7d',
    corsOrigin = 'http://localhost:5173',
    cookieMaxAge = 7 * 24 * 60 * 60 * 1000, // 7 days
    enableOAuth = false, // OAuth disabled by default
    oauth = {}
  } = config;

  // Connect to MongoDB using mongoUri from props
  mongoose.connect(mongoUri)
    .then(() => console.log('MongoDB connected successfully'))
    .catch(err => console.error('MongoDB connection error:', err));

  const app = express();

  // Middleware
  app.use(cors({
    origin: corsOrigin,
    credentials: true
  }));
  app.use(express.json());
  app.use(cookieParser());
  app.use(session({
    secret: jwtSecret,
    expiry: jwtExpiry,
    refreshSecret: jwtRefreshSecret,
    refreshExpiry: jwtRefreshExpiry,
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({
      mongoUrl: mongoUri,
      collectionName: 'sessions'
    }),
    cookie: {
      secure: process.env.NODE_ENV === 'production',
      maxAge: cookieMaxAge
    }
  }));

  // Initialize Passport
  app.use(passportInstance.initialize());
  app.use(passportInstance.session());

  const googleClientId = oauth.google?.clientId || process.env.GOOGLE_CLIENT_ID;
  const githubClientId = oauth.github?.clientId || process.env.GITHUB_CLIENT_ID;

  const configuredProviders = {
    google: Boolean(enableOAuth && googleClientId),
    github: Boolean(enableOAuth && githubClientId)
  };

  // Configure OAuth strategies based on priority
  if (enableOAuth) {
    const oAuthConfig = {
      google: {
        clientId: googleClientId,
        clientSecret: oauth.google?.clientSecret || process.env.GOOGLE_CLIENT_SECRET,
        callbackURL: oauth.google?.callbackURL || process.env.GOOGLE_CALLBACK_URL || '/api/auth/google/callback'
      },
      github: {
        clientId: githubClientId,
        clientSecret: oauth.github?.clientSecret || process.env.GITHUB_CLIENT_SECRET,
        callbackURL: oauth.github?.callbackURL || process.env.GITHUB_CALLBACK_URL || '/api/auth/github/callback'
      }
    };
    configureOAuthStrategies(oAuthConfig);
  } else {
    // If OAuth is disabled, pass empty config to disable all strategies
    configureOAuthStrategies({});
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
    oauth,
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

  // Auth routes
  app.use('/api/auth', authRoutes);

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

module.exports = { createAuthBackend, authMiddleware, User };
