import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, getStoredSession, setStoredSession } from '../api/client.js';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [weddingsCount, setWeddingsCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const hydrateUser = useCallback(async () => {
    const existing = getStoredSession();
    if (!existing?.accessToken) {
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      const data = await apiRequest('/auth/me', { auth: true });
      setUser(data.user);
      setWeddingsCount(data.weddingsCount || 0);
    } catch {
      setStoredSession(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    hydrateUser();
  }, [hydrateUser]);

  const register = async (form) => {
    const data = await apiRequest('/auth/register', {
      method: 'POST',
      body: form
    });

    if (data.session) {
      setStoredSession(data.session);
      setUser(data.user);
      setWeddingsCount(0);
    }
    return data;
  };

  const login = async (form) => {
    const data = await apiRequest('/auth/login', {
      method: 'POST',
      body: form
    });
    setStoredSession(data.session);
    setUser(data.user);
    await hydrateUser();
    return data;
  };

  const logout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST', auth: true });
    } catch {
      // Clear local session even if server token already expired
    } finally {
      setStoredSession(null);
      setUser(null);
      setWeddingsCount(0);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        weddingsCount,
        loading,
        isAuthenticated: Boolean(user),
        register,
        login,
        logout,
        refreshUser: hydrateUser
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
};
