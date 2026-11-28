/**
 * Signed HttpOnly cookie sessions using HMAC-SHA256.
 * Automatically persists a random secret beside the SQLite DB when AUTH_SESSION_SECRET is unset.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const SESSION_COOKIE_NAME = 'dota2ai_session';
const DEFAULT_TTL_SEC = 30 * 24 * 60 * 60;

export function resolveSessionSecret({ envSecret = '', secretFilePath = '' } = {}) {
  const explicit = String(envSecret || '').trim();
  if (explicit) return explicit;
  if (secretFilePath) {
    try {
      if (existsSync(secretFilePath)) {
        const saved = readFileSync(secretFilePath, 'utf8').trim();
        if (saved.length >= 32) return saved;
      }
      mkdirSync(dirname(secretFilePath), { recursive: true });
      const generated = randomBytes(32).toString('hex');
      writeFileSync(secretFilePath, `${generated}\n`, { mode: 0o600 });
      return generated;
    } catch {
      // Fall back to ephemeral in-memory secret if filesystem is read-only.
    }
  }
  return randomBytes(32).toString('hex');
}

export function parseCookies(headerValue) {
  const out = {};
  const raw = String(headerValue || '');
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function createSessionManager({ secret, ttlSec = DEFAULT_TTL_SEC }) {
  const sign = (payloadB64) => createHmac('sha256', secret).update(payloadB64).digest('base64url');

  return {
    issue(userId, nowMs = Date.now()) {
      const payload = { uid: userId, exp: Math.floor(nowMs / 1000) + ttlSec };
      const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
      return `${body}.${sign(body)}`;
    },

    verify(token, nowMs = Date.now()) {
      if (typeof token !== 'string' || !token.includes('.')) return null;
      const [body, sig] = token.split('.');
      if (!body || !sig) return null;
      const expected = sign(body);
      const a = Buffer.from(sig);
      const b = Buffer.from(expected);
      if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
      try {
        const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
        if (!Number.isInteger(parsed?.uid) || parsed.uid <= 0) return null;
        if (!Number.isFinite(parsed?.exp) || parsed.exp <= Math.floor(nowMs / 1000)) return null;
        return parsed.uid;
      } catch {
        return null;
      }
    },

    cookieOptions(req) {
      const isHttps = Boolean(req.secure || String(req.headers?.['x-forwarded-proto'] || '').toLowerCase() === 'https');
      return {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: ttlSec * 1000,
        ...(isHttps ? { secure: true } : {}),
      };
    },
  };
}
