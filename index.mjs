export {
  createAuthBackend, authMiddleware, requireRole, requireVerifiedEmail,
  User, Organization, audit, resolvePreset, consoleTransport
} from './dist/backend/index.js';
