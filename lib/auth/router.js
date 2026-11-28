/**
 * HTTP routes for user registration, login, logout, and SteamID binding.
 */
import express from 'express';
import { asyncHandler } from '../asyncHandler.js';
import { parseSteamId } from './steamId.js';
import { parseCookies, SESSION_COOKIE_NAME } from './session.js';

/**
 * @param {{
 *   store: ReturnType<import('./store.js').createUserStore>,
 *   sessions: ReturnType<import('./session.js').createSessionManager>,
 *   guard?: (req: object) => { ok: true } | { ok: false, status: number, errorEn: string },
 * }} deps
 */
export function createAuthRouter({ store, sessions, guard }) {
  const router = express.Router();

  function currentUserId(req) {
    const cookies = parseCookies(req.headers?.cookie);
    return sessions.verify(cookies[SESSION_COOKIE_NAME]);
  }

  function checkGuard(req, res) {
    if (!guard) return true;
    const g = guard(req);
    if (!g.ok) {
      res.status(g.status).json({ code: 'forbidden', error: g.errorEn || 'Forbidden' });
      return false;
    }
    return true;
  }

  router.get('/api/auth/me', (req, res) => {
    res.set('Cache-Control', 'no-store');
    const uid = currentUserId(req);
    const user = uid ? store.getUserById(uid) : null;
    res.json({ user });
  });

  router.post('/api/auth/register', asyncHandler(async (req, res) => {
    if (!checkGuard(req, res)) return;
    const { username, password, steamId } = req.body ?? {};
    let steamAccountId = null;
    let steamId64 = null;
    if (steamId != null && String(steamId).trim() !== '') {
      const parsed = parseSteamId(steamId);
      if (!parsed.ok) {
        return res.status(400).json({
          code: parsed.reason === 'vanity' ? 'steam_vanity_unsupported' : 'invalid_steam_id',
          error: parsed.reason === 'vanity'
            ? 'Custom Steam vanity URLs cannot be resolved; use friend code or SteamID64'
            : 'Invalid Steam ID or friend code',
        });
      }
      steamAccountId = parsed.accountId;
      steamId64 = parsed.steamId64;
    }

    const created = await store.createUser({ username, password, steamAccountId, steamId64 });
    if (!created.ok) {
      const status = created.error === 'username_taken' ? 409 : 400;
      const msg = created.error === 'username_taken'
        ? 'Username already exists'
        : created.error === 'invalid_username'
          ? 'Username must be 3–32 characters (letters, numbers, _ . -)'
          : 'Password must be 6–128 characters';
      return res.status(status).json({ code: created.error, error: msg });
    }

    const token = sessions.issue(created.user.id);
    res.cookie(SESSION_COOKIE_NAME, token, sessions.cookieOptions(req));
    return res.status(201).json({ user: created.user });
  }));

  router.post('/api/auth/login', asyncHandler(async (req, res) => {
    if (!checkGuard(req, res)) return;
    const { username, password } = req.body ?? {};
    const verified = await store.verifyLogin({ username, password });
    if (!verified.ok) {
      return res.status(401).json({ code: 'invalid_credentials', error: 'Invalid username or password' });
    }
    const token = sessions.issue(verified.user.id);
    res.cookie(SESSION_COOKIE_NAME, token, sessions.cookieOptions(req));
    return res.json({ user: verified.user });
  }));

  router.post('/api/auth/logout', (req, res) => {
    const opts = sessions.cookieOptions(req);
    delete opts.maxAge;
    res.clearCookie(SESSION_COOKIE_NAME, opts);
    return res.json({ ok: true });
  });

  router.put('/api/auth/steam', (req, res) => {
    const uid = currentUserId(req);
    const existing = uid ? store.getUserById(uid) : null;
    if (!existing) {
      return res.status(401).json({ code: 'unauthorized', error: 'Login required' });
    }
    const raw = req.body?.steamId;
    if (raw == null || String(raw).trim() === '') {
      const user = store.bindSteam(uid, { steamAccountId: null, steamId64: null });
      return res.json({ user });
    }
    const parsed = parseSteamId(raw);
    if (!parsed.ok) {
      return res.status(400).json({
        code: parsed.reason === 'vanity' ? 'steam_vanity_unsupported' : 'invalid_steam_id',
        error: parsed.reason === 'vanity'
          ? 'Custom Steam vanity URLs cannot be resolved; use friend code or SteamID64'
          : 'Invalid Steam ID or friend code',
      });
    }
    const user = store.bindSteam(uid, { steamAccountId: parsed.accountId, steamId64: parsed.steamId64 });
    return res.json({ user });
  });

  return router;
}
