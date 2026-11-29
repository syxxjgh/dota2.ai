/**
 * SQLite-backed user store using Node 22's built-in `node:sqlite` (DatabaseSync).
 * Stores user credentials (scrypt salted hashes), bound Steam account IDs, emails, and 6-digit email codes.
 */
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHash, randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';

const scrypt = promisify(scryptCb);
const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,32}$/;
const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

export function normalizeEmail(raw) {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toLowerCase();
  if (!clean || clean.length > 254 || !EMAIL_RE.test(clean)) return null;
  return clean;
}

function hashEmailCode(email, purpose, code) {
  return createHash('sha256').update(`${email}:${purpose}:${code}`).digest('hex');
}

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await scrypt(password, salt, 64);
  return `${salt}:${Buffer.from(key).toString('hex')}`;
}

async function verifyPassword(password, stored) {
  const [salt, hex] = String(stored || '').split(':');
  if (!salt || !hex) return false;
  const expected = Buffer.from(hex, 'hex');
  const actual = Buffer.from(await scrypt(password, salt, expected.length));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function toPublicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    email: row.email || null,
    steamAccountId: row.steam_account_id || null,
    steamId64: row.steam_id64 || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * @param {string} dbPath SQLite file path (or ':memory:' for tests)
 */
export function createUserStore(dbPath) {
  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      email TEXT,
      password_hash TEXT NOT NULL,
      steam_account_id TEXT,
      steam_id64 TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  const cols = db.prepare('PRAGMA table_info(users)').all();
  if (!cols.some((c) => c.name === 'email')) {
    db.exec('ALTER TABLE users ADD COLUMN email TEXT;');
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unique ON users(email COLLATE NOCASE) WHERE email IS NOT NULL;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS email_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL COLLATE NOCASE,
      purpose TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      used_at INTEGER,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_email_codes_lookup ON email_codes(email COLLATE NOCASE, purpose, created_at DESC);
  `);

  const stmtInsert = db.prepare(`
    INSERT INTO users (username, email, password_hash, steam_account_id, steam_id64, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const stmtByUsername = db.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE');
  const stmtByLogin = db.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE');
  const stmtByEmail = db.prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE');
  const stmtById = db.prepare('SELECT * FROM users WHERE id = ?');
  const stmtUpdateSteam = db.prepare(`
    UPDATE users SET steam_account_id = ?, steam_id64 = ?, updated_at = ? WHERE id = ?
  `);
  const stmtUpdateEmail = db.prepare(`
    UPDATE users SET email = ?, updated_at = ? WHERE id = ?
  `);

  const stmtLatestCode = db.prepare(`
    SELECT * FROM email_codes
    WHERE email = ? COLLATE NOCASE AND purpose = ? AND used_at IS NULL
    ORDER BY id DESC LIMIT 1
  `);
  const stmtLatestIssued = db.prepare(`
    SELECT created_at FROM email_codes
    WHERE email = ? COLLATE NOCASE AND purpose = ?
    ORDER BY id DESC LIMIT 1
  `);
  const stmtInsertCode = db.prepare(`
    INSERT INTO email_codes (email, purpose, code_hash, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  const stmtDeleteCode = db.prepare('DELETE FROM email_codes WHERE id = ?');
  const stmtMarkCodeUsed = db.prepare('UPDATE email_codes SET used_at = ? WHERE id = ?');
  const stmtBumpCodeAttempts = db.prepare('UPDATE email_codes SET attempts = attempts + 1 WHERE id = ?');

  return {
    validateUsername(username) {
      return typeof username === 'string' && USERNAME_RE.test(username.trim());
    },

    isUsernameTaken(username) {
      const cleanName = String(username ?? '').trim();
      if (!cleanName) return false;
      return Boolean(stmtByUsername.get(cleanName));
    },

    /**
     * @param {string} email
     * @param {number | null} [excludeUserId]
     */
    isEmailTaken(email, excludeUserId = null) {
      const cleanEmail = normalizeEmail(email);
      if (!cleanEmail) return false;
      const existing = stmtByEmail.get(cleanEmail);
      if (!existing) return false;
      return excludeUserId == null ? true : existing.id !== excludeUserId;
    },

    /**
     * @param {{ username: string, email?: string | null, password: string, steamAccountId?: string | null, steamId64?: string | null }} input
     */
    async createUser({ username, email = null, password, steamAccountId = null, steamId64 = null }) {
      const cleanName = String(username ?? '').trim();
      if (!USERNAME_RE.test(cleanName)) {
        return { ok: false, error: 'invalid_username' };
      }
      let cleanEmail = null;
      if (email != null && String(email).trim() !== '') {
        cleanEmail = normalizeEmail(email);
        if (!cleanEmail) return { ok: false, error: 'invalid_email' };
      }
      if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
        return { ok: false, error: 'invalid_password' };
      }
      if (stmtByUsername.get(cleanName)) {
        return { ok: false, error: 'username_taken' };
      }
      if (cleanEmail && stmtByEmail.get(cleanEmail)) {
        return { ok: false, error: 'email_taken' };
      }
      const now = new Date().toISOString();
      const passwordHash = await hashPassword(password);
      try {
        const info = stmtInsert.run(cleanName, cleanEmail, passwordHash, steamAccountId, steamId64, now, now);
        return { ok: true, user: toPublicUser(stmtById.get(info.lastInsertRowid)) };
      } catch (err) {
        const msg = String(err?.message || '');
        if (msg.includes('UNIQUE')) {
          if (msg.includes('email')) return { ok: false, error: 'email_taken' };
          return { ok: false, error: 'username_taken' };
        }
        throw err;
      }
    },

    async verifyLogin({ username, password }) {
      const cleanLogin = String(username ?? '').trim();
      if (!cleanLogin || typeof password !== 'string' || !password) {
        return { ok: false, error: 'invalid_credentials' };
      }
      const row = stmtByLogin.get(cleanLogin, cleanLogin);
      if (!row || !(await verifyPassword(password, row.password_hash))) {
        return { ok: false, error: 'invalid_credentials' };
      }
      return { ok: true, user: toPublicUser(row) };
    },

    getUserById(id) {
      if (!Number.isInteger(id) || id <= 0) return null;
      return toPublicUser(stmtById.get(id));
    },

    /**
     * @param {number} userId
     * @param {{ steamAccountId?: string | null, steamId64?: string | null }} input
     */
    bindSteam(userId, { steamAccountId = null, steamId64 = null }) {
      const now = new Date().toISOString();
      stmtUpdateSteam.run(steamAccountId, steamId64, now, userId);
      return toPublicUser(stmtById.get(userId));
    },

    /**
     * @param {number} userId
     * @param {string} email
     */
    bindEmail(userId, email) {
      const cleanEmail = normalizeEmail(email);
      if (!cleanEmail) return { ok: false, error: 'invalid_email' };
      const existing = stmtByEmail.get(cleanEmail);
      if (existing && existing.id !== userId) {
        return { ok: false, error: 'email_taken' };
      }
      const now = new Date().toISOString();
      try {
        stmtUpdateEmail.run(cleanEmail, now, userId);
        return { ok: true, user: toPublicUser(stmtById.get(userId)) };
      } catch (err) {
        if (String(err?.message || '').includes('UNIQUE')) {
          return { ok: false, error: 'email_taken' };
        }
        throw err;
      }
    },

    /**
     * @param {{ email: string, purpose: 'register' | 'bind_email', ttlMs?: number, cooldownMs?: number, nowMs?: number }} o
     */
    issueEmailCode({ email, purpose, ttlMs = 600_000, cooldownMs = 60_000, nowMs = Date.now() }) {
      const cleanEmail = normalizeEmail(email);
      if (!cleanEmail) return { ok: false, error: 'invalid_email' };
      const prev = stmtLatestIssued.get(cleanEmail, purpose);
      if (prev && nowMs - prev.created_at < cooldownMs) {
        const retryAfterSec = Math.max(1, Math.ceil((cooldownMs - (nowMs - prev.created_at)) / 1000));
        return { ok: false, error: 'code_cooldown', retryAfterSec };
      }
      const code = String(randomInt(100000, 1000000));
      const codeHash = hashEmailCode(cleanEmail, purpose, code);
      const info = stmtInsertCode.run(cleanEmail, purpose, codeHash, nowMs + ttlMs, nowMs);
      return {
        ok: true,
        id: Number(info.lastInsertRowid),
        email: cleanEmail,
        code,
        expiresInSec: Math.round(ttlMs / 1000),
      };
    },

    deleteEmailCode(id) {
      if (Number.isInteger(id) && id > 0) {
        stmtDeleteCode.run(id);
      }
    },

    /**
     * @param {{ email: string, purpose: 'register' | 'bind_email', code: string, nowMs?: number, maxAttempts?: number }} o
     */
    verifyAndConsumeEmailCode({ email, purpose, code, nowMs = Date.now(), maxAttempts = 5 }) {
      const cleanEmail = normalizeEmail(email);
      const cleanCode = String(code ?? '').trim();
      if (!cleanEmail || !/^\d{6}$/.test(cleanCode)) {
        return { ok: false, error: 'invalid_code' };
      }
      const row = stmtLatestCode.get(cleanEmail, purpose);
      if (!row) return { ok: false, error: 'invalid_code' };
      if (row.expires_at <= nowMs) return { ok: false, error: 'code_expired' };
      if (row.attempts >= maxAttempts) return { ok: false, error: 'code_too_many_attempts' };

      const expected = Buffer.from(row.code_hash, 'hex');
      const actual = Buffer.from(hashEmailCode(cleanEmail, purpose, cleanCode), 'hex');
      if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
        stmtBumpCodeAttempts.run(row.id);
        return { ok: false, error: 'invalid_code' };
      }
      stmtMarkCodeUsed.run(nowMs, row.id);
      return { ok: true };
    },

    close() {
      db.close();
    },
  };
}
