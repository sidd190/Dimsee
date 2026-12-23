# Email and team features

Configure any subset of the following options on createAuthBackend. Each destination is an absolute URL on the configured frontend origin with no credentials, query or fragment.

```js
const options = {
  magicLink: { verifyUrl: 'https://app.example.org/login', send },
  emailVerification: { verifyUrl: 'https://app.example.org/verify', send },
  organizations: { inviteUrl: 'https://app.example.org/invite', send }
}

async function send({ to, url, expiresAt, kind = 'magic-link', organization, role }) {
  await mailQueue.enqueue({ to, url, expiresAt, kind, organization, role })
}
```

Supply your own queue and delivery templates. The exported consoleTransport prints link URLs for isolated loopback development only. Never forward that output to a log service. Use real delivery for deployments.

Render MagicLinkForm on /login, VerifyEmail on /verify and OrganizationPanel on /invite inside AuthProvider. These components read their own URL fragment, remove it and require a user action. Keep the component mounted while signing in on the same page. If a reload loses the link, reopen it from email. Use a dedicated confirmation page without analytics or third-party scripts.

- Magic links sign in existing accounts. A new link replaces the previous stored one. See [delivery details](DEPLOYMENT.md).
- Email verification sends a one-hour link at signup. The same account must confirm it while signed in. Mount requireVerifiedEmail after authentication on routes requiring a verified address. An address change invalidates the match.
- Creating an organization selects it and makes the creator its owner. Owners can invite admins or members. Admins can invite members. Invitations expire after seven days. The recipient must sign in with the matching address to accept or decline. Acceptance adds membership and selects that organization. A decline consumes the invitation.
- OrganizationPanel lists memberships and allows switching. When email verification is configured, organization access requires a verified address. Active selection belongs to the browser session. requireRole resolves organization context from route, query, header, then selection. Always scope application queries to the authorized organization ID.

```js
const { requireRole, requireVerifiedEmail } = require('dimsee/backend')
app.get('/teams/:orgId/reports', requireVerifiedEmail, requireRole('admin'), async (req, res) => {
  res.json(await Report.find({ organization: req.organization._id }))
})
```
