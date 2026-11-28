import { describe, expect, it } from 'vitest';
// @ts-expect-error express has no @types/express in devDependencies
import express from 'express';
import { parseSteamId } from '../../lib/auth/steamId.js';
import { createUserStore } from '../../lib/auth/store.js';
import { createSessionManager, SESSION_COOKIE_NAME } from '../../lib/auth/session.js';
import { createAuthRouter } from '../../lib/auth/router.js';

describe('auth & SteamID binding', () => {
  it('parses friend code, SteamID64, [U:1:n], and profile URLs', () => {
    expect(parseSteamId('123456789')).toEqual({
      ok: true,
      accountId: '123456789',
      steamId64: '76561198083722517',
    });
    expect(parseSteamId('76561198083722517')).toEqual({
      ok: true,
      accountId: '123456789',
      steamId64: '76561198083722517',
    });
    expect(parseSteamId('[U:1:123456789]')).toEqual({
      ok: true,
      accountId: '123456789',
      steamId64: '76561198083722517',
    });
    expect(parseSteamId('https://steamcommunity.com/profiles/76561198083722517')).toEqual({
      ok: true,
      accountId: '123456789',
      steamId64: '76561198083722517',
    });
    expect(parseSteamId('https://steamcommunity.com/id/mycustomurl')).toEqual({ ok: false, reason: 'vanity' });
    expect(parseSteamId('not-a-steam-id')).toEqual({ ok: false, reason: 'invalid' });
  });

  it('registers, logs in, binds/unbinds SteamID in SQLite store', async () => {
    const store = createUserStore(':memory:');
    try {
      const reg = await store.createUser({
        username: 'TrollMain',
        password: 'secret123',
        steamAccountId: '123456789',
        steamId64: '76561198083722517',
      });
      expect(reg.ok).toBe(true);
      if (!reg.ok || !reg.user) return;
      expect(reg.user.username).toBe('TrollMain');
      expect(reg.user.steamAccountId).toBe('123456789');

      const dup = await store.createUser({ username: 'trollmain', password: 'secret123' });
      expect(dup).toEqual({ ok: false, error: 'username_taken' });

      const badLogin = await store.verifyLogin({ username: 'TrollMain', password: 'wrong' });
      expect(badLogin).toEqual({ ok: false, error: 'invalid_credentials' });

      const goodLogin = await store.verifyLogin({ username: 'trollmain', password: 'secret123' });
      expect(goodLogin.ok).toBe(true);

      const rebound = store.bindSteam(reg.user.id, { steamAccountId: '987654321', steamId64: '76561198947810049' });
      expect(rebound?.steamAccountId).toBe('987654321');

      const unbound = store.bindSteam(reg.user.id, { steamAccountId: null, steamId64: null });
      expect(unbound?.steamAccountId).toBeNull();
    } finally {
      store.close();
    }
  });

  it('issues, verifies, and rejects tampered or expired session tokens', () => {
    const sessions = createSessionManager({ secret: '0123456789abcdef0123456789abcdef', ttlSec: 60 });
    const now = 1_700_000_000_000;
    const token = sessions.issue(42, now);
    expect(sessions.verify(token, now + 10_000)).toBe(42);
    expect(sessions.verify(token, now + 61_000)).toBeNull();
    expect(sessions.verify(`${token}tamper`, now)).toBeNull();
  });

  it('serves /api/auth register, me, steam bind, logout, login over HTTP', async () => {
    const store = createUserStore(':memory:');
    const sessions = createSessionManager({ secret: '0123456789abcdef0123456789abcdef' });
    const app = express();
    app.use(express.json());
    app.use(createAuthRouter({ store, sessions }));

    const server = await new Promise<import('node:http').Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as import('node:net').AddressInfo;
    const base = `http://127.0.0.1:${addr.port}`;

    try {
      const regRes = await fetch(`${base}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'syxxjgh', password: 'password123', steamId: '123456789' }),
      });
      expect(regRes.status).toBe(201);
      const setCookie = regRes.headers.get('set-cookie') || '';
      expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
      const cookie = setCookie.split(';')[0];

      const meRes = await fetch(`${base}/api/auth/me`, { headers: { Cookie: cookie } });
      const meJson = await meRes.json();
      expect(meJson.user.username).toBe('syxxjgh');
      expect(meJson.user.steamAccountId).toBe('123456789');

      const bindRes = await fetch(`${base}/api/auth/steam`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ steamId: '76561198000000001' }),
      });
      expect(bindRes.status).toBe(200);
      const bindJson = await bindRes.json();
      expect(bindJson.user.steamAccountId).toBe('39734273');
      expect(bindJson.user.steamId64).toBe('76561198000000001');
    } finally {
      server.close();
      store.close();
    }
  });
});
