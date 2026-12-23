# Passkeys and two-step sign-in

Enable the methods you need on the backend. Supply a random, independent 32-byte encryption key through your secret manager. Keep the same key across restarts and replicas. Losing it prevents existing authenticator secrets from being decrypted.

```js
const { createAuthBackend } = require('dimsee/backend')
const app = createAuthBackend({
  preset: 'production',
  corsOrigin: 'https://app.example.org',
  passkeys: { rpID: 'app.example.org', rpName: 'Example' },
  mfa: {
    issuer: 'Example',
    encryptionKey: Buffer.from(process.env.DIMSEE_MFA_KEY, 'base64')
  }
})
```

Provide the database and signing secrets described in [deployment](DEPLOYMENT.md). RP ID is a hostname, without a port, scheme or path. Use the exact application host unless all subdomains share the same trust boundary. Use HTTPS, or HTTP localhost for development. Changing RP ID can strand existing credentials.

```jsx
import { AuthForm, AuthProvider, SecuritySettings, useAuth } from 'dimsee/frontend'

function Access() {
  const { user, loading } = useAuth()
  if (loading) return <span>Checking session…</span>
  return user ? <SecuritySettings /> : <AuthForm passkeys conditionalUI />
}

export default function App() {
  return <AuthProvider apiUrl="/api/auth"><Access /></AuthProvider>
}
```

## Passkeys

Sign in once using an existing method. In SecuritySettings name and register the device. Registration and removal require a session authenticated within ten minutes. Sign out, then use the passkey button or an available conditional credential suggestion. Device management lists the stored name, creation date and last use. Remove a lost device after signing in on a second device.

Use a WebAuthn-capable browser and an authenticator supporting discoverable credentials and user verification. Availability depends on the OS, browser and device. Conditional autofill is optional. The explicit button remains available where conditional mediation is unavailable. Test target devices before requiring passkeys. The automated browser check uses a virtual Chromium authenticator.

Register a spare authenticator before depending on one device. Keep an independent sign-in method, such as a configured email link to a verified mailbox. Dimsee blocks ordinary removal of the last passkey when there is no password or linked provider. Losing every sign-in method requires the application's independently verified recovery process. A TOTP recovery code cannot replace the first factor. Removing a key prevents new assertions with it. Sign out compromised sessions separately.

## TOTP and recovery

1. Start enrollment after recent sign-in. Add the displayed secret to an authenticator app and confirm with a fresh six-digit code. Keep clocks synchronized.
2. Save the ten single-use recovery codes offline. Only digests are kept. Replacing the codes invalidates all previous ones.
3. On later login, HTTP 202 with mfaRequired indicates a pending challenge. A session is issued after a successful second factor. The challenge expires after five minutes or five attempts. A used time step cannot be reused. An OAuth callback sends the browser to the permitted destination with the dimsee-mfa fragment.
4. If the authenticator is lost, use a recovery code after the first factor. Disable the lost factor with another unused code and enroll a replacement. New recovery sets require a current TOTP. Never share secrets, codes or enrollment URIs with support.

Keep the MFA configuration enabled while any enrolled accounts exist. A missing service will refuse a required second step. Rehearse key rotation and recovery before changing secrets.
