import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { rememberAccount } from '../coach/accountInput';
import { bindSteamId, fetchMe, loginUser, logoutUser, registerUser, type AuthUser } from './api';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<AuthUser>;
  register: (username: string, password: string, steamId?: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  bindSteam: (steamId: string | null) => Promise<AuthUser>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const syncAccount = useCallback((nextUser: AuthUser | null) => {
    if (nextUser?.steamAccountId) {
      rememberAccount(nextUser.steamAccountId);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchMe()
      .then((u) => {
        if (!active) return;
        setUser(u);
        syncAccount(u);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [syncAccount]);

  const login = useCallback(async (username: string, password: string) => {
    const u = await loginUser({ username, password });
    setUser(u);
    syncAccount(u);
    return u;
  }, [syncAccount]);

  const register = useCallback(async (username: string, password: string, steamId?: string) => {
    const u = await registerUser({ username, password, ...(steamId?.trim() ? { steamId: steamId.trim() } : {}) });
    setUser(u);
    syncAccount(u);
    return u;
  }, [syncAccount]);

  const logout = useCallback(async () => {
    await logoutUser();
    setUser(null);
    rememberAccount(null);
  }, []);

  const bindSteam = useCallback(async (steamId: string | null) => {
    const u = await bindSteamId(steamId);
    setUser(u);
    rememberAccount(u.steamAccountId);
    return u;
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, bindSteam }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    return {
      user: null,
      loading: false,
      login: async () => { throw new Error('AuthProvider missing'); },
      register: async () => { throw new Error('AuthProvider missing'); },
      logout: async () => {},
      bindSteam: async () => { throw new Error('AuthProvider missing'); },
    };
  }
  return ctx;
}
