'use client';

import { AuthProvider, AuthStatus, useAuth } from 'dimsee/frontend';

function Account() {
  const { user } = useAuth();
  return <p>Signed in as {user.email}</p>;
}

export default function Page() {
  return (
    <main style={{ margin: '3rem auto', maxWidth: 460 }}>
      <h1>Next.js account</h1>
      <AuthProvider apiUrl={process.env.NEXT_PUBLIC_AUTH_API_URL || 'http://127.0.0.1:5000/api/auth'}>
        <AuthStatus formDesign="aurora" showUserInfo={false}>
          <Account />
        </AuthStatus>
      </AuthProvider>
    </main>
  );
}
