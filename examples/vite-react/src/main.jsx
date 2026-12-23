import React from 'react';
import { createRoot } from 'react-dom/client';
import { AuthForm, AuthProvider, LogoutButton, SetPasswordButton, useAuth } from 'dimsee/frontend';

function Account() {
  const { user, loading } = useAuth();
  if (loading) return <p role="status">Checking session…</p>;
  if (!user) return <AuthForm design="glass" />;
  return (
    <section>
      <p>Signed in as {user.email}</p>
      <SetPasswordButton design="outline" />
      <LogoutButton showUserInfo={false} />
    </section>
  );
}

createRoot(document.getElementById('root')).render(
  <AuthProvider apiUrl={import.meta.env.VITE_AUTH_API_URL || 'http://127.0.0.1:5000/api/auth'}>
    <div style={{ margin: '3rem auto', maxWidth: 460 }}>
      <h1>Vite account</h1>
      <Account />
    </div>
  </AuthProvider>
);
