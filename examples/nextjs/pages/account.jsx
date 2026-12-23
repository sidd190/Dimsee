import { AuthProvider, AuthStatus } from 'dimsee/frontend';

export default function AccountPage() {
  return (
    <AuthProvider apiUrl={process.env.NEXT_PUBLIC_AUTH_API_URL || 'http://127.0.0.1:5000/api/auth'}>
      <AuthStatus formDesign="glass">
        <h1>Account settings</h1>
        <p>You are signed in. Use the sign-out control to end this session.</p>
      </AuthStatus>
    </AuthProvider>
  );
}
