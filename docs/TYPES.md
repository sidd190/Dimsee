# TypeScript consumers

Use dimsee/backend in the server and dimsee/frontend for components. The root selects the backend in Node and the frontend under the browser condition. Use explicit subpaths for shared tooling. The package provides declarations for both entry points.

```ts
import { createAuthBackend, type InferSession } from 'dimsee/backend'

export const auth = createAuthBackend({
  preset: 'production',
  sessionFields: user => ({ label: user.username.toUpperCase() })
})
export type Session = InferSession<typeof auth>
```

In the React project use a type-only import to avoid bundling server configuration.

```tsx
import type { auth } from './server'
import { useAuth } from 'dimsee/frontend'

export function Label() {
  const { user } = useAuth<typeof auth>()
  return <span>{user?.custom.label}</span>
}
```

sessionFields is synchronous. Return an object of JSON values. The callback receives a copy of the serialized user. Its result appears under custom in successful user responses. Keep secrets out of this projection and authorize requests on the server. See tests/consumer for the packed ESM, CommonJS and React checks.
