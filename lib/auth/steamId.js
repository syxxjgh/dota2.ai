/**
 * Parses a Steam friend code (32-bit), SteamID64, [U:1:n], or Steam/OpenDota/Dotabuff/STRATZ
 * profile URL into canonical { accountId, steamId64 }.
 */
const STEAM64_BASE = 76561197960265728n;
const MAX_ACCOUNT = 2n ** 32n - 1n;
const PROFILE_HOSTS = ['steamcommunity.com', 'opendota.com', 'dotabuff.com', 'stratz.com'];

function fromDigits(digits) {
  if (!/^\d{1,20}$/.test(digits)) return null;
  const n = BigInt(digits);
  if (n >= 1n && n <= MAX_ACCOUNT) {
    return { accountId: n.toString(), steamId64: (n + STEAM64_BASE).toString() };
  }
  if (n > STEAM64_BASE && n - STEAM64_BASE <= MAX_ACCOUNT) {
    return { accountId: (n - STEAM64_BASE).toString(), steamId64: n.toString() };
  }
  return null;
}

/**
 * @param {unknown} input
 * @returns {{ ok: true, accountId: string, steamId64: string } | { ok: false, reason: 'invalid' | 'vanity' }}
 */
export function parseSteamId(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return { ok: false, reason: 'invalid' };
  const bare = fromDigits(raw);
  if (bare) return { ok: true, ...bare };

  const u1 = raw.match(/^\[?U:1:(\d{1,10})\]?$/i);
  if (u1) {
    const parsed = fromDigits(u1[1]);
    return parsed ? { ok: true, ...parsed } : { ok: false, reason: 'invalid' };
  }

  let url;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { ok: false, reason: 'invalid' };
  const host = url.hostname.toLowerCase();
  if (!PROFILE_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return { ok: false, reason: 'invalid' };
  if (/^\/id\/[^/]+/i.test(url.pathname) && host.endsWith('steamcommunity.com')) {
    return { ok: false, reason: 'vanity' };
  }
  const m = url.pathname.match(/^\/(?:profiles|players)\/(\d{1,20})(?=\/|$)/i);
  const parsed = m ? fromDigits(m[1]) : null;
  return parsed ? { ok: true, ...parsed } : { ok: false, reason: 'invalid' };
}
