// Fixed, non-negotiable security constants for pickle-room-auth-worker.
// Anything that changes the security posture (OTP length/TTL, session TTL, cookie name)
// is intentionally NOT configurable from the request or from environment variables.

export const FIXED = Object.freeze({
  GITHUB_OWNER: 'bunsinkomo',
  GITHUB_REPO: 'pickle-chat',
  ISSUE_NUMBER: 3,
  STATUS_PATH: 'status.json',

  OTP_LENGTH: 8,                 // single source of truth (crypto.js reads FIXED.OTP_LENGTH)
  OTP_TTL_SECONDS: 300,          // 5 minutes
  OTP_USED_TOMBSTONE_SECONDS: 600,
  OTP_CLAIM_SECONDS: 60,

  SESSION_TTL_SECONDS: 7200,     // 2 hours, fixed (no sliding extension)
  COOKIE_NAME: '__Host-pickle_session',

  IP_MAX_FAILS: 5,               // failed redeems per IP per window
  IP_WINDOW_SECONDS: 600,        // 10 minutes
  GLOBAL_MAX_FAILS: 50,          // failed redeems globally per window
  GLOBAL_WINDOW_SECONDS: 600,
  ADMIN_MAX_FAILS: 20,           // failed ADMIN_SECRET attempts per IP per window

  MAX_COMMENT_LENGTH: 65000,     // GitHub comment limit is 65,536
  MAX_JSON_BODY_BYTES: 256 * 1024, // 65,536-char GitHub comment (incl. 3-byte Korean) fits comfortably
  MAX_AUTH_BODY_BYTES: 2048,
  STATUS_MAX_BYTES: 512 * 1024,
});

export const DEFAULT_ALLOWED_ORIGINS = Object.freeze([
  'https://bykosh.com',
  'https://www.bykosh.com',
]);

export const API_BASE = 'https://api.github.com';

export function intVar(env, name, fallback) {
  const raw = env && env[name];
  if (raw === undefined || raw === null || raw === '') return fallback;
  const n = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return n;
}

export function nowMs(env) {
  if (env && typeof env._now === 'function') return env._now();
  if (env && typeof env._now === 'number') return env._now;
  return Date.now();
}

// Allowed browser origins: explicit whitelist from env + the worker's own origin
// (same-origin pages served by this Worker such as the built-in / gateway page).
export function allowedOrigins(env, requestUrl) {
  const set = new Set(DEFAULT_ALLOWED_ORIGINS);
  const raw = env && typeof env.ALLOWED_ORIGINS === 'string' ? env.ALLOWED_ORIGINS : '';
  for (const part of raw.split(',')) {
    const v = part.trim().replace(/\/+$/, '');
    if (!v) continue;
    // Only https origins (or localhost for local dev/tests) may be whitelisted.
    if (/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(v) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(v)) {
      set.add(v);
    }
  }
  try {
    if (requestUrl) set.add(new URL(requestUrl).origin);
  } catch (_) { /* ignore */ }
  return set;
}

// Minimum length of the required IP_HASH_SALT secret. There is NO built-in fallback salt:
// an unset/blank/short salt makes the Worker fail closed (503 service_unavailable).
export const IP_HASH_SALT_MIN_LENGTH = 8;

export function rateLimits(env) {
  return {
    ipMax: intVar(env, 'IP_MAX_FAILS', FIXED.IP_MAX_FAILS),
    ipWindow: intVar(env, 'IP_WINDOW_SECONDS', FIXED.IP_WINDOW_SECONDS),
    globalMax: intVar(env, 'GLOBAL_MAX_FAILS', FIXED.GLOBAL_MAX_FAILS),
    globalWindow: intVar(env, 'GLOBAL_WINDOW_SECONDS', FIXED.GLOBAL_WINDOW_SECONDS),
    adminMax: intVar(env, 'ADMIN_MAX_FAILS', FIXED.ADMIN_MAX_FAILS),
  };
}
