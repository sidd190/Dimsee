import type { CSSProperties, ReactNode, ReactElement } from 'react';
import type { InferSession } from './session';
export type { SessionFields, SessionUser, InferSession, PublicUser } from './session';
export type AuthMode = 'signin' | 'signup';
export interface Signin { email: string; password: string }
export interface Signup extends Signin { username: string; confirmPassword: string }
export interface Success { success: true; message?: string }
export interface Failure { success: false; mfaRequired?: boolean; message: string; errors?: { field: string; message: string }[] }
export type AuthResult = Success | Failure;
export interface AuthState<App = unknown> {
  user: InferSession<App> | null;
  loading: boolean;
  error: string | null;
  apiUrl: string;
  checkAuth(): Promise<boolean>;
  signup(input: Signup): Promise<AuthResult>;
  signin(input: Signin): Promise<AuthResult>;
  signout(): Promise<AuthResult>;
  setPassword(password: string): Promise<AuthResult>;
}
export function useAuth<App = unknown>(): AuthState<App>;
export interface AuthProviderProps { children?: ReactNode; apiUrl?: string }
export function AuthProvider(props: AuthProviderProps): ReactElement;
export interface Styled { className?: string; style?: CSSProperties; design?: string }
export interface AuthFormProps extends Pick<Styled, 'design'|'className'> {
  id?: string;
  mode?: AuthMode;
  onModeChange?: (mode: AuthMode) => void;
  onSuccess?: (result: Success) => void;
  onError?: (error: Failure) => void;
  redirectUrl?: string | null;
  passkeys?: boolean;
  conditionalUI?: boolean;
}
export function AuthForm(props: AuthFormProps): ReactElement;
type Position = 'fixed' | 'inline' | CSSProperties;
type Size = 'small' | 'medium' | 'large';
interface ButtonProps extends Styled { size?: Size; position?: Position; positionValues?: CSSProperties }
export interface LogoutButtonProps extends ButtonProps {
  showUserInfo?: boolean;
  onLogout?: (result: AuthResult) => void;
}
export function LogoutButton(props: LogoutButtonProps): ReactElement | null;
export interface SetPasswordButtonProps extends ButtonProps, Pick<AuthFormProps,'onSuccess'|'onError'> {
  showPrompt?: boolean;
}
export function SetPasswordButton(props: SetPasswordButtonProps): ReactElement | null;
export interface AuthStatusProps extends Styled, Pick<LogoutButtonProps, 'onLogout'|'showUserInfo'> {
  children?: ReactNode;
  loadingComponent?: ReactNode;
  unauthenticatedComponent?: ReactNode;
  onAuthSuccess?: AuthFormProps['onSuccess'];
  onAuthError?: AuthFormProps['onError'];
  showForm?: boolean;
  formMode?: AuthMode;
  formDesign?: string;
  logoutDesign?: string;
  logoutPosition?: Position;
  logoutPositionValues?: CSSProperties;
  logoutSize?: Size;
  showSetPassword?: boolean;
  setPasswordDesign?: string;
  setPasswordPosition?: Position;
  setPasswordPositionValues?: CSSProperties;
  setPasswordSize?: Size;
}
export function AuthStatus(props: AuthStatusProps): ReactElement;
export function MagicLinkForm(props: { design?: string; onSuccess?: () => void }): ReactElement | null;
export function VerifyEmail(props: { design?: string; onSuccess?: () => void }): ReactElement | null;
export function OrganizationPanel(props: { design?: string; onSwitch?: (orgId: string) => void }): ReactElement | null;
export function SecuritySettings(props: { design?: string }): ReactElement | null;
