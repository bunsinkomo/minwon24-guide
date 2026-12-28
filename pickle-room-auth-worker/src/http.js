// HTTP helpers: response construction, security headers, CORS, Origin/Referer CSRF checks,
// Content-Type validation, size-limited JSON body parsing, cookie helpers.

import { FIXED } from './config.js';
import { sha256Hex } from './crypto.js';
import { audit } from './audit.js';

const byteLength = (s) => new TextEncoder().encode(s).length;

export const JSON_CSP = "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
export const HTML_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

export const SECURITY_HEADERS = Object.freeze({
  'Cache-Control': 'no-store',
  'Pragma': 'no-cache',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Strict-Transport-Security': 'max-age=31536000',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
});

export function json(data, status = 200, extraHeaders = {}) {
  const headers = new Headers(extraHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(data), { status, headers });
}

export function text(body, status = 200, contentType = 'text/plain; charset=utf-8', extraHeaders = {}) {
  const headers = new Headers(extraHeaders);
  headers.set('Content-Type', contentType);
  return new Response(body, { status, headers });
}

// Applies mandatory security headers + CORS headers for whitelisted origins to every response.
export function decorateResponse(res, { corsOrigin, csp } = {}) {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(k)) headers.set(k, v);
  }
  if (!headers.has('Content-Security-Policy')) headers.set('Content-Security-Policy', csp || JSON_CSP);
  if (corsOrigin) {
    headers.set('Access-Control-Allow-Origin', corsOrigin);
    headers.set('Access-Control-Allow-Credentials', 'true');
    const vary = headers.get('Vary');
    if (!vary) headers.set('Vary', 'Origin');
    else if (!/\bOrigin\b/i.test(vary)) headers.set('Vary', vary + ', Origin');
  }
  const nullBody = res.status === 204 || res.status === 304 || res.status === 101;
  return new Response(nullBody ? null : res.body, { status: res.status, statusText: res.statusText, headers });
}

export function contentTypeIsJson(req) {
  const ct = req.headers.get('Content-Type') || '';
  return /^application\/json\s*(;.*)?$/i.test(ct.trim());
}

export function validIsoOrNull(v) {
  if (typeof v !== 'string') return null;
  const t = Date.parse(v);
  if (!Number.isFinite(t)) return null;
  return new Date(t).toISOString();
}

// Reads a JSON body with a hard byte cap. Returns { ok, value, status }.
export async function readJsonBody(req, maxBytes) {
  const cl = req.headers.get('Content-Length');
  if (cl !== null) {
    const n = Number(cl);
    if (!Number.isFinite(n) || n < 0 || n > maxBytes) return { ok: false, status: 413 };
  }
  let raw;
  try {
    raw = await req.text();
  } catch (_) {
    return { ok: false, status: 400 };
  }
  if (typeof raw !== 'string') return { ok: false, status: 400 };
  if (byteLength(raw) > maxBytes) return { ok: false, status: 413 };
  if (raw.trim() === '') return { ok: false, status: 400 };
  try {
    const value = JSON.parse(raw);
    return { ok: true, value };
  } catch (_) {
    return { ok: false, status: 400 };
  }
}

// ---- CSRF: Origin / Referer validation -----------------------------------------------------
// Strict mode (state-changing requests: redeem, logout, POST comment):
//   - Origin header must be present and whitelisted, OR (when Origin is missing) Referer origin must be whitelisted.
//   - `Origin: null` and disallowed origins are rejected even when a valid Referer is also present.
// Optional mode (session-authenticated GETs): if Origin/Referer is present it must be whitelisted;
//   a non-browser request with neither header is allowed through to the session check.
export function checkStrictOrigin(req, allowed) {
  const origin = req.headers.get('Origin');
  if (origin !== null) {
    if (origin === 'null' || !allowed.has(origin)) return { ok: false, reason: 'bad_origin' };
    return { ok: true, origin };
  }
  const referer = req.headers.get('Referer');
  if (referer) {
    try {
      const o = new URL(referer).origin;
      if (allowed.has(o)) return { ok: true, origin: o };
      return { ok: false, reason: 'bad_referer' };
    } catch (_) {
      return { ok: false, reason: 'bad_referer' };
    }
  }
  return { ok: false, reason: 'missing_origin' };
}

export function checkOptionalOrigin(req, allowed) {
  const origin = req.headers.get('Origin');
  if (origin !== null) {
    if (origin === 'null' || !allowed.has(origin)) return { ok: false, reason: 'bad_origin' };
    return { ok: true, origin };
  }
  const referer = req.headers.get('Referer');
  if (referer) {
    try {
      const o = new URL(referer).origin;
      if (allowed.has(o)) return { ok: true, origin: o };
      return { ok: false, reason: 'bad_referer' };
    } catch (_) {
      return { ok: false, reason: 'bad_referer' };
    }
  }
  return { ok: true, origin: null };
}

// ---- Cookies --------------------------------------------------------------------------------
export function parseCookie(header, name) {
  if (typeof header !== 'string' || !header) return '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return part.slice(idx + 1).trim();
  }
  return '';
}

export function buildSessionCookie(token, maxAge) {
  return `${FIXED.COOKIE_NAME}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}

export function buildClearCookie() {
  return `${FIXED.COOKIE_NAME}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
}

// ---- Client IP + hashing ---------------------------------------------------------------------
export function clientIp(req) {
  const cf = req.headers.get('CF-Connecting-IP');
  const v = typeof cf === 'string' ? cf.trim() : '';
  // CF-Connecting-IP is set by Cloudflare's edge and overwrites any client-supplied value.
  // Never trust X-Forwarded-For here.
  if (v && v.length <= 64 && /^[0-9a-fA-F:.]+$/.test(v)) return v;
  return '0.0.0.0';
}

export function ipHashSalt(env) {
  const s = env && typeof env.IP_HASH_SALT === 'string' && env.IP_HASH_SALT.length >= 8
    ? env.IP_HASH_SALT
    : 'pickle-room-auth-worker-v1';
  return s;
}

export async function hashIp(env, ip) {
  return sha256Hex(`${ip}|${ipHashSalt(env)}`);
}

// Audit helper bound to a request (only IP hash is ever logged — never the raw IP).
export async function auditRequest(env, req, action, fields = {}) {
  const ipHash = await hashIp(env, clientIp(req));
  audit(env, action, { ...fields, ip_hash: ipHash });
  return ipHash;
}
