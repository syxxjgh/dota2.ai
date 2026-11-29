import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
// @ts-expect-error express has no @types/express in devDependencies
import express from 'express';
import { parseSteamId } from '../../lib/auth/steamId.js';
import { createUserStore } from '../../lib/auth/store.js';
import { createSessionManager, SESSION_COOKIE_NAME } from '../../lib/auth/session.js';
import { createAuthRouter, createRequireAuthMiddleware } from '../../lib/auth/router.js';
import { buildVerificationEmail } from '../../lib/auth/mailer.js';

describe('auth, email verification, and SteamID binding', () => {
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

  it('formats a plain 6-digit verification email template', () => {
    const mail = buildVerificationEmail({ code: '482913', purpose: 'register', lang: 'zh' });
    expect(mail.subject).toContain('482913');
    expect(mail.text).toContain('482913');
    expect(mail.html).toContain('482913');
    const mailBind = buildVerificationEmail({ code: '903112', purpose: 'bind_email', lang: 'en' });
    expect(mailBind.text).toContain('903112');
    expect(mailBind.text).toContain('bind or update your email');
  });

  it('migrates an existing users table without email column non-destructively', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dota2ai-auth-mig-'));
    const dbPath = join(dir, 'users.db');
    try {
      const legacy = new DatabaseSync(dbPath);
      legacy.exec(`
        CREATE TABLE users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          username TEXT NOT NULL UNIQUE COLLATE NOCASE,
          password_hash TEXT NOT NULL,
          steam_account_id TEXT,
          steam_id64 TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
      legacy.prepare(`
        INSERT INTO users (username, password_hash, steam_account_id, steam_id64, created_at, updated_at)
        VALUES ('olduser', 'salt:hash', '111222', '76561197960376950', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')
      `).run();
      legacy.close();

      const store = createUserStore(dbPath);
      const user = store.getUserById(1);
      expect(user?.username).toBe('olduser');
      expect(user?.email).toBeNull();
      expect(user?.steamAccountId).toBe('111222');

      const bound = store.bindEmail(1, 'OldUser@Example.com');
      expect(bound.ok).toBe(true);
      if (bound.ok) expect(bound.user?.email).toBe('olduser@example.com');
      store.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('registers, logs in by username or email, handles 6-digit codes, and binds SteamID', async () => {
    const store = createUserStore(':memory:');
    try {
      const issued = store.issueEmailCode({ email: 'Troll@Example.com', purpose: 'register', nowMs: 1_000_000 });
      expect(issued.ok).toBe(true);
      if (!issued.ok || !issued.code) return;
      expect(issued.code).toMatch(/^\d{6}$/);

      // Cooldown prevents immediate resend
      const cool = store.issueEmailCode({ email: 'troll@example.com', purpose: 'register', nowMs: 1_010_000 });
      expect(cool.ok).toBe(false);
      if (!cool.ok) expect(cool.error).toBe('code_cooldown');

      // Wrong code rejected without consuming
      const badCode = store.verifyAndConsumeEmailCode({ email: 'troll@example.com', purpose: 'register', code: '000000', nowMs: 1_020_000 });
      expect(badCode).toEqual({ ok: false, error: 'invalid_code' });

      // Valid code succeeds and is single-use
      const goodCode = store.verifyAndConsumeEmailCode({ email: 'troll@example.com', purpose: 'register', code: issued.code, nowMs: 1_020_000 });
      expect(goodCode).toEqual({ ok: true });
      const reuseCode = store.verifyAndConsumeEmailCode({ email: 'troll@example.com', purpose: 'register', code: issued.code, nowMs: 1_025_000 });
      expect(reuseCode).toEqual({ ok: false, error: 'invalid_code' });

      const reg = await store.createUser({
        username: 'TrollMain',
        email: 'troll@example.com',
        password: 'secret123',
        steamAccountId: '123456789',
        steamId64: '76561198083722517',
      });
      expect(reg.ok).toBe(true);
      if (!reg.ok || !reg.user) return;
      expect(reg.user.email).toBe('troll@example.com');

      const loginByEmail = await store.verifyLogin({ username: 'TROLL@EXAMPLE.COM', password: 'secret123' });
      expect(loginByEmail.ok).toBe(true);

      const dupEmail = await store.createUser({ username: 'AnotherUser', email: 'troll@example.com', password: 'secret123' });
      expect(dupEmail).toEqual({ ok: false, error: 'email_taken' });

      const rebound = store.bindSteam(reg.user.id, { steamAccountId: '987654321', steamId64: '76561198947810049' });
      expect(rebound?.steamAccountId).toBe('987654321');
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

  it('serves send-code, email-verified register, login by email, and PUT /api/auth/email over HTTP', async () => {
    const store = createUserStore(':memory:');
    const sessions = createSessionManager({ secret: '0123456789abcdef0123456789abcdef' });
    const sentEmails: { to: string; code: string; purpose: string }[] = [];
    const mailer = {
      configured: true,
      async sendVerificationCode({ to, code, purpose }: { to: string; code: string; purpose: string }) {
        sentEmails.push({ to, code, purpose });
      },
    };
    const app = express();
    app.use(express.json());
    app.use(createAuthRouter({ store, sessions, mailer }));

    const server = await new Promise<import('node:http').Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as import('node:net').AddressInfo;
    const base = `http://127.0.0.1:${addr.port}`;

    try {
      const sendRes = await fetch(`${base}/api/auth/send-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'player@syxxjgh.cn', purpose: 'register', lang: 'zh' }),
      });
      expect(sendRes.status).toBe(200);
      expect(sentEmails).toHaveLength(1);
      expect(sentEmails[0].code).toMatch(/^\d{6}$/);

      // Cooldown returns 429
      const sendAgain = await fetch(`${base}/api/auth/send-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'player@syxxjgh.cn', purpose: 'register' }),
      });
      expect(sendAgain.status).toBe(429);

      // Register requires valid code
      const regRes = await fetch(`${base}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'syxxjgh',
          email: 'player@syxxjgh.cn',
          code: sentEmails[0].code,
          password: 'password123',
          steamId: '123456789',
        }),
      });
      expect(regRes.status).toBe(201);
      const setCookie = regRes.headers.get('set-cookie') || '';
      expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
      const cookie = setCookie.split(';')[0];

      const meRes = await fetch(`${base}/api/auth/me`, { headers: { Cookie: cookie } });
      const meJson = await meRes.json();
      expect(meJson.emailConfigured).toBe(true);
      expect(meJson.user.email).toBe('player@syxxjgh.cn');
      expect(meJson.user.steamAccountId).toBe('123456789');

      // Bind new email with verification code
      const sendBindRes = await fetch(`${base}/api/auth/send-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ email: 'new@syxxjgh.cn', purpose: 'bind_email' }),
      });
      expect(sendBindRes.status).toBe(200);
      expect(sentEmails).toHaveLength(2);

      const bindEmailRes = await fetch(`${base}/api/auth/email`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ email: 'new@syxxjgh.cn', code: sentEmails[1].code }),
      });
      expect(bindEmailRes.status).toBe(200);
      const bindEmailJson = await bindEmailRes.json();
      expect(bindEmailJson.user.email).toBe('new@syxxjgh.cn');

      // Login using updated email
      const loginRes = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'new@syxxjgh.cn', password: 'password123' }),
      });
      expect(loginRes.status).toBe(200);
    } finally {
      server.close();
      store.close();
    }
  });

  it('enforces authRequired gate on /api/* while keeping /api/auth/*, /api/health, and /mcp open', async () => {
    const store = createUserStore(':memory:');
    const sessions = createSessionManager({ secret: '0123456789abcdef0123456789abcdef' });
    const sentEmails: { to: string; code: string }[] = [];
    const mailer = {
      configured: true,
      async sendVerificationCode({ to, code }: { to: string; code: string }) {
        sentEmails.push({ to, code });
      },
    };
    const app = express();
    app.use(express.json());
    app.get('/api/health', (_req: unknown, res: { json: (v: unknown) => void }) => res.json({ status: 'ok' }));
    app.use(createAuthRouter({ store, sessions, mailer, authRequired: true }));
    app.use(createRequireAuthMiddleware({ store, sessions, enabled: true }));
    app.get('/api/protected', (req: { authUser?: { username: string } }, res: { json: (v: unknown) => void }) => {
      res.json({ ok: true, user: req.authUser?.username ?? null });
    });
    app.post('/mcp', (_req: unknown, res: { json: (v: unknown) => void }) => res.json({ jsonrpc: '2.0', result: { ok: true } }));

    const server = await new Promise<import('node:http').Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as import('node:net').AddressInfo;
    const base = `http://127.0.0.1:${addr.port}`;

    try {
      const meRes = await fetch(`${base}/api/auth/me`);
      expect(meRes.status).toBe(200);
      const meJson = await meRes.json();
      expect(meJson).toEqual({ user: null, emailConfigured: true, authRequired: true });

      const healthRes = await fetch(`${base}/api/health`);
      expect(healthRes.status).toBe(200);

      const mcpRes = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      expect(mcpRes.status).toBe(200);

      const unauthRes = await fetch(`${base}/api/protected`);
      expect(unauthRes.status).toBe(401);
      expect(await unauthRes.json()).toEqual({ code: 'auth_required', error: 'Login required' });

      await fetch(`${base}/api/auth/send-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'gate@syxxjgh.cn', purpose: 'register' }),
      });
      const regRes = await fetch(`${base}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'gateuser',
          email: 'gate@syxxjgh.cn',
          code: sentEmails[0].code,
          password: 'password123',
        }),
      });
      expect(regRes.status).toBe(201);
      const cookie = (regRes.headers.get('set-cookie') || '').split(';')[0];

      const authedRes = await fetch(`${base}/api/protected`, { headers: { Cookie: cookie } });
      expect(authedRes.status).toBe(200);
      expect(await authedRes.json()).toEqual({ ok: true, user: 'gateuser' });
    } finally {
      server.close();
      store.close();
    }
  });
});
