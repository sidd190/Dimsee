import React, { useState, useEffect } from 'react';
import useAuth from '../hooks/useAuth';
import useId from '../hooks/useId';
import './AuthForm.css';

const AuthForm = ({ 
  mode = 'signin', 
  design = 'modern', 
  onSuccess,
  onError,
  className = '',
  id,
  redirectUrl = null,
  onModeChange
}) => {
  const { signup, signin, loading, apiUrl } = useAuth();
  const formId = useId(id);
  const [visiblePasswords, setVisiblePasswords] = useState({});
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
    confirmPassword: ''
  });
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [oAuthStatus, setOAuthStatus] = useState({
    enabled: false,
    providers: {}
  });
  const [oAuthConfigured, setOAuthConfigured] = useState(false);
  const [localMode, setLocalMode] = useState(mode);
  const effectiveMode = typeof onModeChange === 'function' ? mode : localMode;

  useEffect(() => {
    if (typeof onModeChange !== 'function') setLocalMode(mode);
  }, [mode, onModeChange]);

  useEffect(() => {
    // Use apiUrl from context instead of hardcoded URL
    fetch(`${apiUrl}/oauth-status`, {
      credentials: 'include'
    })
      .then(res => res.json())
      .then(status => {
        setOAuthStatus(status);
        setOAuthConfigured(true);
      })
      .catch(error => {
        console.error('Failed to fetch OAuth status:', error);
        setOAuthStatus({ enabled: false, providers: {} });
      });
  }, [apiUrl]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
    
    // Clear specific error when user starts typing
    if (errors[name]) {
      setErrors(prev => ({
        ...prev,
        [name]: ''
      }));
    }
  };

  const validateForm = () => {
    const newErrors = {};

    if (effectiveMode === 'signup') {
      if (!formData.username.trim()) {
        newErrors.username = 'Username is required';
      } else if (formData.username.length < 3) {
        newErrors.username = 'Username must be at least 3 characters';
      } else if (formData.username.length > 20) {
        newErrors.username = 'Username must be less than 20 characters';
      } else if (!/^[a-zA-Z0-9_]+$/.test(formData.username)) {
        newErrors.username = 'Username can only contain letters, numbers, and underscores';
      }
    }

    if (!formData.email.trim()) {
      newErrors.email = 'Email is required';
    } else if (effectiveMode === 'signup' && !/\S+@\S+\.\S+/.test(formData.email)) {
      newErrors.email = 'Email is invalid';
    }

    if (!formData.password) {
      newErrors.password = 'Password is required';
    } else if (effectiveMode === 'signup' && formData.password.length < 12) {
      newErrors.password = 'Password must be at least 12 characters';
    } else if (effectiveMode === 'signup' && new TextEncoder().encode(formData.password).length > 72) {
      newErrors.password = 'Password must be at most 72 UTF-8 bytes';
    }

    if (effectiveMode === 'signup') {
      if (!formData.confirmPassword) {
        newErrors.confirmPassword = 'Please confirm your password';
      } else if (formData.password !== formData.confirmPassword) {
        newErrors.confirmPassword = 'Passwords do not match';
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!validateForm()) return;

    setIsSubmitting(true);
    
    try {
      const result = effectiveMode === 'signup' 
        ? await signup(formData)
        : await signin({ email: formData.email, password: formData.password });

      if (result.success) {
        if (onSuccess) onSuccess(result);
        // Clear form on success
        setFormData({
          username: '',
          email: '',
          password: '',
          confirmPassword: ''
        });
      } else {
        if (result.errors) {
          const fieldErrors = {};
          result.errors.forEach(error => {
            fieldErrors[error.field] = error.message;
          });
          setErrors(fieldErrors);
        }
        if (onError) onError(result);
      }
    } catch (error) {
      console.error('Form submission error:', error);
      if (onError) onError({ success: false, message: 'An unexpected error occurred' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOAuthClick = (provider) => {
    if (!oAuthConfigured || !oAuthStatus.enabled || !oAuthStatus.providers[provider]) {
      console.warn('OAuth is not configured or disabled for this provider');
      return;
    }
    
    // Use apiUrl from context
    const query = redirectUrl ? `?${new URLSearchParams({ redirectUrl })}` : '';
    window.location.href = `${apiUrl}/${provider}${query}`;
  };

  const handleModeSwitch = () => {
    if (typeof onModeChange === 'function') {
      onModeChange(effectiveMode === 'signup' ? 'signin' : 'signup');
    } else {
      setLocalMode(effectiveMode === 'signup' ? 'signin' : 'signup');
    }
    setErrors({});
    setVisiblePasswords({});
    setFormData({ username: '', email: '', password: '', confirmPassword: '' });
  };

  return (
    <div className={`auth-container ${design} ${className}`}>

      <form onSubmit={handleSubmit} className="auth-form">
        <div className="form-header">
          <h2 className="form-title">
            {effectiveMode === 'signup' ? 'Create an account' : 'Sign in'}
          </h2>
        </div>

        {oAuthStatus.enabled && (
          <div className="oauth-buttons">
            {oAuthStatus.providers.google && (
              <button
                type="button"
                onClick={() => handleOAuthClick('google')}
                className="oauth-button google"
                disabled={!oAuthConfigured || loading || isSubmitting}
              >
                <span className="oauth-icon">
                  <svg viewBox="0 0 24 24" width="24" height="24">
                    <path fill="currentColor" d="M12.24 10.285V14.4h6.806c-.275 1.765-2.056 5.174-6.806 5.174-4.095 0-7.439-3.389-7.439-7.574s3.345-7.574 7.439-7.574c2.33 0 3.891.989 4.785 1.849l3.254-3.138C18.189 1.186 15.479 0 12.24 0c-6.635 0-12 5.365-12 12s5.365 12 12 12c6.926 0 11.52-4.869 11.52-11.726 0-.788-.085-1.39-.189-1.989H12.24z"/>
                  </svg>
                </span>
                Continue with Google
              </button>
            )}

            {oAuthStatus.providers.github && (
              <button
                type="button"
                onClick={() => handleOAuthClick('github')}
                className="oauth-button github"
                disabled={!oAuthConfigured || loading || isSubmitting}
              >
                <span className="oauth-icon">
                  <svg viewBox="0 0 24 24" width="24" height="24">
                    <path fill="currentColor" d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/>
                  </svg>
                </span>
                Continue with GitHub
              </button>
            )}
          </div>
        )}

        {oAuthStatus.enabled && (oAuthStatus.providers.google || oAuthStatus.providers.github) && (
          <div className="separator">
            <span>or</span>
          </div>
        )}

        <div className="form-body">
          {effectiveMode === 'signup' && (
            <div className="input-group">
              <div className="input-wrapper">
                <label htmlFor={`${formId}-username`} className="sr-only">
                  Username
                </label>
                <input
                  id={`${formId}-username`}
                  type="text"
                  name="username"
                  autoComplete="username"
                  placeholder="Username"
                  value={formData.username}
                  onChange={handleChange}
                  className={`form-input ${errors.username ? 'error' : ''}`}
                  disabled={isSubmitting}
                  aria-invalid={Boolean(errors.username)}
                  aria-describedby={errors.username ? `${formId}-username-error` : undefined}
                />
              </div>
              {errors.username && (
                <p id={`${formId}-username-error`} className="error-message">
                  {errors.username}
                </p>
              )}
            </div>
          )}

          <div className="input-group">
            <div className="input-wrapper">
              <label htmlFor={`${formId}-email`} className="sr-only">
                Email Address
              </label>
              <input
                id={`${formId}-email`}
                type="email"
                name="email"
                autoComplete="email"
                placeholder="Email Address"
                value={formData.email}
                onChange={handleChange}
                className={`form-input ${errors.email ? 'error' : ''}`}
                disabled={isSubmitting}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? `${formId}-email-error` : undefined}
              />
            </div>
            {errors.email && (
              <p id={`${formId}-email-error`} className="error-message">
                {errors.email}
              </p>
            )}
          </div>

          <div className="input-group">
            <div className="input-wrapper">
              <label htmlFor={`${formId}-password`} className="sr-only">
                Password
              </label>
              <input
                id={`${formId}-password`}
                type={visiblePasswords.password ? 'text' : 'password'}
                name="password"
                autoComplete={effectiveMode === 'signup' ? 'new-password' : 'current-password'}
                placeholder="Password"
                value={formData.password}
                onChange={handleChange}
                className={`form-input ${errors.password ? 'error' : ''}`}
                disabled={isSubmitting}
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? `${formId}-password-error` : undefined}
              />
              <button
                type="button"
                className="password-toggle-btn"
                aria-label={visiblePasswords.password ? 'Hide password' : 'Show password'}
                onClick={() => setVisiblePasswords(value => ({ ...value, password: !value.password }))}
              >
                {visiblePasswords.password ? 'Hide' : 'Show'}
              </button>
            </div>
            {errors.password && (
              <p id={`${formId}-password-error`} className="error-message">
                {errors.password}
              </p>
            )}
          </div>

          {effectiveMode === 'signup' && (
            <div className="input-group">
              <div className="input-wrapper">
                <label htmlFor={`${formId}-confirmPassword`} className="sr-only">
                  Confirm Password
                </label>
                <input
                  id={`${formId}-confirmPassword`}
                  type={visiblePasswords.confirmPassword ? 'text' : 'password'}
                  name="confirmPassword"
                  autoComplete="new-password"
                  placeholder="Confirm Password"
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  className={`form-input ${errors.confirmPassword ? 'error' : ''}`}
                  disabled={isSubmitting}
                  aria-invalid={Boolean(errors.confirmPassword)}
                  aria-describedby={errors.confirmPassword ? `${formId}-confirmPassword-error` : undefined}
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  aria-label={visiblePasswords.confirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  onClick={() => setVisiblePasswords(value => ({ ...value, confirmPassword: !value.confirmPassword }))}
                >
                  {visiblePasswords.confirmPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              {errors.confirmPassword && (
                <p id={`${formId}-confirmPassword-error`} className="error-message">
                  {errors.confirmPassword}
                </p>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting || loading}
            className="submit-button"
          >
            <span className="button-content">
              {isSubmitting ? (
                <>
                  <div className="loading-spinner"></div>
                  Please wait...
                </>
              ) : (
                <>
                  {effectiveMode === 'signup' ? 'Create Account' : 'Sign In'}
                </>
              )}
            </span>
          </button>
          <div style={{ textAlign: 'center', marginTop: '18px' }}>
            {effectiveMode === 'signup' ? (
              <button
                type="button"
                className="switch-mode-link"
                onClick={handleModeSwitch}
                style={{ background: 'none', border: 'none', color: '#667eea', cursor: 'pointer', fontWeight: 500, fontSize: '1rem', textDecoration: 'underline', padding: 0 }}
              >
                Already have an account? <span>Sign In</span>
              </button>
            ) : (
              <button
                type="button"
                className="switch-mode-link"
                onClick={handleModeSwitch}
                style={{ background: 'none', border: 'none', color: '#667eea', cursor: 'pointer', fontWeight: 500, fontSize: '1rem', textDecoration: 'underline', padding: 0 }}
              >
                Don&apos;t have an account? <span>Sign Up</span>
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
};

export default AuthForm;
