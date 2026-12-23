# Deploying Dimsee from this branch

These APIs target the repository build. The 0.6.9 registry archive predates this work. Run `npm ci`, `npm run build` and `npm pack --ignore-scripts`, then install that archive in the server and client. See the [consumer examples](../examples/README.md).

## Choose a tier

| Preset | Express session store | Limits | Requirements |
| --- | --- | --- | --- |
| prototype | Process memory | Per process | Local development only. Accounts and login records still use MongoDB. |
| production | MongoDB | Per process | HTTPS origin and two distinct signing secrets |
| scale | MongoDB | MongoDB counters | Production settings shared by every instance, including the same database and keys |

Set `preset` or export `DIMSEE_PRESET`. Options override environment values. Explicit production and scale enforce production checks even when NODE_ENV is unset. Prototype refuses to start with NODE_ENV=production. Without a preset, NODE_ENV selects legacy behavior. Development keys are generated at startup unless supplied. Set `SESSION_SECRET` independently or let Dimsee derive a separate signing key. Plan a new login when changing keys.

```js
const { createAuthBackend, authMiddleware, requireRole } = require('dimsee/backend')

async function start() {
  const app = createAuthBackend({
    preset: 'scale',
    mongoUri: process.env.MONGODB_URI,
    corsOrigin: 'https://app.example.org',
    jwtSecret: process.env.JWT_SECRET,
    jwtRefreshSecret: process.env.JWT_REFRESH_SECRET,
    jwtIssuer: 'example-accounts',
    jwtAudience: 'example-api',
    onEvent(event) {
      // Write low-cardinality metrics here. Never attach credentials.
      console.info(event.type, event.status)
    }
  })
  await app.locals.ready
  if (!app.audit().passed) throw new Error('Review authentication settings')
  app.get('/teams/:orgId', authMiddleware, requireRole('admin'), (req, res) => {
    res.json({ orgId: req.params.orgId })
  })
  app.listen(5000)
}

start().catch(() => { process.exitCode = 1 })
```

Provide a MongoDB URI and two independent random secrets of at least 32 bytes in your server environment. Use TLS. If TLS terminates at a reverse proxy, set `trustProxy` to the exact trusted hops or addresses for your deployment. A blanket `true` is rejected in production. Use a single exact HTTPS origin with no trailing slash. Session cookies use SameSite=Lax for OAuth redirects. Access and refresh cookies use Strict in production. Keep client and API on the same site.

The sensitive endpoints share a budget of five attempts per client IP per minute. Scale uses fixed windows and TTL indexes. Configure proxy forwarding carefully for clients behind shared networks. Startup needs permission to create indexes. The current models share the default Mongoose connection. Use one authentication database per process. Do not mix independent tenants by calling the factory with different databases.

## Inspect the effective configuration

Run `npx dimsee audit --preset production --json` with the server environment exported. `--config settings.json` accepts the supported posture fields as JSON. Do not commit secrets. `app.audit()` inspects resolved application settings. The report checks configuration only. It cannot verify external TLS, proxy behavior, delivery providers or database health.

To screen new passwords locally, supply breachedPasswordHashes as a ReadonlySet of lowercase SHA-256 hex digests of exact UTF-8 passwords from your denied-password corpus. No corpus ships with the package. For additional policy, supply an async `checkPassword(password)` callback that returns true only when allowed. It runs during enrollment and signup. Keep the raw password inside your application and out of logs. No external breach service runs automatically.

## Optional email sign-in

Set the following option on the backend. Supply your own transport and a same-origin frontend confirmation page.

```js
const magicLink = {
  verifyUrl: 'https://app.example.org/confirm',
  async send({ to, url, expiresAt }) {
    await mailQueue.enqueue({ to, url, expiresAt })
  }
}
```

1. POST JSON `{ "email": "user@example.org" }` to `/api/auth/magic-link/send`. A valid address receives the same 202 response whether registered or unknown. Only existing accounts get mail. A 202 acknowledges the request, not delivery. Monitor `magic-link.delivery-failed`. A process crash before transport handoff can lose the request.
2. The confirmation page reads `new URLSearchParams(location.hash.slice(1)).get('token')` and removes the fragment with `history.replaceState`. Avoid third-party scripts on this page. Ask for explicit confirmation before submitting.
3. POST JSON `{ token }` with credentials to `/api/auth/magic-link/verify`. A successful response sets the login cookies. Each link expires in ten minutes. Only the latest stored link can be redeemed and concurrent attempts have a single winner. No GET request consumes the link.

## Mongoose integration and boundaries

Reference `User` from a separate profile schema so application fields have their own lifecycle. Keep personal fields out of public projections.

```js
const mongoose = require('mongoose')
const { User } = require('dimsee/backend')
const Profile = mongoose.model('Profile', new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: User.modelName, required: true, unique: true },
  displayName: { type: String, maxlength: 80 }
}))

async function readProfile(id) {
  return Profile.findById(id).populate('owner', 'username')
}
```

- The browser is untrusted. Authenticate before authorizing a role and scope each database query to the checked organization.
- MongoDB stores password hashes and refresh digests. Never serialize raw database rows for clients. Restrict database credentials, logs and backups.
- A browser login has a server-side session identifier. Concurrent refresh is treated as replay. Serialize refresh attempts across tabs. Sign out to revoke the current login.
- A valid POST from a compromised client remains a risk. Use origin isolation, restrictive script policies and short credential lifetimes. Registration success can disclose whether a proposed identity is available.
- No cross-document transaction covers the external mail provider, account creation and Express-session persistence together. If session establishment fails after signup, try signing in.
