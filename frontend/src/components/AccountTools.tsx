import React, { useEffect, useState, type ReactNode } from 'react';
import axios from 'axios';
import useAuth from '../hooks/useAuth';
import MfaChallenge from './MfaChallenge';
import './AuthForm.css';

type FormProps = { design?: string; onSuccess?: () => void };
type Organization = { id: string; name: string; slug: string; role: 'owner' | 'admin' | 'member' };
type Directory = { organizations: Organization[]; activeOrgId: string | null };

function useFragment(name: string) {
  const [token, setToken] = useState('');
  useEffect(() => {
    const read = () => {
      const value = new URLSearchParams(window.location.hash.slice(1)).get(name);
      if (!value) return;
      setToken(value);
      history.replaceState(history.state, '', location.pathname + location.search);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [name]);
  return [token, () => setToken('')] as const;
}

function useOperation() {
  const { apiUrl } = useAuth();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  async function run(path: string, body: object, done?: (data: {
    mfaRequired?: boolean; activeOrgId?: string; message?: string;
  }) => void | Promise<void>) {
    setPending(true);
    setFailed(false);
    setMessage('');
    try {
      const { data } = await axios.post(path, body, { baseURL: apiUrl, withCredentials: true });
      await done?.(data);
      setMessage(data.message || '');
    } catch (error) {
      setFailed(true);
      setMessage(axios.isAxiosError(error) && error.response?.data.message || 'Check your connection and try again.');
    } finally {
      setPending(false);
    }
  }
  return { pending, message, failed, run };
}

function Panel({ design = 'modern', title, children, status }: {
  design?: string; title: string; children: ReactNode; status: ReturnType<typeof useOperation>
}) {
  return <section className={'auth-container ' + design} aria-label={title}>
    <div className="auth-form">
      <h2 className="form-title">{title}</h2>
      <div className="form-body" aria-busy={status.pending}>{children}</div>
      <div role={status.failed ? 'alert' : 'status'} className={status.failed ? 'error-message' : 'field-hint'}>
        {status.pending ? 'Working…' : status.message}
      </div>
    </div>
  </section>;
}

export function MagicLinkForm({ design, onSuccess }: FormProps) {
  const { checkAuth } = useAuth();
  const [token, clearToken] = useFragment('token');
  const [challenge, setChallenge] = useState(false);
  const status = useOperation();

  if (challenge) return <MfaChallenge design={design} onSuccess={() => {
    setChallenge(false);
    onSuccess?.();
  }} onCancel={() => setChallenge(false)}/>;

  return <Panel design={design} title="Sign in by email" status={status}>
    {token ? <>
      <span>Continue only if you requested this sign-in link.</span>
      <button type="button" disabled={status.pending} className="submit-button" onClick={() =>
        status.run('/magic-link/verify', { token }, async result => {
          clearToken();
          if (result.mfaRequired) return setChallenge(true);
          if (!await checkAuth()) throw new Error('Session unavailable');
          onSuccess?.();
        })
      }>Confirm sign-in</button>
      <button type="button" disabled={status.pending} className="oauth-button" onClick={clearToken}>Request another link</button>
    </> : <form className="form-body" onSubmit={event => {
      event.preventDefault();
      status.run('/magic-link/send', { email: new FormData(event.currentTarget).get('email') });
    }}>
      <label>Email<input name="email" type="email" autoComplete="email" required className="form-input"/></label>
      <button disabled={status.pending} className="submit-button">Send sign-in link</button>
    </form>}
  </Panel>;
}

export function VerifyEmail({ design, onSuccess }: FormProps) {
  const { user, checkAuth } = useAuth();
  const [token, clearToken] = useFragment('verify');
  const status = useOperation();
  return <Panel design={design} title="Verify email" status={status}>
    {!user ? <span>Sign in to the account that requested verification.</span> :
      user.emailVerifiedAt && user.verifiedEmail === user.email ? <span>{user.email} is verified.</span> : <>
        <span>{user.email}</span>
        {token && <button className="submit-button" type="button" disabled={status.pending} onClick={() =>
          status.run('/email-verification/confirm', { token }, async () => {
            clearToken();
            await checkAuth();
            onSuccess?.();
          })
        }>Confirm address</button>}
        <button className="oauth-button" type="button" disabled={status.pending}
          onClick={() => status.run('/email-verification/send', {}, clearToken)}>Send verification link</button>
      </>}
  </Panel>;
}

export function OrganizationPanel({ design, onSwitch }: { design?: string; onSwitch?: (id: string) => void }) {
  const { apiUrl, user } = useAuth();
  const [token, clearToken] = useFragment('invite');
  const [directory, setDirectory] = useState<Directory>({ organizations: [], activeOrgId: null });
  const [failure, setFailure] = useState('');
  const [revision, setRevision] = useState(0);
  const status = useOperation();
  const active = directory.organizations.find(org => org.id === directory.activeOrgId);
  const reload = () => setRevision(previous => previous + 1);
  const update = ({ activeOrgId }: { activeOrgId?: string }) => {
    reload();
    if (activeOrgId) onSwitch?.(activeOrgId);
  };
  useEffect(() => {
    const controller = new AbortController();
    setDirectory({ organizations: [], activeOrgId: null });
    setFailure('');
    if (user) {
      axios.get<Directory>('/organizations', { baseURL: apiUrl, withCredentials: true, signal: controller.signal })
        .then(({ data }) => { if (!controller.signal.aborted) setDirectory(data); })
        .catch(error => {
          if (!controller.signal.aborted) setFailure(error.response?.data?.message || 'Could not load organizations.');
        });
    }
    return () => controller.abort();
  }, [apiUrl, user, revision]);

  return <Panel design={design} title="Organizations" status={status}>
    {!user ? <span>Sign in with the address that received your invitation.</span> : failure ? <>
      <span role="alert">{failure}</span>
      <button type="button" className="oauth-button" onClick={reload}>Try again</button>
    </> : <>
      {token && <>
        <span>Respond to the invitation sent to {user.email}.</span>
        {(['accept', 'decline'] as const).map(action =>
          <button type="button" className={action === 'accept' ? 'submit-button' : 'oauth-button'} key={action}
            disabled={status.pending} onClick={() => status.run('/organizations/invitations/' + action, { token }, result => {
              clearToken();
              if (action === 'accept') update(result);
            })}>{action === 'accept' ? 'Accept invitation' : 'Decline invitation'}</button>)}
      </>}
      {directory.organizations.length > 0 && <label>Active organization
        <select className="form-input" disabled={status.pending} value={directory.activeOrgId || ''} onChange={event => {
          status.run('/organizations/' + event.target.value + '/switch', {}, update);
        }}>
          {!active && <option value="" disabled>Choose an organization</option>}
          {directory.organizations.map(org => <option key={org.id} value={org.id}>{org.name} · {org.role}</option>)}
        </select>
      </label>}
      {active && active.role !== 'member' && <form className="form-body" onSubmit={event => {
        event.preventDefault();
        const form = event.currentTarget;
        status.run('/organizations/' + active.id + '/invitations', Object.fromEntries(new FormData(form)), () => form.reset());
      }}>
        <label>Invite by email<input className="form-input" type="email" name="email" required/></label>
        <label>Role<select className="form-input" name="role">
          <option value="member">Member</option>
          {active.role === 'owner' && <option value="admin">Admin</option>}
        </select></label>
        <button className="submit-button" disabled={status.pending}>Send invitation</button>
      </form>}
      <details>
        <summary>Create an organization</summary>
        <form className="form-body" onSubmit={event => {
          event.preventDefault();
          const form = event.currentTarget;
          status.run('/organizations', Object.fromEntries(new FormData(form)), result => {
            form.reset();
            update(result);
          });
        }}>
          <label>Name<input className="form-input" name="name" maxLength={100} required/></label>
          <label>Slug<input className="form-input" name="slug" placeholder="example-team" required minLength={2} maxLength={60}/></label>
          <button className="submit-button" disabled={status.pending}>Create organization</button>
        </form>
      </details>
    </>}
  </Panel>;
}
