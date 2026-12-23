# Dimsee: Full-Stack Authentication for the MERN Stack

[![CI](https://github.com/sidd190/Dimsee/actions/workflows/ci.yml/badge.svg)](https://github.com/sidd190/Dimsee/actions/workflows/ci.yml)
[![NPM Version](https://img.shields.io/npm/v/dimsee.svg)](https://www.npmjs.com/package/dimsee)
[![NPM Downloads](https://img.shields.io/npm/dm/dimsee.svg)](https://www.npmjs.com/package/dimsee)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Pull Requests Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

**Dimsee** is a drop-in authentication package for MERN applications. It pairs a configurable Express backend with a themeable React frontend, so you can add signup, login, OAuth, sessions, and protected routes without wiring auth from scratch.

Stand up a secure backend with a single `createAuthBackend()` call, drop an `<AuthForm />` into your React app, and you have working authentication in minutes. See [CONTRIBUTING.md](CONTRIBUTING.md) to get involved, [SECURITY.md](SECURITY.md) for the security policy, and [MFA.md](MFA.md) for MFA enrollment and recovery specifications.

## Repository build

The [deployment guide](docs/DEPLOYMENT.md) covers the prototype, production and scale presets, runtime audits, email sign-in, MongoDB references and session migration. These changes are ahead of npm 0.6.9. Use the [packed examples](examples/README.md) to test this checkout.

## Presets and secure setup

Use prototype locally for in-memory Express sessions. Production uses persistent MongoDB sessions, secure cookies and configuration checks. Scale shares rate limits across instances. The preset option takes precedence over DIMSEE_PRESET. Supply explicit values such as jwtExpiry to override environment defaults. Fixed controls, including rotation and secure cookie policy, cannot be weakened through overrides.

```js
const { createAuthBackend } = require('dimsee/backend')

async function start() {
  const app = createAuthBackend({
    preset: 'production',
    mongoUri: process.env.MONGODB_URI,
    corsOrigin: process.env.CORS_ORIGIN,
    jwtSecret: process.env.JWT_SECRET,
    jwtRefreshSecret: process.env.JWT_REFRESH_SECRET,
    jwtExpiry: '10m'
  })
  await app.locals.ready
  if (!app.audit().passed) throw Error('Review authentication policy')
  app.listen(5000)
}
start().catch(() => { process.exitCode = 1 })
```

Supply the [required environment settings](docs/DEPLOYMENT.md) before startup. For local assistant integration, point an MCP client at the installed dimsee-docs binary or read dist/llms-full.txt. See [API.md](docs/API.md) for the resource and search interfaces.

## Features

### Backend
-   **Local Authentication:** Standard email/password signup and signin.
-   **OAuth 2.0:** Support for Google and GitHub.
-   **Session Management:** Secure, cookie-based sessions using JWT and `express-session`.
-   **Secure Passwords:** Password hashing with `bcryptjs`.
-   **Easy Configuration:** Simple to configure via a single config object.
-   **Route Protection:** Middleware to protect your API routes.

### Frontend
-   **React Component:** A single `AuthForm` component for all your auth needs.
-   **Multiple Modes:** Supports both 'signin' and 'signup' modes.
-   **Themeable designs:** Modern, minimal, colorful, retro, dark, sunset, terminal, neobrutalist, pastel, and monochrome.
-   **OAuth Integration:** Buttons for Google/GitHub login that activate based on backend configuration.
-   **Customizable:** Easily extend and style with your own CSS.
-   **Callbacks:** `onSuccess` and `onError` callbacks for handling auth events.

## Table of Contents
- [Getting Started](#getting-started)
- [Framework Guides](#framework-guides)
  - [Create React App / Vite](#create-react-app--vite)
  - [Next.js](#nextjs)
- [Frontend: `AuthForm` Component](#frontend-authform-component)
- [Frontend Components: `AuthStatus` vs. `AuthForm`](#frontend-components-authstatus-vs-authform)
- [Multi-Factor Authentication (MFA)](#multi-factor-authentication-mfa)
- [Backend: `createAuthBackend`](#backend-createauthbackend)
- [Backend API Reference](#backend-api-reference)
- [Customization and Contributing](#customization-and-contributing)
- [Migration Guide](MIGRATION.md)
- [Deployment and Troubleshooting](#deployment-and-troubleshooting)
- [Use Cases](#use-cases)
- [License](#license)


## Getting Started

### Installation

```bash
npm install dimsee
```

### Basic Usage

Here is a quick example of how to set up a basic authentication system with Dimsee by running a **standalone backend server**.

**Backend (`server.js`) : **
```javascript
const { createAuthBackend } = require('dimsee/backend');

const app = createAuthBackend({
  mongoUri: process.env.MONGO_URI,
  jwtSecret: process.env.JWT_SECRET,
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET,
  corsOrigin: 'http://localhost:3000', // Your frontend URL
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
```

**Frontend (`App.js`):**
```jsx
import {AuthProvider} from 'dimsee/frontend';
import {AuthForm} from 'dimsee/frontend';

function App() {
  return (
    <AuthProvider apiUrl="http://localhost:5000/api/auth">
      <div className="App">
        <AuthForm
          design="modern"
          onSuccess={(data) => console.log('Auth Success:', data)}
          onError={(error) => console.error('Auth Error:', error)}
        />
      </div>
    </AuthProvider>
  );
}
```

## Framework Guides

Learn how to integrate Dimsee with popular React frameworks.

### Create React App / Vite

For projects bootstrapped with **Create React App** or **Vite**, the setup is straightforward. You run the Dimsee backend as a separate server and connect your frontend to it.

1.  **Set up the Backend**: Use the code from the [Basic Usage](#basic-usage) section to create your `server.js`.
2.  **Environment Variables**: In your CRA/Vite project root, create a `.env` file.
    -   **Vite**: `VITE_API_URL=http://localhost:5000/api/auth`
    -   **Create React App**: `REACT_APP_API_URL=http://localhost:5000/api/auth`
3.  **Configure `AuthProvider`**: In your main `App.js` or `main.jsx`, wrap your app with `AuthProvider` and pass the API URL from your environment variables.

    ```jsx
    // Example for Vite
    <AuthProvider apiUrl={import.meta.env.VITE_API_URL}>
      <App />
    </AuthProvider>
    ```

### Next.js

Run the standalone Express backend separately. In an App Router client component, wrap the part of the app that uses authentication:

```jsx
'use client';

import { AuthProvider, AuthStatus } from 'dimsee/frontend';

export default function AuthenticatedArea({ children }) {
  return (
    <AuthProvider apiUrl={process.env.NEXT_PUBLIC_DIMSEE_API_URL}>
      <AuthStatus>{children}</AuthStatus>
    </AuthProvider>
  );
}
```

Set `NEXT_PUBLIC_DIMSEE_API_URL` to your backend's `/api/auth` URL. Keep database and signing credentials in the Express server environment.

## Frontend: `AuthForm` Component

The `AuthForm` component is the core of the Dimsee frontend. It is a highly configurable React component that handles user interaction for both signing in and signing up.

### Props

| Prop          | Type       | Default                      | Description                                                                                              |
|---------------|------------|------------------------------|----------------------------------------------------------------------------------------------------------|
| `mode`        | `string`   | `'signin'`                   | Determines if the form is in `'signin'` or `'signup'` mode.                                              |
| `design`      | `string`   | `'modern'` | modern, minimal, colorful, outline, rounded, monochrome, dark, sunset, retro, terminal, neobrutalist, pastel, glass, aurora or a custom CSS class. See [both modes](docs/themes/README.md). |
| `onSuccess`   | `function` | `undefined`                  | Callback function executed on successful authentication. Receives response data.                           |
| `onError`     | `function` | `undefined`                  | Callback function executed on authentication failure. Receives the error object.                         |
| `className`   | `string`   | `''`                         | Additional CSS classes to apply to the component's root element for custom styling.                      |
| `redirectUrl` | `string`   | `null`                       | Destination after successful OAuth login. Accepts relative paths or HTTP(S) URLs on the backend's configured `corsOrigin`; defaults to `corsOrigin`. External origins are rejected. |
| `onModeChange`| `function` | `undefined`                  | A function to make the form a controlled component, managing the `mode` from a parent component.         |

---

## Frontend Components: `AuthStatus` vs. `AuthForm`

Dimsee provides two key frontend components: `AuthStatus` and `AuthForm`. Understanding their differences is key to using the package effectively.

-   **`AuthForm`** is a low-level component focused on one thing: displaying a sign-in or sign-up form.
-   **`AuthStatus`** is a high-level component that acts as a "controller." It checks if a user is logged in and, based on that status, decides what to render: the `AuthForm`, a logout button, or your application's content.

### Use Case Comparison

| Scenario                                | Recommended Component | Why?                                                                                                              |
|-----------------------------------------|-----------------------|-------------------------------------------------------------------------------------------------------------------|
| A dedicated `/login` page               | `AuthForm`            | You just need to show the form, as the user is guaranteed to be unauthenticated on this page.                     |
| A popup modal for login/signup          | `AuthForm`            | You control when the modal appears, so you just need the form itself inside the modal.                            |
| A simple drop-in for an entire app      | `AuthStatus`          | It will handle everything automatically: show the login form if logged out, and your app content if logged in.      |
| A header that shows "Login" or "Logout" | `AuthStatus`          | It can automatically switch between showing a login prompt (`AuthForm`) and a `LogoutButton` based on auth state. |

### Using `AuthStatus`

`AuthStatus` is the easiest way to get started. It wraps your authenticated application content and handles the entire authentication flow.

#### Basic Example: Protecting App Content

If a user is not logged in, `AuthStatus` will render the `AuthForm`. Once they log in, it will render the content passed to it as `children`.

```jsx
import { AuthStatus } from 'dimsee/frontend';

function App() {
  return (
    <AuthProvider apiUrl="http://localhost:5000/api/auth">
      <AuthStatus>
        {/* This content will only be shown to authenticated users */}
        <div>
          <h1>Welcome to the App!</h1>
          <p>This is a protected area.</p>
        </div>
      </AuthStatus>
    </AuthProvider>
  );
}
```

#### Advanced Example: Showing User Info and Set Password Button

`AuthStatus` also automatically includes the `LogoutButton` and can conditionally show the `SetPasswordButton` for users who signed up with an OAuth provider.

```jsx
import { AuthStatus } from 'dimsee/frontend';

function App() {
  return (
    <AuthProvider apiUrl="http://localhost:5000/api/auth">
      <AuthStatus
        showUserInfo={true}          // Shows username next to logout button
        showSetPassword={true}       // Shows a "Set Password" button if needed
        logoutDesign="minimal"
      >
        {/* Your protected app content here */}
      </AuthStatus>
    </AuthProvider>
  );
}
```

### `AuthStatus` Props

| Prop                       | Type      | Default     | Description                                                                              |
|----------------------------|-----------|-------------|------------------------------------------------------------------------------------------|
| `showForm`                 | `boolean` | `true`      | If `true`, renders `AuthForm` when the user is not authenticated.                          |
| `formMode`                 | `string`  | `'signin'`  | The default mode for the nested `AuthForm`.                                              |
| `formDesign`               | `string`  | `'modern'`  | The design theme for the nested `AuthForm`.                                              |
| `logoutDesign`             | `string`  | `'modern'`  | The design theme for the `LogoutButton`.                                                 |
| `showUserInfo`             | `boolean` | `true`      | If `true`, displays the user's name next to the logout button.                             |
| `showSetPassword`          | `boolean` | `false`     | If `true`, displays a `SetPasswordButton` for authenticated users without a password.      |
| `children`                 | `node`    | `undefined` | The content to display when the user is authenticated.                                   |
| `unauthenticatedComponent` | `node`    | `undefined` | A custom component to show instead of `AuthForm` when the user is not authenticated.     |

For more granular control over logout and set password button positioning and styling, refer to their individual component files.

`SetPasswordButton` accepts `showPrompt` (default `true`): the button opens a password modal. Set `showPrompt={false}` to display the password form inline immediately. It renders only for authenticated users who do not already have a password.

Signup requests must include `username`, `email`, `password`, and `confirmPassword`. Usernames must contain 3–20 letters, digits, or underscores. Passwords must contain at least 12 characters and use at most 72 UTF-8 bytes. Confirmation must match. Signin continues to accept existing credentials.

---

## Multi-Factor Authentication (MFA)

Use [SecuritySettings and the setup guide](docs/STRONG_AUTH.md) for passkeys, authenticator enrollment and recovery. See [email and organization tools](docs/ACCOUNT_TOOLS.md), [API reference](docs/API.md) and [TypeScript inference](docs/TYPES.md).

## Backend: `createAuthBackend`

The `createAuthBackend` function sets up and returns a fully configured Express application with all the necessary middleware and routes for authentication.

### Configuration Options

| Option        | Type     | Default                           | Description                                                                 |
|---------------|----------|-----------------------------------|-----------------------------------------------------------------------------|
| `mongoUri`    | `string` | `'mongodb://localhost:27017/mern-auth'` | The connection string for your MongoDB database.                          |
| `jwtSecret` | `string` | `JWT_SECRET` | Access-token signing secret. Production requires a random string of at least 32 bytes. |
| `jwtRefreshSecret` | `string` | `JWT_REFRESH_SECRET` | Distinct refresh-token signing secret, also at least 32 bytes in production. |
| `sessionSecret` | `string` | `SESSION_SECRET` or a derived session key | Express session signing secret. |
| `trustProxy` | Express trust proxy setting | Unset | Match your actual reverse proxy topology to enable secure session cookies and client IP rate limiting. |
| `corsOrigin`  | `string` | `'http://localhost:5173'`         | The origin to allow for CORS requests (your frontend URL).                  |
| `cookieMaxAge`| `number` | `604800000` (7 days)              | The max age for the authentication cookie in milliseconds.                  |
| `enableOAuth` | `boolean`| `false`                           | A flag to enable or disable OAuth functionality.                            |
| `oauth`       | `object` | `{}`                              | An object containing credentials for OAuth providers (Google, GitHub).      |

### Protecting Routes

The package also exports an `authMiddleware` that you can use to protect your own API routes.

```javascript
const { createAuthBackend, authMiddleware } = require('dimsee/backend');
const app = createAuthBackend(...);

app.get('/api/my-protected-route', authMiddleware, (req, res) => {
  // This will only be accessible to authenticated users
  res.json({ message: 'You have accessed a protected route!' });
});
```

### Configuration audit

Call `audit` from `dimsee/backend` with an app or its config. It checks JWT secret separation and CORS policy. Use `{ format: 'human' }` for terminal output or `{ format: 'json' }` for a serialized report.

## Backend API Reference

The backend exposes the following API endpoints under the `/api/auth` prefix.

| Method | Endpoint               | Description                                           |
|--------|------------------------|-------------------------------------------------------|
| `POST` | `/signup`              | Register a new user.                                  |
| `POST` | `/signin`              | Log in an existing user.                              |
| `POST` | `/signout`             | Log out the current user.                             |
| `POST` | `/refresh-token`       | Rotate tokens and obtain a fresh access token.        |
| `GET`  | `/me`                  | Get the profile of the currently authenticated user.  |
| `GET`  | `/oauth-status`        | Check which OAuth providers are enabled.              |
| `GET`  | `/google`              | Initiate Google OAuth login.                          |
| `GET`  | `/google/callback`     | Callback URL for Google OAuth.                        |
| `GET`  | `/github`              | Initiate GitHub OAuth login.                          |
| `GET`  | `/github/callback`     | Callback URL for GitHub OAuth.                        |
| `POST` | `/set-password`        | Allow an OAuth user to set a password.                |

### Token Refreshing (`/refresh-token`)

Dimsee provides automatic refresh token rotation with reuse detection:
- **Request:** Expects the `refreshToken` in an `httpOnly` cookie or JSON body `{ "refreshToken": "<token>" }`. Does not require active authentication headers.
- **Behavior:** Verifies the refresh token, performs single-use rotation, updates the stored refresh token in MongoDB, and invalidates sessions if token reuse is detected.
- **Response:**
  ```json
  {
    "success": true,
    "message": "Tokens refreshed successfully",
    "accessToken": "<new-jwt-access-token>"
  }
  ```
- **Cookies:** Sets updated `authToken` (access token, 15m default) and `refreshToken` (refresh token, 7d default) `httpOnly` cookies.

## Customization and Contributing

We welcome contributions and custom implementations!

### Customizing Styles

You can override the component's default styles by targeting the CSS classes outlined in the `CUSTOMIZATION.md` file. For best results, make your CSS selectors more specific than the library's.

**Example: Overriding input focus color**
```css
/* Make selector more specific to win */
body .auth-container.modern .form-input:focus {
  border-color: #ff8a00;
  box-shadow: 0 0 0 3px rgba(255, 138, 0, 0.3);
}
```

### Contributing a New Theme

Have you built a great-looking theme? We'd love to include it!

1.  **Fork the repository** and create a new branch.
2.  **Add your CSS** to `frontend/src/components/AuthForm.css`. Wrap all your styles in a unique theme class (e.g., `.auth-container.my-theme`).
3.  **Test your theme** thoroughly in both `signin` and `signup` modes, including error states and different screen sizes.
4.  **Submit a pull request** with a screenshot of your theme in action.

### Reporting Issues

If you encounter a bug or have a feature request, please [open an issue](https://github.com/sidd190/dimsee/issues) on our GitHub repository. Provide as much detail as possible, including:
-   A clear description of the issue.
-   Steps to reproduce it.
-   Any relevant error messages or console logs.
-   Your environment details (Node.js version, browser, etc.).

## Deployment and Troubleshooting

Moving your application to a production environment requires careful configuration to ensure security and functionality.

### Deployment Checklist

1.  **Set `NODE_ENV`**: Your hosting environment **must** have `NODE_ENV=production`. This is critical for security and performance.
2.  **Configure Environment Variables**:
    -   `MONGO_URI`: Your production database connection string.
    -   `JWT_SECRET` and `JWT_REFRESH_SECRET`: Two independent random strings of at least 32 bytes.
    -   `CORS_ORIGIN`: Your exact frontend production URL (e.g., `https://www.your-app.com`).
    -   (Optional) OAuth credentials (`GOOGLE_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, etc.)
3.  **Update Backend Configuration**: Pass your environment variables to the `createAuthBackend` function.
    ```javascript
    const app = createAuthBackend({
      mongoUri: process.env.MONGO_URI,
      jwtSecret: process.env.JWT_SECRET,
      jwtRefreshSecret: process.env.JWT_REFRESH_SECRET,
      corsOrigin: process.env.CORS_ORIGIN,
      enableOAuth: true, // if using OAuth
      oauth: {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          callbackURL: '/api/auth/google/callback'
        }
      }
    });
    ```
4.  **Update Frontend Configuration**: Set the `apiUrl` in your `AuthProvider` to point to your live backend.
    ```jsx
    <AuthProvider apiUrl="https://api.your-app.com/api/auth">
      {/* ... */}
    </AuthProvider>
    ```
5.  **Configure OAuth Redirect URIs**: In your Google/GitHub developer console, add your production callback URL (e.g., `https://api.your-app.com/api/auth/google/callback`) to the list of authorized redirect URIs.

### Common Issues

-   **"CORS Error"**: This means the `corsOrigin` in your backend config does not exactly match the URL of your frontend. Check for typos, and ensure it includes `https://`.
-   **"Invalid Token" / "No Token Provided"**: This can happen if the frontend and backend are on different root domains (e.g., `app.com` and `api.herokuapp.com`), as browsers may block third-party cookies. To fix this, ensure both your frontend and backend are on subdomains of the same parent domain (e.g., `www.app.com` and `api.app.com`).
-   **OAuth Login Fails with "Redirect URI Mismatch"**: The callback URL registered in your OAuth provider's settings does not exactly match the one your backend is configured with.
-   **User is Logged Out on Refresh**: This could mean cookies are not being set correctly. Ensure `withCredentials: true` is set in your frontend requests (Axios does this by default in this package) and that your CORS/domain configuration is correct.

## Use Cases

Dimsee is ideal for:
-   **Prototyping MERN applications:** Quickly add authentication to your projects.
-   **SaaS products:** A solid foundation for user management.
-   **Internal tools:** Secure your internal applications with minimal effort.
-   **Learning:** A great way to see how full-stack authentication is implemented.

## License

This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for details.

## Further reading
The library supports Node.js 22 and newer. For a local database smoke test after building, set `DIMSEE_TEST_MONGO_URI` to a disposable MongoDB instance on `127.0.0.1` and run `npm run test:mongodb`.

- [Architecture and request flows](docs/ARCHITECTURE.md)
- [Migration guide](MIGRATION.md)

## Check production settings before starting the server

After installing a package built from this branch, run `npx dimsee audit` in the same environment as your server. Use `npx dimsee audit --json` for CI. From this checkout, run `npm run build` and then `node scripts/dimsee.cjs audit`.

The CLI reads exported `JWT_SECRET`, `JWT_REFRESH_SECRET`, optional `SESSION_SECRET`, and `CORS_ORIGIN` (falling back to `FRONTEND_URL`). It always evaluates production rules. It reads no application code and opens no database connection. Exit status 0 means the settings passed, 1 means a policy failure, and 2 means invalid arguments. For credentials supplied through code, call `audit(config, { env: 'production' })` instead.
