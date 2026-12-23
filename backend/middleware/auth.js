const { verifyToken, sessionFilter } = require('../services/credentials');
const User = require('../models/User');

async function authMiddleware(req, res, next) {
  const config = req.app?.locals?.authConfig;
  const authorization = req.headers?.authorization;
  const bearer = typeof authorization === 'string' && /^Bearer +([^ ]+)$/i.exec(authorization);
  const token = req.cookies?.authToken || bearer?.[1];
  if (!token) {
    return res.status(401).json({ success: false, message: 'Access denied. No token provided.' });
  }

  const invalid = () => res.status(401).json({ success: false, message: 'Invalid token' });
  const decoded = verifyToken(token, 'access', config);
  if (!decoded) return invalid();
  if (decoded.sid) {
    try {
      if (!await User.exists(sessionFilter(decoded.userId, decoded.sid))) return invalid();
    } catch (error) {
      return next(error);
    }
  }
  req.user = decoded;
  next();
}

module.exports = authMiddleware;
