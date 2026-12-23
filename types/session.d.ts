export type JSONValue = string | number | boolean | null | readonly JSONValue[] | { readonly [field: string]: JSONValue };
export type SessionFields = Record<string, JSONValue>;
export interface PublicUser {
  _id: string;
  email: string;
  username: string;
  hasPassword: boolean;
  authMethod: 'local' | 'github' | 'google';
  createdAt: string;
  updatedAt: string;
  emailVerifiedAt?: string | null;
  verifiedEmail?: string;
  mfaEnabled?: boolean;
}
export type SessionUser<Fields extends SessionFields = {}> =
  PublicUser & (keyof Fields extends never ? {} : { custom: Fields });

export interface SessionSource<Fields extends SessionFields> {
  locals: { authConfig: { sessionFields?: (user: Readonly<PublicUser>) => Fields } };
}
export type InferSession<App> = App extends SessionSource<infer Fields> ? SessionUser<Fields> : PublicUser;
