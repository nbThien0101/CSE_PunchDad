import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { authAPI, notificationsAPI } from '../services/api';
import {
  unregisterCurrentDeviceOnLogout,
  updateAppBadge,
} from '../utils/pushNotifications';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback((options = {}) => {
    const token = localStorage.getItem('accessToken');
    if (!options?.skipPushUnregister && token) {
      unregisterCurrentDeviceOnLogout(token, notificationsAPI);
    }
    updateAppBadge(0);
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    setUser(null);
  }, []);

  const checkAuth = useCallback(async () => {
    const token = localStorage.getItem('accessToken');
    if (!token) {
      setLoading(false);
      return;
    }

    try {
      const data = await authAPI.getMe();
      if (data?.user) {
        setUser(data.user);
      } else if (
        data?.statusCode === 401 ||
        data?.statusCode === 403 ||
        !localStorage.getItem('refreshToken')
      ) {
        logout({ skipPushUnregister: true });
      }
    } catch {
      // Transient network error (e.g. Render cold start): keep stored tokens so next reload recovers
    } finally {
      setLoading(false);
    }
  }, [logout]);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  const completeSession = useCallback((nextUser, tokens) => {
    if (tokens?.accessToken) {
      localStorage.setItem('accessToken', tokens.accessToken);
    }
    if (tokens?.refreshToken) {
      localStorage.setItem('refreshToken', tokens.refreshToken);
    }
    setUser(nextUser || null);
  }, []);

  const login = useCallback(async (username, password) => {
    const data = await authAPI.login({ username, password });
    if (data.error) {
      throw new Error(data.error);
    }
    completeSession(data.user, {
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
    });
    return data.user;
  }, [completeSession]);

  const register = useCallback(async (userData) => {
    const data = await authAPI.register(userData);
    if (data.error || data.errors) {
      throw new Error(data.error || data.errors[0]?.msg || 'Registration failed');
    }
    return data;
  }, []);

  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem('accessToken');
    if (!token) {
      return null;
    }

    const data = await authAPI.getMe();
    if (data?.code === 'MEMBERSHIP_REJECTED') {
      logout({ skipPushUnregister: true });
      const err = new Error(data.error || 'Đơn gia nhập CLB của bạn đã bị từ chối.');
      err.code = 'MEMBERSHIP_REJECTED';
      throw err;
    }
    if (data?.user) {
      setUser(data.user);
      return data.user;
    }
    throw new Error(data?.error || 'Không thể kiểm tra trạng thái tài khoản.');
  }, [logout]);

  const updateUser = useCallback((userData) => {
    setUser(prev => (prev ? { ...prev, ...userData } : prev));
  }, []);

  const isClubMember = Boolean(
    user && user.role !== 'GUEST' && user.membershipStatus === 'APPROVED',
  );
  const isAdmin = Boolean(user && user.role === 'ADMIN' && user.membershipStatus === 'APPROVED');
  const isPendingApproval = Boolean(
    user && (user.role === 'GUEST' || user.membershipStatus === 'PENDING'),
  );
  const isGuest = !isClubMember;
  const effectiveRole = isClubMember && user ? user.role : 'GUEST';

  const value = useMemo(() => ({
    user,
    loading,
    isAuthenticated: Boolean(user),
    isClubMember,
    isAdmin,
    isPendingApproval,
    isGuest,
    effectiveRole,
    login,
    register,
    completeSession,
    refreshUser,
    logout,
    updateUser,
  }), [
    user,
    loading,
    isClubMember,
    isAdmin,
    isPendingApproval,
    isGuest,
    effectiveRole,
    login,
    register,
    completeSession,
    refreshUser,
    logout,
    updateUser,
  ]);

  return (
    <AuthContext.Provider value={value}>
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
