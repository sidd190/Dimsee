import type { Request, Response, NextFunction, RequestHandler } from 'express';
const { verifyToken, sessionFilter } = require('../services/credentials');
const User = require('../models/User');

async function authMiddleware(req: Request, res: Response, next: NextFunction) {
  const config = req.app?.locals?.authConfig;
  const authorization = req.headers?.authorization;
  const bearer = /^Bearer +([^ ]+)$/i.exec(authorization || '');
  const token = req.cookies?.authToken || bearer?.[1];
  if (!token) {
    return res.status(401).json({ success: false, message: 'Access denied. No token provided.' });
  }

  const invalid = () => res.status(401).json({ success: false, message: 'Invalid token' });
  const decoded = verifyToken(token, 'access', config);
  if (!decoded) return invalid();
  if (decoded.sid || config?.mfaConfigured) {
    try {
      if (!await User.exists(decoded.sid ? sessionFilter(decoded.userId, decoded.sid) : { _id: decoded.userId, mfaEnabled: { $ne: true } })) return invalid();
    } catch (error) {
      return next(error);
    }
  }
  req.user = decoded;
  next();
}

module.exports = authMiddleware;
