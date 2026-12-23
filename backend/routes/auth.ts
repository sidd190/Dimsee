import { write } from '../services/write';
import type { Request, Response, NextFunction, RequestHandler } from 'express';
import type { ResolvedConfig } from '../../types/backend';
type Provider = 'google' | 'github';
const { sessionUser } = require('../sessionUser');
const { challengeMfa } = require('../strongAuth');
// backend/routes/auth.js - Authentication Routes
const { issueTokens, legacyMatch, startFamily, revokeFamily, rotate, verifyToken } = require('../services/credentials');
import express from 'express';
import { z } from 'zod';
const passport = require('passport');
const User = require('../models/User');

const router = express.Router();

// Bcrypt only consumes the first 72 bytes.
const passwordSchema = z.string()
  .min(12, 'Password must be at least 12 characters')
  .refine(value => Buffer.byteLength(value) <= 72, 'Password must be at most 72 UTF-8 bytes');

const setPasswordSchema = z.object({ password: passwordSchema });

const signupSchema = z.object({
  username: z.string()
    .min(3, 'Username must be at least 3 characters')
    .max(20, 'Username must be less than 20 characters')
    .regex(/^[a-zA-Z0-9_]+$/, 'Username can only contain letters, numbers, and underscores'),
  email: z.string()
    .email('Please enter a valid email address'),
  password: passwordSchema,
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

const validateBody = (schema: z.ZodType): RequestHandler => (req, res, next) => {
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
const resolveOAuthRedirect = (value: unknown, frontendUrl: string) => {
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

const passportFor = (req: Request) => req.app.locals.authPassport || passport;

const requireOAuth = (provider: Provider): RequestHandler => (req, res, next) => {
  const { enableOAuth, configuredProviders } = req.app.locals.authConfig;
  if (!enableOAuth || configuredProviders?.[provider] === false) {
    return res.status(403).json({ success: false, message: 'OAuth is not enabled' });
  }
  next();
};

const startOAuth = (provider: Provider): RequestHandler => async (req, res) => {
  const redirect = resolveOAuthRedirect(req.query.redirectUrl, req.app.locals.authConfig.corsOrigin);
  if (req.query.redirectUrl !== undefined && !redirect) {
    return res.status(400).json({ success: false, message: 'Invalid OAuth redirect URL' });
  }
  const url = await req.app.locals.oauthClients[provider].start(req, redirect);
  res.redirect(url);
};

const finishOAuth = (provider: Provider): RequestHandler => async (req, res, next) => {
  const config = req.app.locals.authConfig;
  let result;
  try {
    result = await req.app.locals.oauthClients[provider].finish(req);
  } catch {
    return res.status(401).json({ success: false, message: 'Provider sign-in failed. Start again.' });
  }
  const { user, destination } = result;
  const target = resolveOAuthRedirect(destination, config.corsOrigin) || config.corsOrigin;
  if (user.mfaEnabled) return challengeMfa(req, res, user, target);
  await new Promise<void>((resolve, reject) => req.login(user, err => err ? reject(err) : resolve()));
  try {
    await setAuthCookies(req, res, user);
    res.redirect(target);
  } catch (error) {
    req.logout(() => next(error));
  }
};

const getCookieOptions = (config: ResolvedConfig, maxAge?: number) => {
  const secure = config?.production ?? process.env.NODE_ENV === 'production';
  return { httpOnly: true, secure, sameSite: secure ? 'strict' as const : 'lax' as const,
    ...(maxAge !== undefined && { maxAge }) };
};

const writeAuthCookies = (res: Response, tokens: {accessToken: string; refreshToken: string}, config: ResolvedConfig) => {
  const options = getCookieOptions(config, config.cookieMaxAge);
  res.cookie('authToken', tokens.accessToken, options);
  res.cookie('refreshToken', tokens.refreshToken, options);
};

const setAuthCookies = async (req: Request, res: Response, user: Express.User) => {
  const config = req.app.locals.authConfig;
  const tokens = issueTokens(user._id, config, req.session?.passport?.user?.sid);
  await startFamily(user._id, tokens.family);
  if (req.session) req.session.authenticatedAt = Date.now();
  writeAuthCookies(res, tokens, config);
};

const checkPassword: RequestHandler = async (req, res, next) => {
  const policy = req.app.locals.authConfig?.checkPassword;
  try {
    if (policy && await policy(req.body.password) !== true) {
      const message = 'Choose a password that meets the password policy';
      return res.status(400).json({ success: false, message, errors: [{ field: 'password', message }] });
    }
    next();
  } catch (error) {
    next(error);
  }
};

// Middleware to check if user is authenticated
const isAuthenticated: RequestHandler = (req, res, next) => {
  if (req.isAuthenticated()) {
    return next();
  }
  res.status(401).json({ success: false, message: 'Not authenticated' });
};

// Password enrollment is available only to OAuth users who do not have one.
router.post('/set-password', isAuthenticated, validateBody(setPasswordSchema), checkPassword, async (req, res, next) => {
  try {
    const result = await User.enrollPassword(req.user!.id, req.body.password, req.app.locals.authConfig.bcryptCost);
    if (result.modifiedCount !== 1) {
      return res.status(409).json({ success: false, message: 'Password enrollment is unavailable' });
    }
    res.clearCookie('refreshToken', getCookieOptions(req.app.locals.authConfig));
    res.clearCookie('authToken', getCookieOptions(req.app.locals.authConfig));
    res.json({ success: true, message: 'Password set successfully' });
  } catch (error) {
    next(error);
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

for (const provider of ['google', 'github'] as const) {
  router.get('/' + provider, requireOAuth(provider), startOAuth(provider));
  router.get('/' + provider + '/callback', requireOAuth(provider), finishOAuth(provider));
}

// Sign up route
router.post('/signup', validateBody(signupSchema), checkPassword, async (req, res) => {
  try {
    const { username, email, password } = req.body;

    const config = req.app.locals.authConfig;
    const { user, tokens } = await write(async session => {
      // Reconstruct on transaction retry so bcrypt only sees the original password.
      const user = new User({ username, email, password });
      const tokens = issueTokens(user._id, config);
      user.authSessions = [tokens.family];
      if (user.$locals) {
        user.$locals.loginSid = tokens.family.sid;
        user.$locals.bcryptCost = config.bcryptCost;
      }
      await user.save({ session });
      return { user, tokens };
    });
    const publicUser = sessionUser(req, user);
    config.sendVerification?.(user);
    // Log in the user after signup
    req.login(user, (err) => {
      if (err) {
        config.onEvent?.({ type: 'signup.session-failed' });
        return res.status(500).json({
          success: false,
          message: 'Error logging in after signup'
        });
      }

      if (req.session) req.session.authenticatedAt = Date.now();
      writeAuthCookies(res, tokens, config);
      res.json({
        success: true,
        message: 'Signup successful',
        user: publicUser
      });
    });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 11000) {
      return res.status(400).json({ success: false, message: 'Unable to register with these details.' });
    }
    req.app.locals.authConfig?.onEvent?.({ type: 'signup.failed' });
    res.status(500).json({
      success: false,
      message: 'Error creating user',
      errors: [{ field: 'general', message: 'Internal server error' }]
    });
  }
});

// Sign in route
router.post('/signin', validateBody(signinSchema), (req, res, next) => {
  passportFor(req).authenticate('local', async (err: unknown, user: Express.User | false, info: {message?: string}) => {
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
        message: info?.message || 'Invalid credentials',
        errors: [{ field: 'general', message: info?.message || 'Invalid credentials' }]
      });
    }
    if (user.mfaEnabled) {
      try { await challengeMfa(req, res, user); } catch (error) { next(error); }
      return;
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
        res.json({ success: true, message: 'Login successful', user: sessionUser(req, user) });
      } catch (error) {
        req.logout(() => next(error));
      }
    });
  })(req, res, next);
});

router.post('/signout', (req, res, next) => {
  const refreshToken = req.cookies?.refreshToken;
  const config = req.app.locals.authConfig;
  const login = req.session?.passport?.user;
  const credential = verifyToken(refreshToken, 'refresh', config) ||
    verifyToken(req.cookies?.authToken, 'access', config);
  req.logout(async (error) => {
    if (error) return next(error);
    try {
      if (login?.sid) await revokeFamily(login.id, login.sid);
      if (credential?.sid && credential.sid !== login?.sid) {
        await revokeFamily(credential.userId, credential.sid);
      } else if (!credential?.sid && typeof refreshToken === 'string' && refreshToken) {
        await User.updateOne({ refreshToken: legacyMatch(refreshToken) }, { $unset: { refreshToken: 1 } });
      }
      res.clearCookie('authToken', getCookieOptions(config));
      res.clearCookie('refreshToken', getCookieOptions(config));
      res.json({ success: true, message: 'Signed out successfully' });
    } catch (error) {
      next(error);
    }
  });
});

router.post('/refresh-token', async (req, res, next) => {
  const token = req.cookies?.refreshToken || req.body?.refreshToken;
  const config = req.app.locals.authConfig;
  try {
    const tokens = await rotate(token, config);
    if (!tokens) return res.status(401).json({ success: false, message: 'Invalid refresh token' });
    writeAuthCookies(res, tokens, config);
    res.json({ success: true, message: 'Tokens refreshed successfully', accessToken: tokens.accessToken });
  } catch (error) {
    next(error);
  }
});

// Get current user route
router.get('/me', isAuthenticated, (req, res) => {
  res.json({
    success: true,
    user: sessionUser(req, req.user)
  });
});

module.exports = Object.assign(router, { setAuthCookies });
