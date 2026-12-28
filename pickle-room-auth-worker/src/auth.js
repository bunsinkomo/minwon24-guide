// Auth endpoints: OTP issue / redeem, session check / logout.
//
// Concurrency model (QA Medium 1 + Medium 2):
//   • Rate limits use atomic RESERVATION: a slot is reserved BEFORE the OTP / ADMIN_SECRET is
//     evaluated (storeReserveRedeem / storeReserveAdmin). A failed attempt keeps its slot; a
//     successful or cancelled attempt refunds it. Parallel wrong guesses can therefore never
//     exceed the limit — exactly `max` get 401 and the rest get 429.
//   • OTP single-use and rate-limit state live in the AuthCoordinator Durable Object when the
//     AUTH_COORDINATOR binding is present (single-writer, strongly consistent, atomic across
//     isolates/colos). Without the binding, a per-isolate keyed mutex serializes KV access
//     (best effort — see store.js / README §10).

import { FIXED, nowMs, rateLimits } from './config.js';
import {
  constantTimeEqual,
  generateOtp,
  generateSessionToken,
  isValidSessionTokenFormat,
  normalizeOtp,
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
  readRawCapped,
} from './http.js';
import {
  storeConsumeOtp,
  storeIssueOtp,
  storeReleaseAdmin,
  storeReleaseRedeem,
  storeReserveAdmin,
  storeReserveRedeem,
} from './store.js';

const GENERIC_FAIL = Object.freeze({ ok: false, error: 'unauthorized' });
const RATE_LIMITED = Object.freeze({ ok: false, error: 'rate_limited' });
const FORBIDDEN = Object.freeze({ ok: false, error: 'forbidden' });
const UNSUPPORTED = Object.freeze({ ok: false, error: 'unsupported_media_type' });
// Generic 503: never reveals which secret/setting is missing.
const SERVICE_UNAVAILABLE = Object.freeze({ ok: false, error: 'service_unavailable' });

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

  const secret = typeof env.ADMIN_SECRET === 'string' ? env.ADMIN_SECRET : '';
  if (secret.length < 16) {
    await auditRequest(env, req, 'auth_issue_denied', { reason: 'misconfigured' });
    return json(SERVICE_UNAVAILABLE, 503);
  }

  const ipHash = await hashIp(env, clientIp(req));

  // Atomically reserve one admin attempt BEFORE comparing the secret, so parallel wrong guesses
  // cannot bypass ADMIN_MAX_FAILS. A valid secret refunds its reservation below.
  const reservation = await storeReserveAdmin(env, ipHash, now, limits);
  if (!reservation.allowed) {
    await auditRequest(env, req, 'auth_issue_denied', { reason: 'rate_limited' });
    return json(RATE_LIMITED, 429, {
      'Retry-After': String(Math.max(1, reservation.retryAfter || 1)),
    });
  }

  const refund = async () => {
    try { await storeReleaseAdmin(env, ipHash, now); } catch (_) { /* non-fatal */ }
  };

  const authHeader = req.headers.get('Authorization') || '';
  const match = /^Bearer\s+(.+)$/.exec(authHeader);
  const provided = match ? match[1].trim() : '';

  // Constant-time comparison (SHA-256 both sides -> fixed 32-byte XOR loop).
  const authorized = await constantTimeEqual(provided, secret);

  if (!authorized) {
    // The reservation stays counted as a failed admin attempt.
    await auditRequest(env, req, 'auth_issue_denied', { reason: 'unauthorized' });
    return json(GENERIC_FAIL, 401, { 'WWW-Authenticate': 'Bearer' });
  }

  // Body is optional and must be an empty object when present. No caller-controlled TTL/length.
  const raw = await readRawCapped(req, FIXED.MAX_AUTH_BODY_BYTES);
  if (!raw.ok) {
    await refund();
    if (raw.status === 413) return json({ ok: false, error: 'payload_too_large' }, 413);
    return json({ ok: false, error: 'invalid_body' }, 400);
  }
  if (raw.text.trim() !== '') {
    try {
      const parsed = JSON.parse(raw.text);
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed) || Object.keys(parsed).length > 0) {
        await refund();
        return json({ ok: false, error: 'invalid_body' }, 400);
      }
    } catch (_) {
      await refund();
      return json({ ok: false, error: 'invalid_body' }, 400);
    }
  }

  const code = generateOtp(FIXED.OTP_LENGTH);
  const codeHash = await sha256Hex(code);
  const exp = await storeIssueOtp(env, codeHash, now);
  await refund();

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

  // Atomically reserve one IP + global attempt BEFORE evaluating the code. If either bucket is
  // already at its limit, this returns 429 without touching the OTP. The slot stays counted on
  // failure and is refunded on success or cancellation (413).
  const reservation = await storeReserveRedeem(env, ipHash, now, limits);
  if (!reservation.allowed) {
    await auditRequest(env, req, 'auth_redeem_locked', {});
    return json(RATE_LIMITED, 429, {
      'Retry-After': String(Math.max(1, reservation.retryAfter || 1)),
    });
  }

  let settled = false;
  const cancelReservation = async () => {
    if (settled) return;
    settled = true;
    try { await storeReleaseRedeem(env, ipHash, 'cancel', now); } catch (_) { /* non-fatal */ }
  };
  const completeReservation = async () => {
    if (settled) return;
    settled = true;
    try { await storeReleaseRedeem(env, ipHash, 'success', now); } catch (_) { /* non-fatal */ }
  };
  const fail = async (reason) => {
    // Keep the reservation counted as a failure.
    settled = true;
    await auditRequest(env, req, 'auth_redeem_fail', { reason });
    // Uniform failure: never distinguishes nonexistent / expired / malformed code.
    return json(GENERIC_FAIL, 401);
  };

  const parsed = await readJsonBody(req, FIXED.MAX_AUTH_BODY_BYTES);
  if (!parsed.ok) {
    if (parsed.status === 413) {
      await cancelReservation();
      return json({ ok: false, error: 'payload_too_large' }, 413);
    }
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
    consumed = await storeConsumeOtp(env, codeHash, now);
  }
  if (!consumed) return fail(code ? 'bad_code' : 'bad_format');

  // Success: mint a 32-byte session token and store ONLY its hash in KV (7200s fixed TTL).
  const token = generateSessionToken();
  const tokenHash = await sha256Hex(token);
  const exp = now + FIXED.SESSION_TTL_SECONDS * 1000;
  await kv.put(
    `sess:${tokenHash}`,
    JSON.stringify({ iat: now, exp }),
    { expirationTtl: FIXED.SESSION_TTL_SECONDS },
  );
  await completeReservation();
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
  // Drain (and cap) the body without buffering an unbounded stream.
  const raw = await readRawCapped(req, FIXED.MAX_AUTH_BODY_BYTES);
  if (!raw.ok) {
    if (raw.status === 413) return json({ ok: false, error: 'payload_too_large' }, 413);
    return json({ ok: false, error: 'invalid_body' }, 400);
  }

  const token = parseCookie(req.headers.get('Cookie'), FIXED.COOKIE_NAME);
  if (token && isValidSessionTokenFormat(token)) {
    const tokenHash = await sha256Hex(token);
    try { await env.AUTH_KV.delete(`sess:${tokenHash}`); } catch (_) { /* ignore */ }
  }
  await auditRequest(env, req, 'logout', {});
  return json({ ok: true, authenticated: false }, 200, { 'Set-Cookie': buildClearCookie() });
}
