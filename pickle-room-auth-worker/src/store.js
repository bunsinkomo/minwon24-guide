// Storage routing for auth state (OTP, rate-limit reservations, sessions).
//
//   • AUTH_COORDINATOR binding present -> Durable Object AuthCoordinator (single-writer,
//     strongly consistent, atomic across isolates and colos). This is what wrangler.toml
//     configures for production, and `REQUIRE_COORDINATOR = "1"` makes a missing binding
//     fail closed (503 service_unavailable) instead of silently degrading.
//   • binding absent -> KV fallback serialized by a per-isolate keyed async mutex plus
//     pre-reservation. Within one isolate parallel requests are strictly limited; cross-isolate
//     / cross-colo races remain theoretically possible because KV is eventually consistent
//     (no CAS/increment). See README §10.
//
// Sessions always live in KV (`sess:<SHA-256(token)>`): write-once records looked up by hash,
// which need no read-modify-write atomicity.

import { FIXED } from './config.js';
import { randomNonce } from './crypto.js';
import { COORDINATOR_ID } from './coordinator.js';
import {
  reserveAdminWith,
  reserveRedeemWith,
  releaseAdminWith,
  releaseRedeemWith,
} from './limits.js';

// ---- Per-env, per-key async mutex (KV fallback serialization) --------------------------------
const envLockMaps = new WeakMap();

function locksFor(env) {
  let m = envLockMaps.get(env);
  if (!m) {
    m = new Map();
    envLockMaps.set(env, m);
  }
  return m;
}

export async function withKeyLock(env, key, fn) {
  const locks = locksFor(env);
  while (locks.has(key)) {
    try { await locks.get(key); } catch (_) { /* ignore */ }
  }
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  locks.set(key, gate);
  try {
    return await fn();
  } finally {
    locks.delete(key);
    release();
  }
}

// Lock order is always ip -> global (never the reverse) to rule out a lock-order deadlock.
function withRedeemLocks(env, ipHash, fn) {
  return withKeyLock(env, `rl:ip:${ipHash}`, () => withKeyLock(env, 'rl:global', fn));
}

// ---- Durable Object binding detection --------------------------------------------------------
export function hasCoordinator(env) {
  return !!(env
    && env.AUTH_COORDINATOR
    && typeof env.AUTH_COORDINATOR.idFromName === 'function'
    && typeof env.AUTH_COORDINATOR.get === 'function');
}

// Environment policy: when REQUIRE_COORDINATOR=1 (set in wrangler.toml), refuse to run on the
// weaker KV-only fallback. Checked at the Worker entrypoint -> 503 service_unavailable.
export function coordinatorRequiredButMissing(env) {
  return !!(env && env.REQUIRE_COORDINATOR === '1' && !hasCoordinator(env));
}

async function callCoordinator(env, op, payload) {
  const id = env.AUTH_COORDINATOR.idFromName(COORDINATOR_ID);
  const stub = env.AUTH_COORDINATOR.get(id);
  const req = new Request(`https://auth-coordinator${op}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const res = await stub.fetch(req);
  if (!res || typeof res.json !== 'function' || !res.ok) {
    throw new Error('auth coordinator unavailable');
  }
  return res.json();
}

function kvIo(env) {
  const kv = env.AUTH_KV;
  return {
    get: (key) => kv.get(key),
    put: (key, value, ttlSec) => kv.put(key, value, { expirationTtl: ttlSec }),
    del: (key) => kv.delete(key),
  };
}

// ---- OTP issue / consume ---------------------------------------------------------------------
export async function storeIssueOtp(env, codeHash, now) {
  const exp = now + FIXED.OTP_TTL_SECONDS * 1000;
  if (hasCoordinator(env)) {
    await callCoordinator(env, '/otp/issue', { codeHash, now, ttlSec: FIXED.OTP_TTL_SECONDS });
    return exp;
  }
  await env.AUTH_KV.put(
    `otp:${codeHash}`,
    JSON.stringify({ iat: now, exp }),
    { expirationTtl: FIXED.OTP_TTL_SECONDS },
  );
  return exp;
}

export async function storeConsumeOtp(env, codeHash, now) {
  if (hasCoordinator(env)) {
    const r = await callCoordinator(env, '/otp/consume', {
      codeHash,
      now,
      tombstoneSec: FIXED.OTP_USED_TOMBSTONE_SECONDS,
    });
    return !!r.consumed;
  }
  return withKeyLock(env, `otp:${codeHash}`, async () => {
    const kv = env.AUTH_KV;
    const otpKey = `otp:${codeHash}`;
    const usedKey = `otp_used:${codeHash}`;
    const claimKey = `otp_claim:${codeHash}`;

    // 1) Tombstone check: a code that was ever consumed cannot be accepted again.
    if (await kv.get(usedKey)) return false;

    // 2) Stored record (hash only — the plaintext code is never stored).
    const raw = await kv.get(otpKey);
    if (!raw) return false;

    let rec = null;
    try { rec = JSON.parse(raw); } catch (_) { rec = null; }
    if (!rec || typeof rec.exp !== 'number' || now >= rec.exp) {
      await kv.delete(otpKey);
      return false;
    }

    // 3) Claim marker + read-back (best-effort cross-isolate guard on eventually-consistent KV;
    //    the Durable Object path gives a hard guarantee instead).
    const nonce = randomNonce();
    await kv.put(claimKey, nonce, { expirationTtl: FIXED.OTP_CLAIM_SECONDS });
    const check = await kv.get(claimKey);
    if (check !== nonce) return false;

    // 4) Burn BEFORE the session is minted: delete + tombstone.
    await kv.delete(otpKey);
    await kv.put(usedKey, '1', { expirationTtl: FIXED.OTP_USED_TOMBSTONE_SECONDS });
    return true;
  });
}

// ---- Redeem rate-limit reservation -----------------------------------------------------------
export async function storeReserveRedeem(env, ipHash, now, limits) {
  if (hasCoordinator(env)) {
    return callCoordinator(env, '/redeem/reserve', { ipHash, now, limits });
  }
  return withRedeemLocks(env, ipHash, () => reserveRedeemWith(kvIo(env), ipHash, now, limits));
}

export async function storeReleaseRedeem(env, ipHash, mode, now) {
  if (hasCoordinator(env)) {
    await callCoordinator(env, '/redeem/release', { ipHash, mode, now });
    return;
  }
  await withRedeemLocks(env, ipHash, () => releaseRedeemWith(kvIo(env), ipHash, mode, now));
}

// ---- Admin (/auth/issue) rate-limit reservation ----------------------------------------------
export async function storeReserveAdmin(env, ipHash, now, limits) {
  if (hasCoordinator(env)) {
    return callCoordinator(env, '/admin/reserve', { ipHash, now, limits });
  }
  return withKeyLock(env, `rl:admin:${ipHash}`, () => reserveAdminWith(kvIo(env), ipHash, now, limits));
}

export async function storeReleaseAdmin(env, ipHash, now) {
  if (hasCoordinator(env)) {
    await callCoordinator(env, '/admin/release', { ipHash, now });
    return;
  }
  await withKeyLock(env, `rl:admin:${ipHash}`, () => releaseAdminWith(kvIo(env), ipHash, now));
}
