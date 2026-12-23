# Dimsee API reference

Use createAuthBackend(options), await app.locals.ready before listening, and send credentials with browser requests. All routes below use the /api/auth prefix unless stated otherwise. Send JSON with Content-Type application/json. Unconfigured optional routers are absent. Path parameters are strings. Inputs are required unless marked optional.

A successful login returns 200 with success and user, including id field _id, username, email, hasPassword, authMethod and optional custom fields. It sets HTTP-only authToken and refreshToken cookies plus a signed Express session cookie. The default JWT lifetimes are 15 minutes and seven days. The browser cookie lifetime is configured separately. Successful OAuth uses a redirect. MFA can interrupt any login with 202 and {success:false,mfaRequired:true} or an OAuth redirect to the frontend challenge. Complete that step before using authenticated routes.

Errors normally include {success:false,message:string}. Validation may add errors containing field and message. Expect 400 for invalid input, 401 for invalid login or missing session, 403 for an origin, verification, recent-login or role check, 409 for conflicts, 413 for excessive body size, 429 for throttling and 5xx for service failures. Do not log request bodies, cookies, callbacks or full responses.

## Accounts and sessions

| Method and path | Input and permission | Success |
| --- | --- | --- |
| POST /signup | username (3–20 letters, digits or underscore), email, password, confirmPassword | Login and optional verification delivery |
| POST /signin | email, password | Login or MFA challenge |
| GET /me | Express session | 200 with user |
| POST /set-password | password, signed-in account without a password | 200, invalidates existing credentials and clears token cookies |
| POST /refresh-token | refreshToken cookie or body field | 200 with accessToken and rotated cookies. A replay invalidates the login family |
| POST /signout | Browser cookies | 200, ends session, revokes current login and clears token cookies |
| GET /api/protected (absolute) | authToken cookie or Authorization Bearer access token | 200 with validated token payload |
| GET /oauth-status | None | enabled and providers.google, providers.github booleans |
| GET /google or /github | Optional redirectUrl on the frontend origin | 302 to provider with state and PKCE |
| GET /google/callback or /github/callback | Provider code, state and initiating session | 302 to permitted destination after login, or MFA fragment. Invalid flow returns 401 |

Configure enableOAuth and oauth.google or oauth.github with clientId, clientSecret and callbackURL. Register the exact server callback at each provider. Production requires absolute HTTPS URLs. The flow uses oauth4webapi for state validation, PKCE and code exchange. Passport handles local passwords and Express sessions only. An existing linked provider ID takes precedence. Creating a new account requires a verified address. An unlinked email match does not authorize account linking.

## Email and organizations

| Method and path | Input and permission | Success |
| --- | --- | --- |
| POST /magic-link/send | email | 202 generic response |
| POST /magic-link/verify | token from token fragment | Login or MFA challenge |
| POST /email-verification/send | Session | 202 queued |
| POST /email-verification/confirm | Session and token from verify fragment | 200 verified |
| GET /organizations | Session | 200 with organizations and activeOrgId or null |
| POST /organizations | Session, name and slug | 201 with activeOrgId |
| POST /organizations/:orgId/switch | Member | 200 with activeOrgId |
| POST /organizations/:orgId/invitations | Admin or owner, email and optional role (member or admin) | 202 invitation sent |
| POST /organizations/invitations/accept | Matching session and token from invite fragment | 200 with activeOrgId |
| POST /organizations/invitations/decline | Matching session and token | 200 declined |

## Security settings

Management operations require a login in the past ten minutes. The security summary requires an authenticated session. See [the factor guide](STRONG_AUTH.md).

| Method and path | Input | Success |
| --- | --- | --- |
| GET /security | Session | 200 with mfa, enabled, remaining, passkeys and devices |
| POST /mfa/enroll | Recent login | 200 with uri and secret, shown during setup |
| POST /mfa/confirm | Recent login and fresh code | 200 with codes, shown once |
| POST /mfa/verify | Pending challenge and code (TOTP or recovery) | Login |
| POST /mfa/recovery | Recent login and current TOTP code | 200 with replacement codes |
| POST /mfa/disable | Recent login and code | 200, removes factor and revokes other login families |
| POST /passkeys/register/options | Recent login | 200 with WebAuthn creation options |
| POST /passkeys/register | Recent login, response (RegistrationResponseJSON), optional name | 200 registered |
| POST /passkeys/login/options | None | 200 with WebAuthn request options |
| POST /passkeys/login | response (AuthenticationResponseJSON) | Login or MFA challenge |
| POST /passkeys/remove | Recent login and device id | 200 removed |

## Audit and local integrations

Run app.audit() on effective settings, or audit(config, {env:'production'}) without a database. Raw reports include passed, counts by severity, timestamp and findings with id, rule, title, severity, message and remediation. An error fails the audit. Warnings call out development choices or compatibility behavior. Informational messages do not fail the audit. The CLI supports human and JSON output as described in [deployment](DEPLOYMENT.md). Checks cover secret separation, exact origins, cookie policy, persistent sessions, rate limiting, session and token lifetimes, refresh rotation, issuer and audience, and shared controls on the scale tier.

To query the installed documentation, configure your MCP client to launch the installed dimsee-docs binary over stdio with no arguments. List resources, read a returned URI, or call search_docs with {query:string}. The server uses a fixed package file list. It needs neither database access nor application credentials.
