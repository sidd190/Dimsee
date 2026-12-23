import type { AuthProviderProps, AuthResult, AuthState, Failure, PublicUser, Signin, Signup } from '../../../types/frontend';
import React, { createContext, useState, useEffect } from 'react';
import axios from 'axios';

const AuthContext = createContext<AuthState | undefined>(undefined);

const AuthProvider = ({ children, apiUrl = 'http://localhost:5000/api/auth' }: AuthProviderProps) => {
  const [user, saveUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const clearUser = () => saveUser(null);

  // Create axios instance with base URL
  const authAPI = axios.create({
    baseURL: apiUrl,
    withCredentials: true
  });

  const checkAuth = async (signal?: AbortSignal) => {
    try {
      const response = await authAPI.get<{success: boolean; user: PublicUser}>('/me', { signal });
      if (signal?.aborted) return false;
      if (response.data.success) {
        saveUser(response.data.user);
        return true;
      }
      clearUser();
      return false;
    } catch (error) {
      if (signal?.aborted) return false;
      clearUser();
      return false;
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  // Check auth state immediately when component mounts
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    clearUser();
    checkAuth(controller.signal);
    return () => controller.abort();
  }, [apiUrl]);

  async function postCredentials(path: '/signup' | '/signin' | '/set-password', input: Signup | Signin | { password: string }): Promise<AuthResult> {
    setError(null);
    const fallback = path === '/signup' ? 'Signup failed' : path === '/signin' ? 'Signin failed' : 'Failed to set password';
    try {
      const { data } = await authAPI.post<{
        success: boolean; user?: PublicUser; message?: string; mfaRequired?: boolean;
      }>(path, input);
      if (data.mfaRequired) {
        clearUser();
        return { success: false, mfaRequired: true, message: 'Second factor required' };
      }
      if (!data.success || (!data.user && path !== '/set-password')) {
        setError(data.message || fallback);
        return { success: false, message: data.message || fallback };
      }
      // Password enrollment revokes existing sessions on the server.
      if (path === '/set-password') clearUser();
      else saveUser(data.user ?? null);
      return { success: true, message: data.message };
    } catch (error) {
      const data = axios.isAxiosError<Failure>(error) ? error.response?.data : undefined;
      const message = data?.message || fallback;
      setError(message);
      return { success: false, message, errors: data?.errors };
    }
  }

  const signout = async (): Promise<AuthResult> => {
    try {
      await authAPI.post('/signout');
      setError(null);
      clearUser();
      return { success: true };
    } catch {
      const message = 'Sign out failed. Check your connection and try again.';
      setError(message);
      return { success: false, message };
    }
  };

  const value: AuthState = {
    user, loading, error, apiUrl, signout,
    signup: input => postCredentials('/signup', input),
    signin: input => postCredentials('/signin', input),
    setPassword: password => postCredentials('/set-password', { password }),
    checkAuth: () => checkAuth()
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export { AuthContext };
export default AuthProvider;
