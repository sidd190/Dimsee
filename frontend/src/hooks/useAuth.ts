import type { AuthState } from '../../../types/frontend';
import { useContext } from 'react';
import { AuthContext } from '../context/AuthContext';

const useAuth = <App = unknown>(): AuthState<App> => {
  const context = useContext(AuthContext);
  
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  
  return context as AuthState<App>;
};

export default useAuth;
