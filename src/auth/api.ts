export interface AuthUser {
  id: number;
  username: string;
  email: string | null;
  steamAccountId: string | null;
  steamId64: string | null;
  createdAt: string;
  updatedAt: string;
}

export class AuthApiError extends Error {
  status: number;
  code: string;
  retryAfterSec?: number;
  constructor(status: number, code: string, message: string, retryAfterSec?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfterSec = retryAfterSec;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const retryAfterSec = typeof data?.retryAfterSec === 'number' ? data.retryAfterSec : undefined;
    throw new AuthApiError(res.status, String(data?.code || 'error'), String(data?.error || 'Request failed'), retryAfterSec);
  }
  return data as T;
}

export async function fetchMe(): Promise<{ user: AuthUser | null; emailConfigured: boolean; authRequired: boolean }> {
  const data = await requestJson<{ user: AuthUser | null; emailConfigured?: boolean; authRequired?: boolean }>('/api/auth/me');
  return {
    user: data.user ?? null,
    emailConfigured: Boolean(data.emailConfigured),
    authRequired: data.authRequired !== false,
  };
}

export async function sendEmailCode(input: { email: string; purpose: 'register' | 'bind_email'; lang?: string }): Promise<{ ok: true; expiresInSec: number; retryAfterSec: number }> {
  return requestJson('/api/auth/send-code', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function registerUser(input: { username: string; email: string; code: string; password: string; steamId?: string }): Promise<AuthUser> {
  const data = await requestJson<{ user: AuthUser }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.user;
}

export async function loginUser(input: { username: string; password: string }): Promise<AuthUser> {
  const data = await requestJson<{ user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.user;
}

export async function logoutUser(): Promise<void> {
  await requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
}

export async function bindEmail(input: { email: string; code: string }): Promise<AuthUser> {
  const data = await requestJson<{ user: AuthUser }>('/api/auth/email', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
  return data.user;
}

export async function bindSteamId(steamId: string | null): Promise<AuthUser> {
  const data = await requestJson<{ user: AuthUser }>('/api/auth/steam', {
    method: 'PUT',
    body: JSON.stringify({ steamId: steamId ?? '' }),
  });
  return data.user;
}
