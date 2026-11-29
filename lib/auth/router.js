/**
 * HTTP routes for user registration (with 6-digit email code), login, logout, email binding, and SteamID binding.
 */
import express from 'express';
import { asyncHandler } from '../asyncHandler.js';
import { parseSteamId } from './steamId.js';
import { parseCookies, SESSION_COOKIE_NAME } from './session.js';
import { normalizeEmail } from './store.js';

const CODE_PURPOSES = new Set(['register', 'bind_email']);

/**
 * @param {{
 *   store: ReturnType<import('./store.js').createUserStore>,
 *   sessions: ReturnType<import('./session.js').createSessionManager>,
 *   mailer?: { configured: boolean, sendVerificationCode: (o: { to: string, code: string, purpose: string, lang?: string }) => Promise<void> } | null,
 *   authRequired?: boolean,
 *   guard?: (req: object) => { ok: true } | { ok: false, status: number, errorEn: string },
 *   log?: (msg: string) => void,
 * }} deps
 */
export function createAuthRouter({ store, sessions, mailer = null, authRequired = true, guard, log = () => {} }) {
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
    res.json({
      user,
      emailConfigured: Boolean(mailer?.configured),
      authRequired: Boolean(authRequired),
    });
  });

  router.post('/api/auth/send-code', asyncHandler(async (req, res) => {
    if (!checkGuard(req, res)) return;
    const { email, purpose: rawPurpose, lang } = req.body ?? {};
    const purpose = typeof rawPurpose === 'string' && CODE_PURPOSES.has(rawPurpose) ? rawPurpose : 'register';
    const uid = currentUserId(req);
    const currentUser = uid ? store.getUserById(uid) : null;

    if (purpose === 'bind_email' && !currentUser) {
      return res.status(401).json({ code: 'unauthorized', error: 'Login required' });
    }
    if (!mailer?.configured) {
      return res.status(503).json({ code: 'mail_not_configured', error: 'Email service is not configured' });
    }

    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail) {
      return res.status(400).json({ code: 'invalid_email', error: 'Invalid email address' });
    }
    if (store.isEmailTaken(cleanEmail, purpose === 'bind_email' ? currentUser.id : null)) {
      return res.status(409).json({ code: 'email_taken', error: 'Email is already registered' });
    }

    const issued = store.issueEmailCode({ email: cleanEmail, purpose });
    if (!issued.ok) {
      if (issued.error === 'code_cooldown') {
        res.set('Retry-After', String(issued.retryAfterSec));
        return res.status(429).json({
          code: 'code_cooldown',
          retryAfterSec: issued.retryAfterSec,
          error: `Please wait ${issued.retryAfterSec}s before requesting another code`,
        });
      }
      return res.status(400).json({ code: issued.error, error: 'Failed to issue verification code' });
    }

    try {
      await mailer.sendVerificationCode({
        to: cleanEmail,
        code: issued.code,
        purpose,
        lang: lang === 'en' ? 'en' : 'zh',
      });
    } catch (err) {
      store.deleteEmailCode(issued.id);
      log(`sendVerificationCode failed (${err?.message || err?.name || 'error'})`);
      return res.status(502).json({ code: 'mail_send_failed', error: 'Failed to send verification email' });
    }

    return res.json({ ok: true, expiresInSec: issued.expiresInSec, retryAfterSec: 60 });
  }));

  router.post('/api/auth/register', asyncHandler(async (req, res) => {
    if (!checkGuard(req, res)) return;
    const { username, email, code, password, steamId } = req.body ?? {};

    if (!store.validateUsername(username)) {
      return res.status(400).json({
        code: 'invalid_username',
        error: 'Username must be 3–32 characters (letters, numbers, _ . -)',
      });
    }
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      return res.status(400).json({
        code: 'invalid_password',
        error: 'Password must be 6–128 characters',
      });
    }
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail) {
      return res.status(400).json({ code: 'invalid_email', error: 'Invalid email address' });
    }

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

    if (store.isUsernameTaken(username)) {
      return res.status(409).json({ code: 'username_taken', error: 'Username already exists' });
    }
    if (store.isEmailTaken(cleanEmail)) {
      return res.status(409).json({ code: 'email_taken', error: 'Email is already registered' });
    }

    const codeCheck = store.verifyAndConsumeEmailCode({ email: cleanEmail, purpose: 'register', code });
    if (!codeCheck.ok) {
      const msg = codeCheck.error === 'code_expired'
        ? 'Verification code expired'
        : codeCheck.error === 'code_too_many_attempts'
          ? 'Too many incorrect attempts; please request a new code'
          : 'Invalid verification code';
      return res.status(400).json({ code: codeCheck.error, error: msg });
    }

    const created = await store.createUser({ username, email: cleanEmail, password, steamAccountId, steamId64 });
    if (!created.ok) {
      const status = created.error === 'username_taken' || created.error === 'email_taken' ? 409 : 400;
      return res.status(status).json({ code: created.error, error: 'Registration failed' });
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

  router.put('/api/auth/email', (req, res) => {
    if (!checkGuard(req, res)) return;
    const uid = currentUserId(req);
    const existing = uid ? store.getUserById(uid) : null;
    if (!existing) {
      return res.status(401).json({ code: 'unauthorized', error: 'Login required' });
    }
    const { email, code } = req.body ?? {};
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail) {
      return res.status(400).json({ code: 'invalid_email', error: 'Invalid email address' });
    }
    if (store.isEmailTaken(cleanEmail, uid)) {
      return res.status(409).json({ code: 'email_taken', error: 'Email is already registered' });
    }
    const codeCheck = store.verifyAndConsumeEmailCode({ email: cleanEmail, purpose: 'bind_email', code });
    if (!codeCheck.ok) {
      const msg = codeCheck.error === 'code_expired'
        ? 'Verification code expired'
        : codeCheck.error === 'code_too_many_attempts'
          ? 'Too many incorrect attempts; please request a new code'
          : 'Invalid verification code';
      return res.status(400).json({ code: codeCheck.error, error: msg });
    }
    const bound = store.bindEmail(uid, cleanEmail);
    if (!bound.ok) {
      return res.status(bound.error === 'email_taken' ? 409 : 400).json({ code: bound.error, error: 'Failed to bind email' });
    }
    return res.json({ user: bound.user });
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

/**
 * Blocks unauthenticated requests to `/api/*` feature endpoints while keeping
 * `/api/auth/*`, `/api/health*`, and non-API routes (`/health`, `/mcp`, `/llms.txt`,
 * `/internal/agent/run`, static assets, SPA routes) accessible.
 *
 * @param {{
 *   store: ReturnType<import('./store.js').createUserStore>,
 *   sessions: ReturnType<import('./session.js').createSessionManager>,
 *   enabled?: boolean,
 * }} deps
 */
export function createRequireAuthMiddleware({ store, sessions, enabled = true }) {
  if (!enabled) {
    return (_req, _res, next) => next();
  }
  return (req, res, next) => {
    const reqPath = req.path || '';
    if (reqPath !== '/api' && !reqPath.startsWith('/api/')) {
      return next();
    }
    if (
      reqPath === '/api/health'
      || reqPath.startsWith('/api/health/')
      || reqPath === '/api/auth'
      || reqPath.startsWith('/api/auth/')
    ) {
      return next();
    }
    const cookies = parseCookies(req.headers?.cookie);
    const uid = sessions.verify(cookies[SESSION_COOKIE_NAME]);
    const user = uid ? store.getUserById(uid) : null;
    if (!user) {
      return res.status(401).json({ code: 'auth_required', error: 'Login required' });
    }
    req.authUser = user;
    return next();
  };
}
