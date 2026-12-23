// backend/routes/auth.js - Authentication Routes
const { createHash, randomUUID } = require('node:crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const passport = require('passport');
const User = require('../models/User');

const router = express.Router();

// Validation schemas
const signupSchema = z.object({
  username: z.string()
    .min(3, 'Username must be at least 3 characters')
    .max(20, 'Username must be less than 20 characters')
    .regex(/^[a-zA-Z0-9_]+$/, 'Username can only contain letters, numbers, and underscores'),
  email: z.string()
    .email('Please enter a valid email address'),
  password: z.string()
    .min(6, 'Password must be at least 6 characters')
    .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, 'Password must contain at least one uppercase letter, one lowercase letter, and one number'),
  confirmPassword: z.string()
}).refine((data) => data.password === data.confirmPassword, {
  message: "Passwords don't match",
  path: ["confirmPassword"]
});

const signinSchema = z.object({
  // Existing accounts may use addresses accepted by the earlier signup rules.
  email: z.string().min(1, 'Email is required'),
  password: z.string().min(1, 'Password is required')
});

const validateBody = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: result.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'general',
        message: issue.message
      }))
    });
  }
  req.body = result.data;
  next();
};

// Resolve relative paths against the frontend and reject external destinations.
const resolveOAuthRedirect = (value, frontendUrl) => {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const frontend = new URL(frontendUrl);
    const target = new URL(value, frontend);
    if (!['http:', 'https:'].includes(target.protocol) ||
        target.origin !== frontend.origin || target.username || target.password) {
      return null;
    }
    return target.href;
  } catch {
    return null;
  }
};

const passportFor = (req) => req.app.locals.authPassport || passport;

const requireOAuth = (provider) => (req, res, next) => {
  const { enableOAuth, configuredProviders } = req.app.locals.authConfig;
  if (!enableOAuth || configuredProviders?.[provider] === false) {
    return res.status(403).json({ success: false, message: 'OAuth is not enabled' });
  }
  next();
};

const startOAuth = (provider, scope) => (req, res, next) => {
  const redirect = resolveOAuthRedirect(req.query.redirectUrl, req.app.locals.authConfig.corsOrigin);
  if (req.query.redirectUrl !== undefined && !redirect) {
    return res.status(400).json({ success: false, message: 'Invalid OAuth redirect URL' });
  }
  if (!req.session) return next(new Error('OAuth requires session middleware'));
  req.session.oauthRedirects = { ...req.session.oauthRedirects, [provider]: redirect };
  passportFor(req).authenticate(provider, { scope })(req, res, next);
};

// Capture the destination before Passport regenerates the session on login.
const takeOAuthRedirect = (provider) => (req, res, next) => {
  res.locals.oauthRedirect = req.session?.oauthRedirects?.[provider];
  if (req.session?.oauthRedirects) delete req.session.oauthRedirects[provider];
  next();
};

const finishOAuth = async (req, res, next) => {
  try {
    await setAuthCookies(req, res, req.user);
    res.redirect(resolveOAuthRedirect(res.locals.oauthRedirect, req.app.locals.authConfig.corsOrigin) ||
      req.app.locals.authConfig.corsOrigin);
  } catch (error) {
    next(error);
  }
};

// Preserve legacy refresh records until their next successful rotation.
const hashRefreshToken = (token) => createHash('sha256').update(token).digest('hex');
const refreshFilter = (token) => ({ $in: [hashRefreshToken(token), token] });

const issueTokens = (userId, config) => ({
  accessToken: jwt.sign({ userId }, config.jwtSecret, { expiresIn: config.jwtExpiry || '15m' }),
  refreshToken: jwt.sign({ userId }, config.jwtRefreshSecret, {
    expiresIn: config.jwtRefreshExpiry || '7d',
    jwtid: randomUUID()
  })
});

const getCookieOptions = (maxAge) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: process.env.NODE_ENV === 'production' ? 'strict' : 'lax',
  ...(maxAge !== undefined && { maxAge })
});

const writeAuthCookies = (res, tokens, maxAge) => {
  res.cookie('authToken', tokens.accessToken, getCookieOptions(maxAge));
  res.cookie('refreshToken', tokens.refreshToken, getCookieOptions(maxAge));
};

const setAuthCookies = async (req, res, user) => {
  const config = req.app.locals.authConfig;
  const tokens = issueTokens(user._id, config);
  user.refreshToken = hashRefreshToken(tokens.refreshToken);
  await user.save({ validateBeforeSave: false });
  writeAuthCookies(res, tokens, config.cookieMaxAge);
};

// Middleware to check if user is authenticated
const isAuthenticated = (req, res, next) => {
  if (req.isAuthenticated()) {
    return next();
  }
  res.status(401).json({ success: false, message: 'Not authenticated' });
};

// Set password route for OAuth users
router.post('/set-password', isAuthenticated, async (req, res) => {
  try {
    const { password } = req.body;

    if (!password || password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters long',
        errors: [{ field: 'password', message: 'Password must be at least 6 characters long' }]
      });
    }

    // Get the current user
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Set the password
    await user.setPassword(password);

    res.json({
      success: true,
      message: 'Password set successfully'
    });
  } catch (error) {
    console.error('Error setting password:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to set password',
      errors: [{ field: 'password', message: 'Internal server error' }]
    });
  }
});

// OAuth status route
router.get('/oauth-status', (req, res) => {
  const authConfig = req.app?.locals?.authConfig || {};
  const { enableOAuth = false, oauth = {}, configuredProviders } = authConfig;

  const googleEnabled = configuredProviders?.google ?? Boolean(
    enableOAuth && (oauth.google?.clientId || process.env.GOOGLE_CLIENT_ID)
  );
  const githubEnabled = configuredProviders?.github ?? Boolean(
    enableOAuth && (oauth.github?.clientId || process.env.GITHUB_CLIENT_ID)
  );

  res.json({
    enabled: googleEnabled || githubEnabled,
    providers: {
      google: googleEnabled,
      github: githubEnabled,
    },
  });
});

// Google OAuth routes
router.get('/google', requireOAuth('google'), startOAuth('google', ['profile', 'email']));

router.get('/google/callback',
  requireOAuth('google'),
  takeOAuthRedirect('google'),
  (req, res, next) => passportFor(req).authenticate('google', { failureRedirect: '/login' })(req, res, next),
  finishOAuth
);

// GitHub OAuth routes
router.get('/github',
  requireOAuth('github'), startOAuth('github', ['user:email'])
);

router.get('/github/callback',
  requireOAuth('github'),
  takeOAuthRedirect('github'),
  (req, res, next) => passportFor(req).authenticate('github', { failureRedirect: '/login' })(req, res, next),
  finishOAuth
);

// Sign up route
router.post('/signup', validateBody(signupSchema), async (req, res) => {
  try {
    const { username, email, password } = req.body;

    // Check if user already exists
    const existingUser = await User.findOne({
      $or: [{ email }, { username }]
    });

    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'User already exists',
        errors: [
          { field: 'email', message: 'Email is already registered' }
        ]
      });
    }

    // Create new user
    const user = new User({
      username,
      email,
      password
    });

    const config = req.app.locals.authConfig;
    const tokens = issueTokens(user._id, config);
    user.refreshToken = hashRefreshToken(tokens.refreshToken);
    await user.save();
    // Log in the user after signup
    req.login(user, (err) => {
      if (err) {
        console.error('Login error after signup:', err);
        return res.status(500).json({
          success: false,
          message: 'Error logging in after signup'
        });
      }

      writeAuthCookies(res, tokens, config.cookieMaxAge);
      res.json({
        success: true,
        message: 'Signup successful',
        user: user.toJSON()
      });
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ success: false, message: 'User already exists' });
    }
    console.error('Signup error:', error);
    res.status(500).json({
      success: false,
      message: 'Error creating user',
      errors: [{ field: 'general', message: 'Internal server error' }]
    });
  }
});

// Sign in route
router.post('/signin', validateBody(signinSchema), (req, res, next) => {
  passportFor(req).authenticate('local', async (err, user, info) => {
    if (err) {
      return res.status(500).json({
        success: false,
        message: 'Authentication error',
        errors: [{ field: 'general', message: 'Internal server error' }]
      });
    }

    if (!user) {
      return res.status(401).json({
        success: false,
        message: info.message || 'Invalid credentials',
        errors: [{ field: 'general', message: info.message || 'Invalid credentials' }]
      });
    }
    req.login(user, async (err) => {
      if (err) {
        return res.status(500).json({
          success: false,
          message: 'Login error',
          errors: [{ field: 'general', message: 'Internal server error' }]
        });
      }

      try {
        await setAuthCookies(req, res, user);
        res.json({ success: true, message: 'Login successful', user: user.toJSON() });
      } catch (error) {
        req.logout(() => next(error));
      }
    });
  })(req, res, next);
});

// Clear the active refresh credential only if it belongs to this request.
router.post('/signout', (req, res, next) => {
  const refreshToken = req.cookies?.refreshToken;
  req.logout(async (error) => {
    if (error) return next(error);
    res.clearCookie('authToken', getCookieOptions());
    res.clearCookie('refreshToken', getCookieOptions());
    try {
      if (typeof refreshToken === 'string' && refreshToken) {
        await User.updateOne({ refreshToken: refreshFilter(refreshToken) }, { $unset: { refreshToken: 1 } });
      }
      res.json({ success: true, message: 'Signed out successfully' });
    } catch (error) {
      next(error);
    }
  });
});

router.post('/refresh-token', async (req, res, next) => {
  const token = req.cookies?.refreshToken || req.body?.refreshToken;
  const config = req.app.locals.authConfig;
  const reject = () => res.status(401).json({ success: false, message: 'Invalid refresh token' });
  if (typeof token !== 'string' || !token) return reject();

  let userId;
  try {
    ({ userId } = jwt.verify(token, config.jwtRefreshSecret, { algorithms: ['HS256'] }));
  } catch {
    return reject();
  }
  if (typeof userId !== 'string' || !userId) return reject();

  try {
    const tokens = issueTokens(userId, config);
    // An expected-value update allows only one rotation to win, including on standalone MongoDB.
    const result = await User.updateOne(
      { _id: userId, refreshToken: refreshFilter(token) },
      { $set: { refreshToken: hashRefreshToken(tokens.refreshToken) } }
    );
    if (result.modifiedCount !== 1) return reject();

    writeAuthCookies(res, tokens, config.cookieMaxAge);
    res.json({ success: true, message: 'Tokens refreshed successfully', accessToken: tokens.accessToken });
  } catch (error) {
    next(error);
  }
});

// Get current user route
router.get('/me', isAuthenticated, (req, res) => {
  res.json({
    success: true,
    user: req.user.toJSON()
  });
});

module.exports = router;
