import { createContext, useContext, useState, useEffect } from 'react';
import { authAPI, notificationsAPI } from '../services/api';
import {
  unregisterCurrentDeviceOnLogout,
  updateAppBadge,
} from '../utils/pushNotifications';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    checkAuth();
  }, []);

  const checkAuth = async () => {
    const token = localStorage.getItem('accessToken');
    if (!token) {
      setLoading(false);
      return;
    }

    try {
      const data = await authAPI.getMe();
      if (data.user) {
        setUser(data.user);
      } else {
        logout({ skipPushUnregister: true });
      }
    } catch {
      logout({ skipPushUnregister: true });
    } finally {
      setLoading(false);
    }
  };

  const login = async (username, password) => {
    const data = await authAPI.login({ username, password });
    if (data.error) {
      throw new Error(data.error);
    }
    localStorage.setItem('accessToken', data.accessToken);
    localStorage.setItem('refreshToken', data.refreshToken);
    setUser(data.user);
    return data.user;
  };

  const register = async (userData) => {
    const data = await authAPI.register(userData);
    if (data.error || data.errors) {
      throw new Error(data.error || data.errors[0]?.msg || 'Registration failed');
    }
    return data;
  };

  const logout = (options = {}) => {
    const token = localStorage.getItem('accessToken');
    if (!options?.skipPushUnregister && token) {
      unregisterCurrentDeviceOnLogout(token, notificationsAPI);
    }
    updateAppBadge(0);
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    setUser(null);
  };

  const updateUser = (userData) => {
    setUser(prev => ({ ...prev, ...userData }));
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
