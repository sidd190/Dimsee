import type { Request, Response, RequestHandler } from 'express';
import type { Collection } from 'mongodb';
import type { UserRecord } from '../../types/backend';
import type { Factor } from './factor';
import type { Model } from 'mongoose';

interface Account extends UserRecord {
  mfaEnabled?: boolean;
  mfa?: Factor;
}

export const User: Model<Account> = require('../models/User');

export type SignedIn = Request & { user: Express.User & Account };
export type Pending = { owner: string } | { owner: string; sealed: string } |
  { owner: string; challenge: string } | { challenge: string };
export interface Challenge {
  _id: string;
  nonce: string;
  expiresAt: Date;
  attempts: number;
  owner?: string;
  sealed?: string;
  challenge?: string;
}

export interface Key {
  _id: string;
  owner: string;
  name: string;
  publicKey: string;
  counter: number;
  createdAt: Date;
  lastUsedAt?: Date;
}

export type Ready = Promise<{ challenges: Collection<Challenge>; keys: Collection<Key> }>;
export type Issue = (req: Request, purpose: string, record: Pending) => Promise<void>;
export type Complete = (req: Request, res: Response, user: Express.User) => Promise<Response>;
export type Operation = (handler: (req: SignedIn, res: Response) => Promise<Response>) => RequestHandler;
