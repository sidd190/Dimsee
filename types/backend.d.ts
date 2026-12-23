import type { Express, RequestHandler } from 'express';
import type { Model, Mongoose, Types } from 'mongoose';
import type { SessionSource, PublicUser, SessionFields } from './session';
export type { SessionFields, SessionUser, InferSession, PublicUser } from './session';

export type Preset = 'prototype' | 'production' | 'scale';
export type Role = 'member' | 'admin' | 'owner';
export type TTL = number | `${number}${'ms' | 's' | 'm' | 'h' | 'd' | 'w'}`;
export interface OAuthProvider { clientId: string; clientSecret: string; callbackURL?: string }
export interface Mail {
  to: string;
  url: string;
  expiresAt: Date;
}
export type Sender<T extends Mail = Mail> = (message: T) => void | Promise<void>;
export interface AuthEvent { type: string; status?: number; method?: string }

export interface AuthConfig<Fields extends SessionFields = {}> {
  preset?: Preset;
  mongoUri?: string;
  jwtSecret?: string;
  jwtRefreshSecret?: string;
  jwtExpiry?: TTL;
  jwtRefreshExpiry?: TTL;
  jwtIssuer?: string;
  jwtAudience?: string;
  sessionSecret?: string;
  cookieMaxAge?: number;
  corsOrigin?: string;
  enableOAuth?: boolean;
  oauth?: Partial<Record<'github' | 'google', OAuthProvider>>;
  trustProxy?: string | string[] | number | boolean | ((address: string, hop: number) => boolean);
  bcryptCost?: number;
  onEvent?: (event: AuthEvent) => void | Promise<void>;
  breachedPasswordHashes?: ReadonlySet<string>;
  checkPassword?: (password: string) => boolean | Promise<boolean>;
  sessionFields?: (user: Readonly<PublicUser>) => Fields;
  magicLink?: { verifyUrl: string; send: Sender };
  passkeys?: { rpID: string; rpName: string };
  mfa?: { issuer: string; encryptionKey: Buffer };
  emailVerification?: { verifyUrl: string; send: Sender<Mail & {kind: 'verify-email'}> };
  organizations?: { inviteUrl: string; send: Sender<Mail & { kind: 'invitation'; organization: string; role: 'member' | 'admin' }> };
}
export interface ResolvedConfig<Fields extends SessionFields = {}> extends AuthConfig<Fields> {
  mongoUri: string;
  production: boolean;
  rateLimitEnabled: boolean;
  cookieSecure: boolean;
  cookieSameSite: 'lax';
  sessionStore: 'memory' | 'mongo';
  sharedRateLimit: boolean;
  refreshRotation: boolean;
  jwtExpiry: TTL;
  jwtRefreshExpiry: TTL;
  cookieMaxAge: number;
  bcryptCost: number;
  onEvent: NonNullable<AuthConfig['onEvent']>;
}
export type Severity = 'info' | 'warn' | 'error';
export interface Finding {
  id: string; rule: string; severity: Severity; title: string; message: string; remediation: string;
}
export interface AuditReport {
  preset: Preset | 'legacy' | 'unknown';
  passed: boolean;
  counts: Record<Severity, number>;
  findings: Finding[];
  timestamp: string;
}
export interface AuditOptions {
  env?: string;
  format?: 'raw' | 'human' | 'json';
  pretty?: boolean;
  colors?: boolean;
}
export interface AuthApp<Fields extends SessionFields = {}> extends Express {
  locals: Express['locals'] & SessionSource<Fields>['locals'] & {
    ready: Promise<Mongoose>;
    authConfig: ResolvedConfig<Fields> & {
      configuredProviders: { google: boolean; github: boolean };
      mfaConfigured: boolean;
      sendVerification?: (account: Pick<UserRecord, 'email' | 'verifiedEmail' | 'emailVerifiedAt'> & { _id: Types.ObjectId }) => Promise<void>;
    };
  };
  audit(options?: AuditOptions & { format?: 'raw' }): AuditReport;
  audit(options: AuditOptions & { format: 'json' | 'human' }): string;
}
export function createAuthBackend<Fields extends SessionFields = {}>(config?: AuthConfig<Fields>): AuthApp<Fields>;
export function resolvePreset<Fields extends SessionFields = {}>(config?: AuthConfig<Fields>, env?: NodeJS.ProcessEnv): ResolvedConfig<Fields>;
export function audit(config?: AuthConfig | AuthApp, options?: AuditOptions & { format?: 'raw' }): AuditReport;
export function audit(config: AuthConfig | AuthApp, options: AuditOptions & { format: 'human' | 'json' }): string;
export const authMiddleware: RequestHandler;
export const requireVerifiedEmail: RequestHandler;
export function requireRole(role?: Role): RequestHandler;
export const consoleTransport: Sender;
export interface UserRecord {
  username: string;
  email: string;
  password?: string;
  hasPassword: boolean;
  mfaEnabled?: boolean;
  authMethod: PublicUser['authMethod'];
  emailVerifiedAt?: Date;
  verifiedEmail?: string;
  googleId?: string;
  githubId?: string;
  createdAt: Date;
  updatedAt: Date;
}
export interface OrganizationRecord {
  name: string;
  slug: string;
  ownerId: Types.ObjectId;
  members: { userId: Types.ObjectId; role: Role; joinedAt: Date }[];
  createdAt: Date;
  updatedAt: Date;
}
export const User: Model<UserRecord>;
export const Organization: Model<OrganizationRecord>;
