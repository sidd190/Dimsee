import type { PublicUser, SessionFields } from '../types/session';
import type { Request } from 'express';

interface SerializableUser {
  toJSON(): PublicUser;
}

// The callback receives the same serialized view sent over HTTP. Calling it
// with a Mongoose document could expose password digests or recovery material.
export function sessionUser(req: Request, user: SerializableUser) {
  const value = user.toJSON();
  const project: ((user: Readonly<PublicUser>) => SessionFields) | undefined =
    req.app.locals.authConfig?.sessionFields;
  if (!project) return value;
  const custom = project(Object.freeze(JSON.parse(JSON.stringify(value))));
  if (!custom || typeof custom !== 'object' || Array.isArray(custom) || typeof custom.then === 'function') {
    throw new TypeError('sessionFields must return a synchronous object');
  }
  return { ...value, custom };
}
