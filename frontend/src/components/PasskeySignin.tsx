import React, { useEffect, useRef, useState } from 'react';
import { browserSupportsWebAuthnAutofill, startAuthentication, WebAuthnAbortService } from '@simplewebauthn/browser';
import type { PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import type { AuthFormProps, AuthState } from '../../../types/frontend';
import useAuth from '../hooks/useAuth';
import { securityRequest } from './securityRequest';

type Props = Pick<AuthFormProps, 'onSuccess' | 'onError' | 'conditionalUI'> & {
  disabled: boolean;
  requireMfa: () => void;
};

export default function PasskeySignin({ onSuccess, onError, conditionalUI, disabled, requireMfa }: Props) {
  const { apiUrl, checkAuth } = useAuth() as AuthState;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const attempt = useRef(0);

  async function login(automatic: boolean) {
    const id = ++attempt.current;
    if (!automatic) {
      setMessage('');
      setBusy(true);
    }
    try {
      if (automatic && !await browserSupportsWebAuthnAutofill()) return;
      if (id !== attempt.current) return;
      const optionsJSON = await securityRequest<PublicKeyCredentialRequestOptionsJSON>(apiUrl, '/passkeys/login/options', {});
      if (id !== attempt.current) return;
      const response = await startAuthentication({ optionsJSON, useBrowserAutofill: automatic });
      if (id !== attempt.current) return;
      const outcome = await securityRequest<{ mfaRequired?: boolean }>(apiUrl, '/passkeys/login', { response });
      if (outcome.mfaRequired) return requireMfa();
      if (!await checkAuth()) throw new Error('Session unavailable');
      onSuccess?.({ success: true });
    } catch {
      if (automatic || id !== attempt.current) return;
      const reason = 'Passkey sign-in did not finish. Try again or use another method.';
      setMessage(reason);
      onError?.({ success: false, message: reason });
    } finally {
      if (id === attempt.current) setBusy(false);
    }
  }

  useEffect(() => {
    if (conditionalUI && !disabled) void login(true);
    return () => {
      attempt.current++;
      WebAuthnAbortService.cancelCeremony();
    };
  }, [apiUrl, conditionalUI, disabled]);

  return <>
    <button type="button" disabled={disabled || busy} className="oauth-button" onClick={() => login(false)}>
      {busy ? 'Waiting for your device…' : 'Sign in with a passkey'}
    </button>
    {message && <p role="alert" className="error-message">{message}</p>}
  </>;
}
