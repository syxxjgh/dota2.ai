export interface AuthUser {
  id: number;
  username: string;
  steamAccountId: string | null;
  steamId64: string | null;
  createdAt: string;
  updatedAt: string;
}

export class AuthApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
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
    throw new AuthApiError(res.status, String(data?.code || 'error'), String(data?.error || 'Request failed'));
  }
  return data as T;
}

export async function fetchMe(): Promise<AuthUser | null> {
  const data = await requestJson<{ user: AuthUser | null }>('/api/auth/me');
  return data.user ?? null;
}

export async function registerUser(input: { username: string; password: string; steamId?: string }): Promise<AuthUser> {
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

export async function bindSteamId(steamId: string | null): Promise<AuthUser> {
  const data = await requestJson<{ user: AuthUser }>('/api/auth/steam', {
    method: 'PUT',
    body: JSON.stringify({ steamId: steamId ?? '' }),
  });
  return data.user;
}
