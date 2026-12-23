import AuthProvider from './src/context/AuthContext';
import AuthStatus from './src/components/AuthStatus';
import AuthForm from './src/components/AuthForm';
import LogoutButton from './src/components/LogoutButton';
import SetPasswordButton from './src/components/SetPasswordButton';
import useAuth from './src/hooks/useAuth';

// Named exports for granular imports
export { AuthProvider, AuthForm, LogoutButton, SetPasswordButton, useAuth, AuthStatus };

// Default export for a single import
export default {
  AuthProvider,
  AuthForm,
  LogoutButton,
  SetPasswordButton,
  AuthStatus,
  useAuth
};
export { MagicLinkForm, VerifyEmail, OrganizationPanel } from './src/components/AccountTools';
export { default as SecuritySettings } from './src/components/SecuritySettings';
