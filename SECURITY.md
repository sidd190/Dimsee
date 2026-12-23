# Security Policy

Dimsee handles authentication - credentials, sessions, and tokens - so security
is a first-class concern, not an afterthought. This document covers how to
report issues and what Dimsee does and does not protect against.

## Supported versions

| Version | Supported          |
| ------- | ------------------ |
| 0.6.x   | active           |
| < 0.6   | please upgrade   |

Security fixes land on the latest minor; please upgrade before reporting against
an old release.

## Reporting a vulnerability

**Please do not open a public issue for security vulnerabilities.**

Instead, use GitHub's private advisory flow:
**[Report a vulnerability](https://github.com/sidd190/dimsee/security/advisories/new)**
- or email the maintainer directly.

When reporting, include:

- A description of the issue and its impact
- Steps to reproduce (a minimal repro is ideal)
- Affected version(s) and environment
- Any suggested remediation

**Response targets:** acknowledgement within 72 hours, an initial assessment
within 7 days, and a coordinated fix + disclosure timeline agreed with you. We'll
credit reporters in the release notes unless you prefer to stay anonymous.

## Security model - what Dimsee protects

Dimsee aims to give a MERN app a secure-by-default auth baseline:

- **Password storage:** hashed with bcrypt - plaintext passwords are never stored.
- **Sessions:** cookie-based, `httpOnly`, server-side session store (`connect-mongo`),
  `secure` + `sameSite` enforced in production.
- **Tokens:** short-lived access JWTs with refresh-token rotation and replay
  rejection. Access JWTs stay valid until expiry.
- **Brute force:** rate limiting on the auth endpoints.
- **Transport:** designed to run behind HTTPS in production.

## Known limitations & your responsibilities

Dimsee is a building block, not a turnkey security guarantee. You are responsible
for:

- **Secrets:** set strong, unique `JWT_SECRET` and `JWT_REFRESH_SECRET` (distinct
  values). Never ship the defaults to production.
- **HTTPS:** terminate TLS in front of the backend; cookies are secure in the production and scale presets and under NODE_ENV=production.
- **CORS:** set `corsOrigin` to your exact frontend origin.
- **Environment:** keep `.env` out of version control and rotate leaked secrets.
- **Dependencies:** run `npm audit` and keep Dimsee and its deps current.

See the [threat model](docs/ARCHITECTURE.md) and [factor recovery procedures](docs/STRONG_AUTH.md). Authentication POSTs check a supplied Origin against corsOrigin. Token cookies use Strict in production and Express uses Lax for top-level OAuth callbacks. The origin check supports non-browser clients without Origin. Keep application writes protected separately. Use a trusted reverse proxy and restrict cross-site scripts.

New passwords use bcryptjs with bcryptCost 12 by default (integer 10–15). Each step doubles the work. Benchmark expected concurrency before raising it. The implementation preserves legacy bcrypt hashes and limits new passwords to 72 UTF-8 bytes. Argon2id offers memory-hard password storage but requires a separate resource budget and a dual-verifier migration for existing hashes. It is not an enabled algorithm here. Use checkPassword with a local breach corpus to reject compromised passwords without transmitting them.

Run npm audit --audit-level=high after npm ci. CI repeats this on both supported Node lines. Review transitive findings before updating a lockfile.

## Disclosure

We follow coordinated disclosure: once a fix is released, we publish a security
advisory describing the issue, affected versions, and remediation.
