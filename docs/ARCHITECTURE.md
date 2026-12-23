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

## Local authentication

```mermaid
sequenceDiagram
  participant C as Browser
  participant A as Dimsee
  participant M as MongoDB
  C->>A: Signup or sign-in
  alt Signup
    A->>M: Insert account with first login family
  else Sign-in
    A->>M: Look up account and compare password
    opt Second factor required
      A-->>C: 202 pending challenge
      C->>A: Current TOTP or unused recovery code
      A->>M: Consume proof conditionally
    end
    A->>M: Add a login family
  end
  A-->>C: Session and token cookies
```

## OAuth

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as Dimsee
  participant P as Provider
  B->>A: Choose provider
  A->>A: Bind state and PKCE verifier to session
  A-->>B: Redirect with challenge
  B->>P: Consent
  P-->>B: Redirect to callback
  B->>A: Code and state
  A->>P: Exchange code after state check
  P-->>A: Access token
  A->>P: Request profile and verified address
  A->>A: Resolve provider identity and check MFA
  A-->>B: Permitted frontend destination
```

## Refresh and logout

```mermaid
sequenceDiagram
  participant C as Client
  participant A as API
  participant M as MongoDB
  C->>A: Refresh cookie
  A->>M: Match live family and replace digest
  alt Current credential
    A-->>C: Rotated token cookies
  else Superseded signed credential
    A->>M: Revoke this family
    A-->>C: 401
  end
  C->>A: Sign out
  A->>M: End session and revoke login family
  A-->>C: Expire cookies
```

## Threat model

| Boundary | Dimsee control | Operator responsibility |
| --- | --- | --- |
| Spoofing identity | Password checks, provider state and PKCE, optional passkeys and TOTP | Register permitted callbacks and secure mailbox recovery |
| Tampering | Signed credentials, fixed algorithm, origin and role checks | Authorize each business resource and protect database writes |
| Repudiation | Request status and selected lifecycle events | Provide durable, privacy-aware audit trails |
| Information disclosure | HTTP-only cookies, redacted user JSON, expiring token digests | TLS, client script integrity, encrypted backups and log filtering |
| Denial of service | Request size limits, attempt budgets, challenge expiry | Edge limits, trusted proxies, capacity testing and monitoring |
| Elevation of privilege | Server-side organization membership and invitation roles | Scope every application query to the authorized organization |

Signup and refresh run in Mongoose transactions on replica sets and sharded clusters. On standalone MongoDB each required state transition uses one atomic document write. Mail and Express session storage are outside those transactions. Never retry an uncertain commit as a separate standalone write.
