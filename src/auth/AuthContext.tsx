import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { rememberAccount } from '../coach/accountInput';
import { bindEmail as apiBindEmail, bindSteamId, fetchMe, loginUser, logoutUser, registerUser, sendEmailCode, type AuthUser } from './api';

interface AuthContextValue {
  user: AuthUser | null;
  emailConfigured: boolean;
  authRequired: boolean;
  loading: boolean;
  login: (username: string, password: string) => Promise<AuthUser>;
  register: (input: { username: string; email: string; code: string; password: string; steamId?: string }) => Promise<AuthUser>;
  logout: () => Promise<void>;
  sendCode: (input: { email: string; purpose: 'register' | 'bind_email'; lang?: string }) => Promise<{ expiresInSec: number; retryAfterSec: number }>;
  bindEmail: (email: string, code: string) => Promise<AuthUser>;
  bindSteam: (steamId: string | null) => Promise<AuthUser>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [authRequired, setAuthRequired] = useState(true);
  const [loading, setLoading] = useState(true);

  const syncAccount = useCallback((nextUser: AuthUser | null) => {
    if (nextUser?.steamAccountId) {
      rememberAccount(nextUser.steamAccountId);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchMe()
      .then((res) => {
        if (!active) return;
        setUser(res.user);
        setEmailConfigured(res.emailConfigured);
        setAuthRequired(res.authRequired);
        syncAccount(res.user);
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

  const register = useCallback(async (input: { username: string; email: string; code: string; password: string; steamId?: string }) => {
    const u = await registerUser({
      username: input.username,
      email: input.email,
      code: input.code,
      password: input.password,
      ...(input.steamId?.trim() ? { steamId: input.steamId.trim() } : {}),
    });
    setUser(u);
    syncAccount(u);
    return u;
  }, [syncAccount]);

  const logout = useCallback(async () => {
    await logoutUser();
    setUser(null);
    rememberAccount(null);
  }, []);

  const sendCode = useCallback(async (input: { email: string; purpose: 'register' | 'bind_email'; lang?: string }) => {
    const res = await sendEmailCode(input);
    return { expiresInSec: res.expiresInSec, retryAfterSec: res.retryAfterSec };
  }, []);

  const bindEmail = useCallback(async (email: string, code: string) => {
    const u = await apiBindEmail({ email, code });
    setUser(u);
    return u;
  }, []);

  const bindSteam = useCallback(async (steamId: string | null) => {
    const u = await bindSteamId(steamId);
    setUser(u);
    rememberAccount(u.steamAccountId);
    return u;
  }, []);

  return (
    <AuthContext.Provider value={{ user, emailConfigured, authRequired, loading, login, register, logout, sendCode, bindEmail, bindSteam }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    return {
      user: null,
      emailConfigured: false,
      authRequired: false,
      loading: false,
      login: async () => { throw new Error('AuthProvider missing'); },
      register: async () => { throw new Error('AuthProvider missing'); },
      logout: async () => {},
      sendCode: async () => { throw new Error('AuthProvider missing'); },
      bindEmail: async () => { throw new Error('AuthProvider missing'); },
      bindSteam: async () => { throw new Error('AuthProvider missing'); },
    };
  }
  return ctx;
}
