import React, { useEffect, useState } from 'react';
import { startRegistration } from '@simplewebauthn/browser';
import type { PublicKeyCredentialCreationOptionsJSON } from '@simplewebauthn/browser';
import type { AuthState } from '../../../types/frontend';
import useAuth from '../hooks/useAuth';
import { securityRequest } from './securityRequest';
import './AuthForm.css';

type Summary = {
  mfa: boolean;
  enabled: boolean;
  remaining: number;
  passkeys: boolean;
  devices: { _id: string; name: string; createdAt: string; lastUsedAt?: string }[];
};

export default function SecuritySettings({ design = 'modern' }: { design?: string }) {
  const { user, apiUrl } = useAuth() as AuthState;
  if (!user) return null;
  return <Settings key={apiUrl + user._id} apiUrl={apiUrl} design={design} />;
}

function Settings({ apiUrl, design }: { apiUrl: string; design: string }) {
  const [state, setState] = useState<Summary>();
  const [secret, setSecret] = useState('');
  const [codes, setCodes] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [remove, setRemove] = useState('');

  useEffect(() => {
    let active = true;
    securityRequest<Summary>(apiUrl, '/security')
      .then(data => { if (active) setState(data); })
      .catch(() => { if (active) setError('Security settings unavailable. Sign in again.'); });
    return () => { active = false; };
  }, [apiUrl]);

  async function run(action: string, id?: string) {
    if (pending) return;
    setError('');
    setPending(true);
    try {
      if (action === 'enroll') {
        const data = await securityRequest<{secret: string}>(apiUrl, '/mfa/enroll', {});
        setSecret(data.secret);
        return;
      }
      if (action === 'register') {
        const optionsJSON = await securityRequest<PublicKeyCredentialCreationOptionsJSON>(apiUrl, '/passkeys/register/options', {});
        const response = await startRegistration({ optionsJSON });
        await securityRequest(apiUrl, '/passkeys/register', { response, name });
        setName('');
      } else if (action === 'remove') {
        await securityRequest(apiUrl, '/passkeys/remove', { id });
        setRemove('');
      } else {
        const data = await securityRequest<{codes?: string[]}>(apiUrl, '/mfa/' + action, { code });
        setCodes(data.codes ?? []);
      }
      setState(await securityRequest<Summary>(apiUrl, '/security'));
    } catch (cause) {
      setError(action === 'register' ? 'Could not register this passkey. Sign in again and try a supported device.'
        : cause instanceof Error ? cause.message : 'Check your details and try again.');
    } finally {
      if (action === 'confirm') setSecret('');
      setPending(false);
      setCode('');
    }
  }

  return <div className={'auth-container ' + design}>
    <section className="auth-form" aria-label="Account security" aria-busy={pending}>
      <h2 className="form-title">Account security</h2>
      <div className="form-body">
        {error && <p role="alert" className="error-message">{error}</p>}
        {codes.length > 0 && <div role="status">
          <strong>Save these recovery codes now</strong>
          <p>They are shown once. Store them away from your authenticator.</p>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{codes.join('\n')}</pre>
          <button type="button" className="oauth-button" onClick={() => setCodes([])}>I saved the codes</button>
        </div>}
        {state?.mfa && !codes.length && <>
          <strong>Authenticator app</strong>
          {!state.enabled && !secret && <button type="button" disabled={pending} className="oauth-button"
            onClick={() => run('enroll')}>Set up authenticator</button>}
          {secret && <div>Enter this setup key in your authenticator app.
            <p><code style={{ overflowWrap: 'anywhere' }}>{secret}</code></p>
          </div>}
          {state.enabled && <p>{state.remaining} recovery codes left. Enter a fresh authenticator code to replace them or disable MFA.</p>}
          {(secret || state.enabled) && <>
            <label>Verification code
              <input value={code} className="form-input" autoComplete="one-time-code" onChange={e => setCode(e.target.value)} />
            </label>
            {secret ? <>
              <button type="button" className="submit-button" disabled={pending || !code} onClick={() => run('confirm')}>Confirm authenticator</button>
              <button type="button" disabled={pending} onClick={() => { setSecret(''); setCode(''); }}>Cancel setup</button>
            </> : <>
              <button type="button" className="oauth-button" disabled={pending || !code} onClick={() => run('recovery')}>Replace recovery codes</button>
              <button type="button" disabled={pending || !code} onClick={() => run('disable')}>Disable MFA</button>
              <p className="field-hint">Lost your device? Use another unused recovery code to disable MFA, then enroll a replacement.</p>
            </>}
          </>}
        </>}
        {state?.passkeys && <>
          <strong>Passkeys</strong>
          {state.devices.map(device => <div key={device._id}>
            {device.name}
            <p className="field-hint">{device.lastUsedAt ? 'Last used ' : 'Created '}
              {new Date(device.lastUsedAt || device.createdAt).toLocaleDateString()}</p>
            {remove === device._id ? <>
              <button type="button" disabled={pending} onClick={() => run('remove', device._id)}>Confirm removal</button>
              <button type="button" disabled={pending} onClick={() => setRemove('')}>Keep</button>
            </> : <button type="button" disabled={pending} onClick={() => setRemove(device._id)}>Remove {device.name}</button>}
          </div>)}
          <label>Device name<input className="form-input" value={name} maxLength={64}
            onChange={event => setName(event.target.value)} placeholder="My laptop" /></label>
          <button type="button" className="oauth-button" disabled={pending} onClick={() => run('register')}>Register passkey</button>
        </>}
      </div>
    </section>
  </div>;
}
