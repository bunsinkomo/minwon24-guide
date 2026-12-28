// AuthCoordinator — Durable Object (SQLite storage backend, included in the Workers FREE plan).
//
// Single-writer guarantee (QA Medium 2 — prevents cross-isolate / cross-colo OTP double-consume
// and rate-limit races):
//   • Every Worker request that issues/consumes an OTP or touches a rate-limit counter is routed
//     to ONE Durable Object instance (idFromName('pickle-auth-v1')). Cloudflare runs a single
//     instance of that object and its storage is strongly consistent — unlike KV, which is
//     eventually consistent and has no atomic CAS/increment.
//   • On top of that, every operation is queued through `_serialized()`, so no two operations
//     can interleave across `await` points on the storage API. Read-modify-write of counters
//     and "check tombstone → fetch OTP → burn OTP → write tombstone" are therefore atomic.
//   • wrangler.toml declares the binding (`AUTH_COORDINATOR`) and a migration with
//     `new_sqlite_classes = ["AuthCoordinator"]` (SQLite backend = free tier).
//
// `state.storage` uses the classic KV-style API (get/put/delete), which SQLite-backed Durable
// Objects support. There is no per-key TTL in DO storage: records carry `exp` and are re-checked
// and lazily deleted/overwritten on access (see limits.js parseCounter/parseExpRecord).

import { parseExpRecord, reserveAdminWith, reserveRedeemWith, releaseAdminWith, releaseRedeemWith } from './limits.js';

export const COORDINATOR_ID = 'pickle-auth-v1';

function jsonRes(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function storageIo(storage) {
  return {
    async get(key) {
      const v = await storage.get(key);
      return v === undefined || v === null ? null : String(v);
    },
    async put(key, value) {
      await storage.put(key, String(value));
    },
    async del(key) {
      await storage.delete(key);
    },
  };
}

export class AuthCoordinator {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this._chain = Promise.resolve();
  }

  // Strict in-object serialization: each operation waits for the previous one to settle.
  _serialized(fn) {
    const run = this._chain.then(fn, fn);
    this._chain = run.then(() => undefined, () => undefined);
    return run;
  }

  async fetch(request) {
    let op;
    try {
      op = new URL(request.url).pathname;
    } catch (_) {
      return jsonRes({ ok: false, error: 'bad_request' }, 400);
    }
    let body = {};
    try {
      const parsed = await request.json();
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) body = parsed;
    } catch (_) {
      body = {};
    }
    return this._serialized(() => this._handle(op, body));
  }

  async _handle(op, body) {
    const storage = this.state.storage;
    const io = storageIo(storage);
    const now = body.now;

    switch (op) {
      case '/otp/issue': {
        const { codeHash, ttlSec } = body;
        if (typeof codeHash !== 'string' || typeof now !== 'number' || typeof ttlSec !== 'number') {
          return jsonRes({ ok: false, error: 'bad_request' }, 400);
        }
        const exp = now + ttlSec * 1000;
        // Clear any stale tombstone defensively (256-bit hash collision is not a practical risk).
        await io.del(`otp_used:${codeHash}`);
        await io.put(`otp:${codeHash}`, JSON.stringify({ iat: now, exp }));
        return jsonRes({ ok: true, exp });
      }

      case '/otp/consume': {
        const { codeHash, tombstoneSec } = body;
        if (typeof codeHash !== 'string' || typeof now !== 'number' || typeof tombstoneSec !== 'number') {
          return jsonRes({ ok: false, error: 'bad_request' }, 400);
        }
        const otpKey = `otp:${codeHash}`;
        const usedKey = `otp_used:${codeHash}`;

        // 1) Tombstone: a code that was ever consumed cannot be accepted again.
        const usedRaw = await io.get(usedKey);
        if (usedRaw) {
          if (parseExpRecord(usedRaw, now) > 0) return jsonRes({ ok: true, consumed: false });
          await io.del(usedKey);
        }

        // 2) Stored record (hash only — the plaintext code is never stored).
        const raw = await io.get(otpKey);
        if (!raw) return jsonRes({ ok: true, consumed: false });
        const exp = parseExpRecord(raw, now);
        if (exp === 0) {
          await io.del(otpKey);
          return jsonRes({ ok: true, consumed: false });
        }

        // 3) Burn BEFORE the session is minted: delete the code + write the tombstone.
        await io.del(otpKey);
        await io.put(usedKey, JSON.stringify({ exp: now + tombstoneSec * 1000 }));
        return jsonRes({ ok: true, consumed: true });
      }

      case '/redeem/reserve': {
        const { ipHash, limits } = body;
        if (typeof ipHash !== 'string' || typeof now !== 'number' || !limits) {
          return jsonRes({ ok: false, error: 'bad_request' }, 400);
        }
        return jsonRes(await reserveRedeemWith(io, ipHash, now, limits));
      }

      case '/redeem/release': {
        const { ipHash, mode } = body;
        if (typeof ipHash !== 'string' || typeof now !== 'number' || (mode !== 'success' && mode !== 'cancel')) {
          return jsonRes({ ok: false, error: 'bad_request' }, 400);
        }
        await releaseRedeemWith(io, ipHash, mode, now);
        return jsonRes({ ok: true });
      }

      case '/admin/reserve': {
        const { ipHash, limits } = body;
        if (typeof ipHash !== 'string' || typeof now !== 'number' || !limits) {
          return jsonRes({ ok: false, error: 'bad_request' }, 400);
        }
        return jsonRes(await reserveAdminWith(io, ipHash, now, limits));
      }

      case '/admin/release': {
        const { ipHash } = body;
        if (typeof ipHash !== 'string' || typeof now !== 'number') {
          return jsonRes({ ok: false, error: 'bad_request' }, 400);
        }
        await releaseAdminWith(io, ipHash, now);
        return jsonRes({ ok: true });
      }

      default:
        return jsonRes({ ok: false, error: 'not_found' }, 404);
    }
  }
}
