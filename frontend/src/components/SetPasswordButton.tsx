import type { SetPasswordButtonProps } from '../../../types/frontend';
import React, { useState } from 'react';
import useAuth from '../hooks/useAuth';
import './SetPasswordButton.css';

const SetPasswordButton = ({
  // Button props
  design = 'modern',
  position = 'inline',  // 'inline', 'fixed', or custom position object
  size = 'medium',
  showPrompt = true,
  
  // Position props (when position is 'fixed')
  positionValues = {
    top: undefined,    // e.g., '20px', '5vh', '10%'
    right: undefined,
    bottom: undefined,
    left: undefined,
    transform: undefined  // e.g., 'translate(-50%, -50%)'
  },
  
  // Callbacks
  onSuccess,
  onError,
  
  // Styling
  style = {},
  className = ''
}: SetPasswordButtonProps) => {
  const { user, setPassword } = useAuth();
  const [showForm, setShowForm] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [passwordData, setPasswordData] = useState({
    password: '',
    confirmPassword: ''
  });
  const [passwordError, setPasswordError] = useState('');
  const [isSettingPassword, setIsSettingPassword] = useState(false);

  const dialog = React.useRef<HTMLDialogElement>(null);
  const Container = showPrompt ? 'dialog' : 'div';
  React.useEffect(() => {
    if (showPrompt && showForm) dialog.current?.showModal();
  }, [showPrompt, showForm]);

  function dismiss() {
    setReveal(false);
    setShowForm(false);
    setPasswordData({ password: '', confirmPassword: '' });
    setPasswordError('');
  }

  // Don't render if user has password or no user
  if (!user || user.hasPassword) {
    return null;
  }

  const handlePasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setPasswordData(prev => ({
      ...prev,
      [name]: value
    }));
    setPasswordError('');
  };

  const handleSetPassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    
    if (passwordData.password !== passwordData.confirmPassword) {
      setPasswordError('Passwords do not match');
      return;
    }

    if (passwordData.password.length < 12) {
      setPasswordError('Password must be at least 12 characters');
      return;
    }

    if (new TextEncoder().encode(passwordData.password).length > 72) {
      setPasswordError('Password must be at most 72 UTF-8 bytes');
      return;
    }
    setIsSettingPassword(true);
    try {
      const result = await setPassword(passwordData.password);
      if (result.success) {
        setShowForm(false);
        setPasswordData({ password: '', confirmPassword: '' });
        if (onSuccess) onSuccess(result);
      } else {
        setPasswordError(result.message);
        if (onError) onError(result);
      }
    } catch (error) {
      setPasswordError('Failed to set password. Please try again.');
      if (onError) onError({ success: false, message: 'Failed to set password' });
    } finally {
      setIsSettingPassword(false);
    }
  };

  // Calculate container style based on position prop
  const getContainerStyle = (): React.CSSProperties => {
    if (position === 'inline') {
      return { ...style };
    }

    if (position === 'fixed') {
      const positionStyle: React.CSSProperties = {
        position: 'fixed',
        zIndex: 1000,
        ...positionValues
      };
      return { ...positionStyle, ...style };
    }

    // If position is a custom object, use it directly
    if (typeof position === 'object') {
      return {
        position: 'fixed',
        zIndex: 1000,
        ...position,
        ...style
      };
    }

    return { ...style };
  };

  const buttonClasses = [
    'set-password-button',
    `design-${design}`,
    `size-${size}`,
    className
  ].filter(Boolean).join(' ');

  const containerStyle = getContainerStyle();

  return (
    <div className="set-password-container" style={containerStyle}>
      {showPrompt && !showForm && (
        <button
          type="button"
          onClick={() => setShowForm(true)}
          className={buttonClasses}
        >
          Set Password
        </button>
      )}

      {(!showPrompt || showForm) && (
        <Container ref={(element: HTMLDivElement | HTMLDialogElement | null) => { dialog.current = element instanceof HTMLDialogElement ? element : null; }} aria-label="Set your password" onCancel={dismiss} className={`set-password-modal ${showPrompt ? '' : 'set-password-inline'} design-${design}`}>
          <div className="modal-header">
            <h3>Set Your Password</h3>
            {showPrompt && <button
              type="button"
              onClick={dismiss}
              className="close-button"
              aria-label="Close"
            >
              ×
            </button>}
          </div>

          <form onSubmit={handleSetPassword}>
            <label className="input-group">New password
              <input
                type={reveal ? 'text' : 'password'}
                name="password"
                autoComplete="new-password"
                value={passwordData.password}
                onChange={handlePasswordChange}
                className={`form-input ${passwordError ? 'error' : ''}`}
                disabled={isSettingPassword}
              />
            </label>
            <label className="input-group">Confirm password
              <input
                type={reveal ? 'text' : 'password'}
                name="confirmPassword"
                autoComplete="new-password"
                value={passwordData.confirmPassword}
                onChange={handlePasswordChange}
                className={`form-input ${passwordError ? 'error' : ''}`}
                disabled={isSettingPassword}
              />
            </label>
            <button type="button" aria-pressed={reveal} aria-label="Show passwords"
              disabled={isSettingPassword} onClick={() => setReveal(value => !value)}>
              {reveal ? 'Hide passwords' : 'Show passwords'}
            </button>
            {passwordError && (
              <p role="alert" className="error-message">
                {passwordError}
              </p>
            )}
            <div className="button-group">
              <button
                type="submit"
                disabled={isSettingPassword}
                className="submit-button"
              >
                {isSettingPassword ? 'Setting Password...' : 'Set Password'}
              </button>
            </div>
          </form>
        </Container>
      )}
    </div>
  );
};

export default SetPasswordButton;
