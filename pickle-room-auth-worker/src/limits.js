// Pure, storage-agnostic rate-limit reservation algorithms.
// Shared by the Durable Object (AuthCoordinator, single-writer) and the KV fallback
// (serialized by a per-isolate keyed mutex, see store.js).
//
// Reservation model — closes the concurrent rate-limit bypass (QA Medium 1):
//   A request atomically RESERVES a slot BEFORE the OTP / ADMIN_SECRET is evaluated.
//   • Reservation denied (bucket already at the limit) -> 429, OTP is never touched.
//   • Attempt fails (bad code/secret, malformed body)   -> the slot stays counted.
//   • Attempt succeeds, or is cancelled (e.g. 413)      -> release() refunds the slot.
// Because check-and-increment happens in a single atomic step, N parallel wrong answers can
// never all pass the gate: exactly `max` are admitted and the rest get 429.
//
// Counter records are stored as JSON {"count":n,"exp":ms}. `exp` is re-checked on every read,
// so a window still resets correctly even if the backing store keeps expired keys.

export function parseCounter(raw, now) {
  if (!raw) return { count: 0, exp: 0 };
  try {
    const o = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!o || typeof o.count !== 'number' || typeof o.exp !== 'number' || now >= o.exp) {
      return { count: 0, exp: 0 };
    }
    return { count: o.count, exp: o.exp };
  } catch (_) {
    return { count: 0, exp: 0 };
  }
}

export function parseExpRecord(raw, now) {
  if (!raw) return 0;
  try {
    const o = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!o || typeof o.exp !== 'number' || now >= o.exp) return 0;
    return o.exp;
  } catch (_) {
    return 0;
  }
}

function ttlSecUntil(exp, now) {
  return Math.max(1, Math.ceil((exp - now) / 1000));
}

// Atomically checks IP + global limits and reserves one slot in each bucket.
export async function reserveRedeemWith(io, ipHash, now, limits) {
  const ipKey = `rl:ip:${ipHash}`;
  const ipCur = parseCounter(await io.get(ipKey), now);
  const globalCur = parseCounter(await io.get('rl:global'), now);

  const ipLocked = ipCur.count >= limits.ipMax;
  const globalLocked = globalCur.count >= limits.globalMax;
  if (ipLocked || globalLocked) {
    const exps = [];
    if (ipLocked) exps.push(ipCur.exp);
    if (globalLocked) exps.push(globalCur.exp);
    const retryAfter = Math.max(1, Math.ceil((Math.min(...exps) - now) / 1000));
    return { allowed: false, retryAfter };
  }

  await io.put(ipKey, JSON.stringify({ count: ipCur.count + 1, exp: now + limits.ipWindow * 1000 }), limits.ipWindow);
  await io.put('rl:global', JSON.stringify({ count: globalCur.count + 1, exp: now + limits.globalWindow * 1000 }), limits.globalWindow);
  return { allowed: true };
}

// Refunds a redeem reservation.
//   mode === 'success' : resets this IP's failure bucket and refunds one global slot.
//   mode === 'cancel'  : refunds one slot from both buckets, keeping earlier failures.
export async function releaseRedeemWith(io, ipHash, mode, now) {
  const ipKey = `rl:ip:${ipHash}`;
  if (mode === 'success') {
    await io.del(ipKey);
  } else {
    const ipCur = parseCounter(await io.get(ipKey), now);
    if (ipCur.count <= 1) await io.del(ipKey);
    else await io.put(ipKey, JSON.stringify({ count: ipCur.count - 1, exp: ipCur.exp }), ttlSecUntil(ipCur.exp, now));
  }
  const globalCur = parseCounter(await io.get('rl:global'), now);
  if (globalCur.count <= 1) await io.del('rl:global');
  else await io.put('rl:global', JSON.stringify({ count: globalCur.count - 1, exp: globalCur.exp }), ttlSecUntil(globalCur.exp, now));
}

// Atomically checks the per-IP admin limit and reserves one attempt.
export async function reserveAdminWith(io, ipHash, now, limits) {
  const key = `rl:admin:${ipHash}`;
  const cur = parseCounter(await io.get(key), now);
  if (cur.count >= limits.adminMax) {
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((cur.exp - now) / 1000)) };
  }
  await io.put(key, JSON.stringify({ count: cur.count + 1, exp: now + limits.ipWindow * 1000 }), limits.ipWindow);
  return { allowed: true };
}

export async function releaseAdminWith(io, ipHash, now) {
  const key = `rl:admin:${ipHash}`;
  const cur = parseCounter(await io.get(key), now);
  if (cur.count <= 1) await io.del(key);
  else await io.put(key, JSON.stringify({ count: cur.count - 1, exp: cur.exp }), ttlSecUntil(cur.exp, now));
}
