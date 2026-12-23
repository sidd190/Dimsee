# Dimsee architecture

```mermaid
flowchart LR
  UI[React AuthProvider and components]
  API[Express auth router]
  S[Passport session]
  DB[(MongoDB)]
  P[OAuth provider]
  UI -->|Credentialed HTTP requests| API
  API --> S
  S --> DB
  API --> DB
  S -->|OAuth redirects and callback| P
```

- Signup validates the input, then writes the account, bcrypt password hash, and refresh-token digest in a single MongoDB insert. A unique index handles concurrent signup collisions.
- Signin uses the Passport local strategy and establishes an Express session. The route issues an access JWT and a distinct refresh JWT as HTTP-only cookies.
- OAuth starts with a session-bound state value and an optional destination restricted to the configured frontend origin. Each app owns its provider registrations. Existing accounts are identified by their linked provider ID. New OAuth accounts require a verified email that is unused in Dimsee.
- Refresh validates the JWT and atomically matches the active digest before replacing it. Older records containing an active raw token migrate on their next refresh. A retry with a stale credential receives 401. Clients should serialize refresh requests per session.
- Each user holds at most 16 login records. A new login displaces the oldest when full. Each record has a session ID, a refresh digest and an expiry. Rotation checks and writes the same record atomically. A valid superseded token revokes that login, including credentials returned to a racing winner.
- Signout revokes the active login. Passport and bearer checks consult MongoDB for current credentials. Legacy credentials without session IDs have different expiry behavior. See [migration notes](../MIGRATION.md).
- The scale tier shares fixed-window counters across instances. See [deployment settings](DEPLOYMENT.md).
