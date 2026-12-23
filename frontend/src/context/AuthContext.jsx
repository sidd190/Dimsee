import React, { createContext, useState, useEffect } from 'react';
import axios from 'axios';

const AuthContext = createContext();

function updateStoredUser(user) {
  try {
    if (typeof window === 'undefined') return;
    if (user) window.localStorage.setItem('user', JSON.stringify(user));
    else window.localStorage.removeItem('user');
  } catch {
    // Auth still works when browser policy disables storage.
  }
}

const AuthProvider = ({ children, apiUrl = 'http://localhost:5000/api/auth', persistUser = false }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const saveUser = (userData) => {
    setUser(userData);
    updateStoredUser(persistUser ? userData : null);
  };

  const clearUser = () => saveUser(null);

  // Create axios instance with base URL
  const authAPI = axios.create({
    baseURL: apiUrl,
    withCredentials: true
  });

  const checkAuth = async (signal) => {
    try {
      const response = await authAPI.get('/me', { signal });
      if (signal?.aborted) return false;
      if (response.data.success) {
        saveUser(response.data.user);
        return true;
      }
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
    if (!persistUser) updateStoredUser(null);
    checkAuth(controller.signal);
    return () => controller.abort();
  }, [apiUrl, persistUser]);

  const signup = async (userData) => {
    try {
      setError(null);
      const response = await authAPI.post('/signup', userData);
      
      if (response.data.success) {
        saveUser(response.data.user);
        return { success: true, message: response.data.message };
      }
    } catch (error) {
      const errorMessage = error.response?.data?.message || 'Signup failed';
      setError(errorMessage);
      return { 
        success: false, 
        message: errorMessage,
        errors: error.response?.data?.errors 
      };
    }
  };

  const signin = async (userData) => {
    try {
      setError(null);
      const response = await authAPI.post('/signin', userData);
      
      if (response.data.success) {
        saveUser(response.data.user);
        return { success: true, message: response.data.message };
      }
    } catch (error) {
      const errorMessage = error.response?.data?.message || 'Signin failed';
      setError(errorMessage);
      return { 
        success: false, 
        message: errorMessage,
        errors: error.response?.data?.errors 
      };
    }
  };

  const signout = async () => {
    try {
      await authAPI.post('/signout');
      clearUser();
      return { success: true };
    } catch (error) {
      const message = 'Sign out failed. Check your connection and try again.';
      setError(message);
      return { success: false, message };
    }
  };

  const setPassword = async (password) => {
    try {
      setError(null);
      const response = await authAPI.post('/set-password', { password });
      
      if (response.data.success) {
        // Update user data to reflect that they now have a password
        const updatedUser = { ...user, hasPassword: true };
        saveUser(updatedUser);
        return { success: true, message: response.data.message };
      }
    } catch (error) {
      const errorMessage = error.response?.data?.message || 'Failed to set password';
      setError(errorMessage);
      return { 
        success: false, 
        message: errorMessage,
        errors: error.response?.data?.errors 
      };
    }
  };

  const value = {
    user,
    loading,
    error,
    signup,
    signin,
    signout,
    setPassword,
    checkAuth: () => checkAuth(),
    apiUrl
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export { AuthContext };
export default AuthProvider;
