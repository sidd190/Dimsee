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
- Signout clears the current browser cookies and revokes its active refresh credential. Previously issued access tokens can remain valid until their configured expiry.
- The current model stores one active refresh token per user. For per-device sessions, use a separate session model with its own refresh lifecycle.
