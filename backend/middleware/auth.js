// backend/middleware/auth.js - Auth Middleware
const jwt = require('jsonwebtoken');

// Express middleware that protects a route by verifying the `authToken` cookie
// against the app's configured JWT secret. Attach it directly:
//   app.get('/private', authMiddleware, handler)
function authMiddleware(req, res, next) {
  try {
    const jwtSecret = req.app?.locals?.authConfig?.jwtSecret;
    const authorization = req.headers?.authorization;
    const bearer = typeof authorization === 'string' && /^Bearer +([^ ]+)$/i.exec(authorization);
    const token = req.cookies?.authToken || bearer?.[1];

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Access denied. No token provided.'
      });
    }

    const decoded = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
    if (typeof decoded.userId !== 'string' || !decoded.userId) {
      return res.status(401).json({ success: false, message: 'Invalid token' });
    }
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: 'Invalid token'
    });
  }
}

module.exports = authMiddleware;
