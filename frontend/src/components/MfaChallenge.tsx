import React, { useState } from 'react';
import useAuth from '../hooks/useAuth';
import type { AuthFormProps, AuthState } from '../../../types/frontend';
import { securityRequest } from './securityRequest';
import './AuthForm.css';

type Props = Pick<AuthFormProps, 'design' | 'onSuccess' | 'onError'> & { onCancel?: () => void };

export default function MfaChallenge({ design = 'modern', onSuccess, onError, onCancel }: Props) {
  const { apiUrl, checkAuth } = useAuth() as AuthState;
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function verify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const code = new FormData(event.currentTarget).get('code');
    setError('');
    setPending(true);
    try {
      await securityRequest(apiUrl, '/mfa/verify', { code });
      if (!await checkAuth()) throw new Error('Session unavailable. Sign in again.');
      onSuccess?.({ success: true });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Check the code and try again.';
      setError(message);
      onError?.({ success: false, message });
    } finally {
      setPending(false);
    }
  }

  return <div className={'auth-container ' + design}>
    <form className="auth-form" onSubmit={verify} aria-busy={pending}>
      <h2 className="form-title">Verify your sign-in</h2>
      <div className="form-body">
        <label>Authenticator or recovery code
          <input required className="form-input" name="code" autoComplete="one-time-code"
            autoCapitalize="none" maxLength={32} spellCheck={false} />
        </label>
        {error && <p role="alert" className="error-message">{error}</p>}
        <button className="submit-button" disabled={pending}>{pending ? 'Verifying…' : 'Verify code'}</button>
        {onCancel && <button type="button" disabled={pending} onClick={onCancel}>Back to sign in</button>}
      </div>
    </form>
  </div>;
}
