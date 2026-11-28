/**
 * SQLite-backed user store using Node 22's built-in `node:sqlite` (DatabaseSync).
 * Stores user credentials (scrypt salted hashes) and bound Steam account IDs.
 */
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';

const scrypt = promisify(scryptCb);
const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,32}$/;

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
      password_hash TEXT NOT NULL,
      steam_account_id TEXT,
      steam_id64 TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  const stmtInsert = db.prepare(`
    INSERT INTO users (username, password_hash, steam_account_id, steam_id64, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const stmtByUsername = db.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE');
  const stmtById = db.prepare('SELECT * FROM users WHERE id = ?');
  const stmtUpdateSteam = db.prepare(`
    UPDATE users SET steam_account_id = ?, steam_id64 = ?, updated_at = ? WHERE id = ?
  `);

  return {
    validateUsername(username) {
      return typeof username === 'string' && USERNAME_RE.test(username.trim());
    },

    /**
     * @param {{ username: string, password: string, steamAccountId?: string | null, steamId64?: string | null }} input
     */
    async createUser({ username, password, steamAccountId = null, steamId64 = null }) {
      const cleanName = String(username ?? '').trim();
      if (!USERNAME_RE.test(cleanName)) {
        return { ok: false, error: 'invalid_username' };
      }
      if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
        return { ok: false, error: 'invalid_password' };
      }
      if (stmtByUsername.get(cleanName)) {
        return { ok: false, error: 'username_taken' };
      }
      const now = new Date().toISOString();
      const passwordHash = await hashPassword(password);
      try {
        const info = stmtInsert.run(cleanName, passwordHash, steamAccountId, steamId64, now, now);
        return { ok: true, user: toPublicUser(stmtById.get(info.lastInsertRowid)) };
      } catch (err) {
        if (String(err?.message || '').includes('UNIQUE')) {
          return { ok: false, error: 'username_taken' };
        }
        throw err;
      }
    },

    async verifyLogin({ username, password }) {
      const cleanName = String(username ?? '').trim();
      if (!cleanName || typeof password !== 'string' || !password) {
        return { ok: false, error: 'invalid_credentials' };
      }
      const row = stmtByUsername.get(cleanName);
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

    close() {
      db.close();
    },
  };
}
