import express, { type Request, type RequestHandler, type Response } from 'express';
import mongoose, { type Types } from 'mongoose';
import { z } from 'zod';
import { createHash, randomBytes } from 'node:crypto';
import type { AuthConfig, Mail, ResolvedConfig, UserRecord } from '../types/backend';
import Organization = require('./models/Organization');
const { requireRole }: { requireRole(role?: 'admin'): RequestHandler } = require('./middleware/rbac');
const User: mongoose.Model<UserRecord> = require('./models/User');

type Account = Pick<UserRecord, 'email' | 'verifiedEmail' | 'emailVerifiedAt'> & { _id: Types.ObjectId };
type SessionRequest = Request & {
  isAuthenticated?(): boolean;
  user: Account & { userId?: string; id?: string };
  session: { activeOrgId?: string };
  orgMembership: { role: 'owner' | 'admin' | 'member' };
  organization: { _id: Types.ObjectId; name: string };
};
type Settings = Pick<ResolvedConfig, 'corsOrigin' | 'production' | 'onEvent'>;
type InvitationSender = NonNullable<AuthConfig['organizations']>['send'];
const verificationSchema = new mongoose.Schema({
  _id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  email: { type: String, required: true },
  hash: { type: String, required: true },
  expiresAt: { type: Date, expires: 0, required: true }
});
const Verification = mongoose.model('DimseeVerification', verificationSchema);
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const tokenOf = (req: Request) => {
  const token = req.body?.token;
  return typeof token === 'string' && /^[a-zA-Z0-9_-]{43}$/.test(token) ? digest(token) : null;
};
const reject = (res: Response, code: number, message: string) => res.status(code).json({ success: false, message });
const invalid = (res: Response) => reject(res, 400, 'Check the signed-in account or request a new link.');
const loggedIn: RequestHandler = (req, res, next) => (req as SessionRequest).isAuthenticated?.() && (req as SessionRequest).user?._id
  ? next() : reject(res, 401, 'Sign in first.');
const route = (fn: (req: SessionRequest, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next) => fn(req as SessionRequest, res).catch(next);

export const requireVerifiedEmail: RequestHandler = async (req, res, next) => {
  try {
    const account = (req as SessionRequest).user;
    const id = account?.userId || account?._id || account?.id;
    if (!mongoose.isObjectIdOrHexString(id)) return reject(res, 401, 'Sign in first.');
    const valid = await User.exists({
      _id: id, emailVerifiedAt: { $type: 'date' }, $expr: { $eq: ['$verifiedEmail', '$email'] }
    });
    if (!valid) return reject(res, 403, 'Verify your current email address first.');
    return next();
  } catch (error) {
    return next(error);
  }
}

// Deliberately opt in. Never log a production sign-in URL or recipient address.
export async function consoleTransport({ url, kind = 'magic-link' }: Mail & { kind?: string }) {
  if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname)) {
    throw new Error('Console delivery is restricted to local development.');
  }
  console.info('[Dimsee local ' + kind + ']', url);
}

function delivery<K extends 'verifyUrl' | 'inviteUrl', S>(options: (Record<K, string> & {send:S}) | undefined, key: K, settings: Settings) {
  if (!options) return null;
  if (typeof options.send !== 'function' || (settings.production && options.send === consoleTransport)) {
    throw new TypeError('Configure an email transport for ' + key);
  }
  const url = new URL(options[key]);
  if (url.origin !== settings.corsOrigin || !['http:', 'https:'].includes(url.protocol) ||
      url.username || url.password || url.search || url.hash) {
    throw new Error(key + ' must use corsOrigin without credentials, query or fragment.');
  }
  return { send: options.send, url: url.href };
}

export function createAccountTools(config: AuthConfig, settings: Settings) {
  const verification = delivery(config.emailVerification, 'verifyUrl', settings);
  const invites = delivery(config.organizations, 'inviteUrl', settings);
  if (settings.production && config.magicLink?.send === consoleTransport) {
    throw new TypeError('Configure a production email transport for magicLink.');
  }

  async function sendVerification(user: Account) {
    if (!verification || (user.emailVerifiedAt && user.verifiedEmail === user.email)) return;
    const token = randomBytes(32).toString('base64url');
    const hash = digest(token);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    try {
      await Verification.updateOne({ _id: user._id }, { email: user.email, hash, expiresAt }, { upsert: true });
      await verification.send({ kind: 'verify-email', to: user.email, expiresAt, url: verification.url + '#verify=' + token });
    } catch {
      await Verification.deleteOne({ _id: user._id, hash }).catch(() => {});
      settings.onEvent({ type: 'verification.delivery-failed' });
    }
  }

  function router(limiter: RequestHandler) {
    const routes = express.Router();
    if (verification) {
      routes.post('/email-verification/send', loggedIn, limiter, (req, res) => {
        sendVerification((req as SessionRequest).user);
        res.status(202).json({ success: true, message: 'Check your inbox for a verification link.' });
      });
      routes.post('/email-verification/confirm', loggedIn, limiter, route(async (req, res) => {
        const hash = tokenOf(req);
        if (!hash) return invalid(res);
        const email = req.user.email;
        const proof = await Verification.findOneAndDelete({
          _id: req.user._id, email, hash, expiresAt: { $gt: new Date() }
        });
        if (!proof) return invalid(res);
        const result = await User.updateOne({ _id: req.user._id, email }, {
          $set: { verifiedEmail: email, emailVerifiedAt: new Date() }
        });
        if (!result.matchedCount) return invalid(res);
        res.json({ success: true, message: 'Email verified.' });
      }));
    }
    if (invites) routes.use('/organizations', organizationRoutes(invites, limiter, settings.onEvent, Boolean(verification)));
    return routes;
  }

  return { router, sendVerification: verification ? sendVerification : undefined };
}

const organizationInput = z.object({
  name: z.string().trim().min(1).max(100),
  slug: z.string().trim().toLowerCase().min(2).max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
});
const invitationInput = z.object({
  email: z.string().trim().toLowerCase().max(254).email(),
  role: z.enum(['member', 'admin']).default('member')
});

function organizationRoutes(
  delivery: { send: InvitationSender; url: string }, limiter: RequestHandler,
  onEvent: Settings['onEvent'], needsVerification: boolean
) {
  const router = express.Router();
  router.use(loggedIn);
  if (needsVerification) router.use(requireVerifiedEmail);
  router.get('/', route(async (req, res) => {
    const docs = await Organization.find({ 'members.userId': req.user._id },
      { name: 1, slug: 1, members: { $elemMatch: { userId: req.user._id } } }).sort({ name: 1 }).lean();
    const organizations = docs.map(doc => ({
      id: String(doc._id), name: doc.name, slug: doc.slug, role: doc.members[0].role
    }));
    const active = organizations.find(org => org.id === req.session.activeOrgId);
    res.json({ success: true, organizations, activeOrgId: active?.id || null });
  }));
  router.post('/', limiter, route(async (req, res) => {
    const input = organizationInput.safeParse(req.body);
    if (!input.success) return reject(res, 400, 'Provide a name and a short, hyphenated slug.');
    const userId = req.user._id;
    try {
      const org = await Organization.create({ ...input.data, ownerId: userId, members: [{ userId, role: 'owner' }] });
      req.session.activeOrgId = org.id;
      res.status(201).json({ success: true, activeOrgId: org.id, message: 'Organization created.' });
    } catch (error) {
      if (!(error instanceof mongoose.mongo.MongoServerError) || error.code !== 11000) throw error;
      reject(res, 409, 'Choose a different organization slug.');
    }
  }));
  router.post('/:orgId/switch', requireRole(), route(async (req, res) => {
    req.session.activeOrgId = String(req.organization._id);
    res.json({ success: true, activeOrgId: req.session.activeOrgId, message: 'Organization switched.' });
  }));
  router.post('/:orgId/invitations', requireRole('admin'), limiter, route(async (req, res) => {
    const input = invitationInput.safeParse(req.body);
    if (!input.success) return reject(res, 400, 'Provide an email address and a member or admin role.');
    const { email, role } = input.data;
    if (role === 'admin' && req.orgMembership.role !== 'owner') {
      return reject(res, 403, 'Only owners can invite admins.');
    }
    const id = req.organization._id;
    const token = randomBytes(32).toString('base64url');
    const invitation = { hash: digest(token), email, role, expiresAt: new Date(Date.now() + 7 * 86400000) };
    // Replace prior invitations for this address, dropping expired entries in the same write.
    const updated = await Organization.updateOne({
      _id: id,
      members: { $elemMatch: { userId: req.user._id, role: req.orgMembership.role } }
    }, [{ $set: { invitations: { $concatArrays: [
      { $filter: {
        input: { $ifNull: ['$invitations', []] }, as: 'inv',
        cond: { $and: [
          { $gt: ['$$inv.expiresAt', '$$NOW'] },
          { $ne: ['$$inv.email', { $literal: email }] }
        ] }
      } },
      { $literal: [invitation] }
    ] } } }], { updatePipeline: true });
    if (!updated.matchedCount) return reject(res, 403, 'Membership changed. Refresh and try again.');
    try {
      await delivery.send({
        kind: 'invitation', to: email, role, expiresAt: invitation.expiresAt,
        organization: req.organization.name, url: delivery.url + '#invite=' + token
      });
    } catch {
      await Organization.updateOne({ _id: id }, { $pull: { invitations: { hash: invitation.hash } } });
      onEvent({ type: 'invitation.delivery-failed' });
      return reject(res, 503, 'Delivery failed. Send a new invitation.');
    }
    res.status(202).json({ success: true, message: 'Invitation sent.' });
  }));

  for (const action of ['accept', 'decline']) {
    router.post('/invitations/' + action, limiter, route(async (req, res) => {
      const hash = tokenOf(req);
      if (!hash) return invalid(res);
      const proof = { hash, email: req.user.email, expiresAt: { $gt: new Date() } };
      const org = await Organization.findOne({ invitations: { $elemMatch: proof } }).select('+invitations').lean();
      if (!org) return invalid(res);
      const invitation = org.invitations?.find(item => item.hash === hash);
      if (!invitation) return invalid(res);
      const filter: Record<string, unknown> = { _id: org._id, invitations: { $elemMatch: proof } };
      const update: mongoose.UpdateQuery<mongoose.InferSchemaType<typeof Organization.schema>> = { $pull: { invitations: { hash } } };
      const joined = org.members.some(m => String(m.userId) === String(req.user._id));
      if (action === 'accept' && !joined) {
        filter['members.userId'] = { $ne: req.user._id };
        update.$push = { members: { userId: req.user._id, role: invitation.role } };
      }
      const result = await Organization.updateOne(filter, update);
      if (!result.modifiedCount) return invalid(res);
      if (action === 'accept') req.session.activeOrgId = String(org._id);
      res.json({ success: true, message: action === 'accept' ? 'Organization selected.' : 'Invitation declined.',
        activeOrgId: req.session.activeOrgId || null });
    }));
  }
  return router;
}
