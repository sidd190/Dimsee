import 'passport';
import 'express-session';
import type { PublicUser } from '../types/session';

declare global {
  namespace Express {
    interface User {
      id: string;
      _id: unknown;
      userId?: string;
      mfaEnabled?: boolean;
      toJSON(): PublicUser;
      $locals?: { loginSid?: string; bcryptCost?: number };
    }
    interface Request { organization?: unknown; orgMembership?: unknown }
  }
}
declare module 'express-session' {
  interface SessionData {
    authenticatedAt?: number;
    activeOrgId?: string;
    passport?: { user?: { id: string; sid: string } };
    googleFlow?: ProviderFlow;
    githubFlow?: ProviderFlow;
  }
}
interface ProviderFlow {
  state: string; verifier: string; expires: number; callback: string; destination: string | null;
}
