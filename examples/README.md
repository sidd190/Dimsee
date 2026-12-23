# Test a Dimsee package in a real app

These consumers load the package built from this checkout. The Vite example composes the individual controls. The Next.js App Router example uses a client boundary around AuthStatus, which already renders its own logout button. Neither example exposes server configuration to client code.

## Build and install

Use Node 22.12+ and a local MongoDB service. From the repository root, select one example and run the following in a POSIX shell.

```sh
npm ci
npm run build
archive="$(npm pack --ignore-scripts --quiet)"
sample=vite-react  # or nextjs
cd "examples/$sample"
npm install --no-save "../../$archive"
npm run build
npm run dev
```

The tarball install supplies Dimsee alongside the example's declared framework and peer dependencies. Repeat the install after packing a revised library. To run the built client instead, use `npm run preview` with Vite or `npm start` with Next.js.

## Start the local API

In another terminal at the repository root, select the exact origin matching your client. Use a disposable database and test credentials. Keep the prototype server private to your development environment.

```sh
export CORS_ORIGIN=http://127.0.0.1:5173  # Vite
# export CORS_ORIGIN=http://127.0.0.1:3000  # Next.js
export MONGODB_URI=mongodb://127.0.0.1:27017/dimsee_examples
NODE_ENV=development DIMSEE_PRESET=prototype PORT=5000 node dist/backend/app.js
```

Open the exact client URL in CORS_ORIGIN. Mixing localhost with 127.0.0.1 can prevent cookies from following the request. The clients default to http://127.0.0.1:5000/api/auth. For a different local API set `VITE_AUTH_API_URL` or `NEXT_PUBLIC_AUTH_API_URL` before starting or building the client.

Create an account, reload the tab, then sign out. Reload should read the account from `GET /api/auth/me`. The client leaves browser storage untouched. The session display is a convenience for rendering. Protect private data on your server with authenticated routes.

## Design props

AuthStatus accepts a shared `design` of modern, minimal, colorful, outline or rounded. Set `formDesign`, `logoutDesign` or `setPasswordDesign` to override one control. Glass and aurora are form-only themes. Use `formDesign="aurora"` on AuthStatus or `design="glass"` on AuthForm.

The Next.js project exposes the App Router at / and the Pages Router at /account. Both use the same API URL.
