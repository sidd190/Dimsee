import { createAuthBackend, requireRole, authMiddleware, type InferSession } from 'dimsee/backend';
import { AuthForm, AuthProvider, AuthStatus, SecuritySettings, useAuth } from 'dimsee/frontend';

const app = createAuthBackend({
  preset: 'scale',
  sessionFields(user) {
    // @ts-expect-error A projection receives the serialized user only.
    user.password;
    return { initial: user.username.slice(0, 1), flags: ['beta'], accountAge: Date.parse(user.createdAt) };
  }
});
app.get('/teams/:orgId', authMiddleware, requireRole('admin'));
const ready: Promise<unknown> = app.locals.ready;
const result: string = app.audit({format: 'json'});
const passed: boolean = app.audit().passed;
type Session = InferSession<typeof app>;

function Identity() {
  const {user} = useAuth<typeof app>();
  if (!user) return null;
  const session: Session = user;
  const age: number = session.custom.accountAge;
  const flags: string[] = user.custom.flags;
  // @ts-expect-error Undeclared custom fields must fail to compile.
  user.custom.misspelled;
  // @ts-expect-error Sensitive records are not in the public session.
  user.authSessions;
  return <div>{user.custom.initial.toUpperCase()}{age}{flags.join(',')}</div>;
}

export function Example() {
  return <AuthProvider apiUrl="/api/auth">
    <AuthStatus unauthenticatedComponent={<AuthForm mode="signin" passkeys onError={e => e.message} />}>
      <Identity /><SecuritySettings />
    </AuthStatus>
  </AuthProvider>;
}

// @ts-expect-error Unknown modes are invalid.
const badForm = <AuthForm mode="bogus" />;
// @ts-expect-error Roles are restricted to the actual role hierarchy.
requireRole('root');
// @ts-expect-error Projections must synchronously return JSON fields.
createAuthBackend({sessionFields: async () => ({ meaning: 42 })});
// @ts-expect-error A duration needs units if supplied as a string.
createAuthBackend({jwtExpiry: '86400'});
