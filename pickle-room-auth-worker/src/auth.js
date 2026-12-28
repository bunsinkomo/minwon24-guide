// Auth endpoints: OTP issue / redeem, session check / logout, rate limiting, single-use OTP consumption.

import { FIXED, nowMs, rateLimits } from './config.js';
import {
  constantTimeEqual,
  generateOtp,
  generateSessionToken,
  isValidSessionTokenFormat,
  normalizeOtp,
  randomNonce,
  sha256Hex,
} from './crypto.js';
import {
  auditRequest,
  buildClearCookie,
  buildSessionCookie,
  checkOptionalOrigin,
  checkStrictOrigin,
  clientIp,
  contentTypeIsJson,
  hashIp,
  json,
  parseCookie,
  readJsonBody,
} from './http.js';

const GENERIC_FAIL = Object.freeze({ ok: false, error: 'unauthorized' });
const RATE_LIMITED = Object.freeze({ ok: false, error: 'rate_limited' });
const FORBIDDEN = Object.freeze({ ok: false, error: 'forbidden' });
const UNSUPPORTED = Object.freeze({ ok: false, error: 'unsupported_media_type' });

// Per-isolate mutex keyed by OTP hash. Serializes concurrent redemptions inside one Worker
// isolate so the same code cannot mint two sessions even on simultaneous requests.
const otpLocks = new Map();

async function withOtpLock(hash, fn) {
  while (otpLocks.has(hash)) {
    try { await otpLocks.get(hash); } catch (_) { /* ignore */ }
  }
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  otpLocks.set(hash, gate);
  try {
    return await fn();
  } finally {
    otpLocks.delete(hash);
    release();
  }
}

// ---- Rate-limit counters (stored in KV as JSON { count, exp }) ------------------------------
async function readCounter(kv, key, now) {
  let raw = null;
  try { raw = await kv.get(key); } catch (_) { return { count: 0, exp: 0 }; }
  if (!raw) return { count: 0, exp: 0 };
  try {
    const o = JSON.parse(raw);
    if (!o || typeof o.count !== 'number' || typeof o.exp !== 'number' || now >= o.exp) {
      return { count: 0, exp: 0 };
    }
    return { count: o.count, exp: o.exp };
  } catch (_) {
    return { count: 0, exp: 0 };
  }
}

async function bumpCounter(kv, key, now, windowSec) {
  const cur = await readCounter(kv, key, now);
  const next = { count: cur.count + 1, exp: now + windowSec * 1000 };
  await kv.put(key, JSON.stringify(next), { expirationTtl: windowSec });
  return next;
}

// ---- OTP storage & one-time consumption ------------------------------------------------------
async function consumeOtp(env, codeHash, now) {
  const kv = env.AUTH_KV;
  const otpKey = `otp:${codeHash}`;
  const usedKey = `otp_used:${codeHash}`;
  const claimKey = `otp_claim:${codeHash}`;

  return withOtpLock(codeHash, async () => {
    // 1) Tombstone check: a code that was ever consumed cannot be accepted again.
    if (await kv.get(usedKey)) return false;

    // 2) Fetch the stored hash record (we never store the plaintext code).
    const raw = await kv.get(otpKey);
    if (!raw) return false;

    let rec = null;
    try { rec = JSON.parse(raw); } catch (_) { rec = null; }
    if (!rec || typeof rec.exp !== 'number' || now >= rec.exp) {
      await kv.delete(otpKey);
      return false;
    }

    // 3) Claim marker + read-back (best-effort cross-isolate guard on KV).
    const nonce = randomNonce();
    await kv.put(claimKey, nonce, { expirationTtl: FIXED.OTP_CLAIM_SECONDS });
    const check = await kv.get(claimKey);
    if (check !== nonce) return false;

    // 4) Burn the code BEFORE the session is created: delete + tombstone.
    await kv.delete(otpKey);
    await kv.put(usedKey, '1', { expirationTtl: FIXED.OTP_USED_TOMBSTONE_SECONDS });
    return true;
  });
}

// ---- POST /auth/issue (admin only: Authorization: Bearer <ADMIN_SECRET>) ---------------------
export async function handleIssue(req, env, state) {
  // This endpoint is server-to-server only. A browser Origin/Referer is always rejected,
  // even when the bearer secret happens to be valid.
  if (req.headers.get('Origin') !== null || req.headers.get('Referer') !== null) {
    await auditRequest(env, req, 'auth_issue_denied', { reason: 'browser_origin' });
    return json(FORBIDDEN, 403);
  }
  if (!contentTypeIsJson(req)) {
    await auditRequest(env, req, 'auth_issue_denied', { reason: 'content_type' });
    return json(UNSUPPORTED, 415);
  }

  const now = nowMs(env);
  const limits = rateLimits(env);
  const ipHash = await hashIp(env, clientIp(req));
  const adminRlKey = `rl:admin:${ipHash}`;
  const adminCounter = await readCounter(env.AUTH_KV, adminRlKey, now);
  if (adminCounter.count >= limits.adminMax) {
    await auditRequest(env, req, 'auth_issue_denied', { reason: 'rate_limited' });
    return json(RATE_LIMITED, 429, { 'Retry-After': String(Math.max(1, Math.ceil((adminCounter.exp - now) / 1000))) });
  }

  const secret = typeof env.ADMIN_SECRET === 'string' ? env.ADMIN_SECRET : '';
  if (secret.length < 16) {
    await auditRequest(env, req, 'auth_issue_denied', { reason: 'misconfigured' });
    return json({ ok: false, error: 'server_misconfigured' }, 503);
  }

  const authHeader = req.headers.get('Authorization') || '';
  const match = /^Bearer\s+(.+)$/.exec(authHeader);
  const provided = match ? match[1].trim() : '';

  // Constant-time comparison (SHA-256 both sides -> fixed 32-byte XOR loop).
  const authorized = await constantTimeEqual(provided, secret);

  if (!authorized) {
    await bumpCounter(env.AUTH_KV, adminRlKey, now, limits.ipWindow);
    await auditRequest(env, req, 'auth_issue_denied', { reason: 'unauthorized' });
    return json(GENERIC_FAIL, 401, { 'WWW-Authenticate': 'Bearer' });
  }

  // Body is optional and must be an empty object when present. No caller-controlled TTL/length.
  const clHeader = req.headers.get('Content-Length');
  if (clHeader !== null && Number(clHeader) > FIXED.MAX_AUTH_BODY_BYTES) {
    return json({ ok: false, error: 'payload_too_large' }, 413);
  }
  const textBody = await req.text().catch(() => '');
  if (textBody.length > FIXED.MAX_AUTH_BODY_BYTES) {
    return json({ ok: false, error: 'payload_too_large' }, 413);
  }
  if (textBody.trim() !== '') {
    try {
      const parsed = JSON.parse(textBody);
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed) || Object.keys(parsed).length > 0) {
        return json({ ok: false, error: 'invalid_body' }, 400);
      }
    } catch (_) {
      return json({ ok: false, error: 'invalid_body' }, 400);
    }
  }

  const code = generateOtp(FIXED.OTP_LENGTH);
  const codeHash = await sha256Hex(code);
  const exp = now + FIXED.OTP_TTL_SECONDS * 1000;
  await env.AUTH_KV.put(
    `otp:${codeHash}`,
    JSON.stringify({ iat: now, exp }),
    { expirationTtl: FIXED.OTP_TTL_SECONDS },
  );

  await auditRequest(env, req, 'auth_issue_ok', {});
  // The plaintext code is returned ONCE to the authenticated admin caller and is never logged or stored.
  return json({
    ok: true,
    code,
    expires_at: new Date(exp).toISOString(),
    expires_in: FIXED.OTP_TTL_SECONDS,
  }, 200);
}

// ---- POST /auth/redeem (OTP -> session cookie) ------------------------------------------------
export async function handleRedeem(req, env, state) {
  const now = nowMs(env);
  const limits = rateLimits(env);
  const kv = env.AUTH_KV;

  const origin = checkStrictOrigin(req, state.allowed);
  if (!origin.ok) {
    await auditRequest(env, req, 'csrf_blocked', { reason: origin.reason });
    return json(FORBIDDEN, 403);
  }
  if (!contentTypeIsJson(req)) {
    await auditRequest(env, req, 'auth_redeem_denied', { reason: 'content_type' });
    return json(UNSUPPORTED, 415);
  }

  const ipHash = await hashIp(env, clientIp(req));
  const ipKey = `rl:ip:${ipHash}`;
  const [ipCounter, globalCounter] = await Promise.all([
    readCounter(kv, ipKey, now),
    readCounter(kv, 'rl:global', now),
  ]);

  const ipLocked = ipCounter.count >= limits.ipMax;
  const globalLocked = globalCounter.count >= limits.globalMax;
  if (ipLocked || globalLocked) {
    const lockExps = [];
    if (ipLocked) lockExps.push(ipCounter.exp);
    if (globalLocked) lockExps.push(globalCounter.exp);
    const retryAfter = Math.max(1, Math.ceil((Math.min(...lockExps) - now) / 1000));
    await auditRequest(env, req, 'auth_redeem_locked', {});
    return json(RATE_LIMITED, 429, { 'Retry-After': String(retryAfter) });
  }

  const fail = async (reason) => {
    await bumpCounter(kv, ipKey, now, limits.ipWindow);
    await bumpCounter(kv, 'rl:global', now, limits.globalWindow);
    await auditRequest(env, req, 'auth_redeem_fail', { reason });
    // Uniform failure: never distinguishes nonexistent / expired / malformed code.
    return json(GENERIC_FAIL, 401);
  };

  const parsed = await readJsonBody(req, FIXED.MAX_AUTH_BODY_BYTES);
  if (!parsed.ok) {
    if (parsed.status === 413) return json({ ok: false, error: 'payload_too_large' }, 413);
    return fail('invalid_body');
  }
  const body = parsed.value;
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return fail('invalid_body');
  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== 'code' || typeof body.code !== 'string') return fail('invalid_body');

  const code = normalizeOtp(body.code);
  let consumed = false;
  if (code) {
    const codeHash = await sha256Hex(code);
    consumed = await consumeOtp(env, codeHash, now);
  }
  if (!consumed) return fail(code ? 'bad_code' : 'bad_format');

  // Success: clear this IP's failure counter, mint a 32-byte session token, store ONLY its hash.
  try { await kv.delete(ipKey); } catch (_) { /* non-fatal */ }
  const token = generateSessionToken();
  const tokenHash = await sha256Hex(token);
  const exp = now + FIXED.SESSION_TTL_SECONDS * 1000;
  await kv.put(
    `sess:${tokenHash}`,
    JSON.stringify({ iat: now, exp }),
    { expirationTtl: FIXED.SESSION_TTL_SECONDS },
  );
  await auditRequest(env, req, 'auth_redeem_ok', {});
  return json({
    ok: true,
    authenticated: true,
    expires_at: new Date(exp).toISOString(),
    expires_in: FIXED.SESSION_TTL_SECONDS,
  }, 200, { 'Set-Cookie': buildSessionCookie(token, FIXED.SESSION_TTL_SECONDS) });
}

// ---- Session lookup helper (used by /auth/session and /api/*) --------------------------------
export async function requireSession(req, env) {
  const token = parseCookie(req.headers.get('Cookie'), FIXED.COOKIE_NAME);
  if (!token || !isValidSessionTokenFormat(token)) return { ok: false };
  const tokenHash = await sha256Hex(token);
  const raw = await env.AUTH_KV.get(`sess:${tokenHash}`);
  if (!raw) return { ok: false };
  let rec = null;
  try { rec = JSON.parse(raw); } catch (_) { rec = null; }
  const now = nowMs(env);
  if (!rec || typeof rec.exp !== 'number' || now >= rec.exp) {
    try { await env.AUTH_KV.delete(`sess:${tokenHash}`); } catch (_) { /* ignore */ }
    return { ok: false, expired: true };
  }
  // Fixed expiry: reading a session NEVER extends it (no KV write).
  return { ok: true, exp: rec.exp, iat: rec.iat };
}

// ---- GET /auth/session -----------------------------------------------------------------------
export async function handleSession(req, env, state) {
  const origin = checkOptionalOrigin(req, state.allowed);
  if (!origin.ok) {
    await auditRequest(env, req, 'csrf_blocked', { reason: origin.reason });
    return json(FORBIDDEN, 403);
  }
  const token = parseCookie(req.headers.get('Cookie'), FIXED.COOKIE_NAME);
  if (!token) {
    return json({ ok: true, authenticated: false }, 200);
  }
  const session = await requireSession(req, env);
  if (!session.ok) {
    await auditRequest(env, req, session.expired ? 'session_expired' : 'session_invalid', {});
    return json({ ok: true, authenticated: false }, 200, { 'Set-Cookie': buildClearCookie() });
  }
  const now = nowMs(env);
  await auditRequest(env, req, 'session_ok', {});
  return json({
    ok: true,
    authenticated: true,
    expires_at: new Date(session.exp).toISOString(),
    expires_in: Math.max(0, Math.floor((session.exp - now) / 1000)),
  }, 200);
}

// ---- POST /auth/logout -----------------------------------------------------------------------
export async function handleLogout(req, env, state) {
  const origin = checkStrictOrigin(req, state.allowed);
  if (!origin.ok) {
    await auditRequest(env, req, 'csrf_blocked', { reason: origin.reason });
    return json(FORBIDDEN, 403);
  }
  if (!contentTypeIsJson(req)) {
    await auditRequest(env, req, 'logout_denied', { reason: 'content_type' });
    return json(UNSUPPORTED, 415);
  }
  // Drain (and cap) the body.
  const raw = await req.text().catch(() => '');
  if (raw.length > FIXED.MAX_AUTH_BODY_BYTES) return json({ ok: false, error: 'payload_too_large' }, 413);

  const token = parseCookie(req.headers.get('Cookie'), FIXED.COOKIE_NAME);
  if (token && isValidSessionTokenFormat(token)) {
    const tokenHash = await sha256Hex(token);
    try { await env.AUTH_KV.delete(`sess:${tokenHash}`); } catch (_) { /* ignore */ }
  }
  await auditRequest(env, req, 'logout', {});
  return json({ ok: true, authenticated: false }, 200, { 'Set-Cookie': buildClearCookie() });
}
