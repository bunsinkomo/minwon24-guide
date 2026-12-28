import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import * as indexModule from '../src/index.js';
import worker, { AuthCoordinator } from '../src/index.js';
import { sha256Hex } from '../src/crypto.js';
import {
  ORIGIN,
  callWorker,
  issueCode,
  makeEnv,
  makeRequest,
  readJson,
  redeemRequest,
} from './helpers/harness.js';
import { makeMockCoordinator } from './helpers/mock-do.js';

function makeDoEnv(overrides = {}, coordOpts = {}) {
  const coord = makeMockCoordinator(coordOpts);
  const ctx = makeEnv({ AUTH_COORDINATOR: coord.binding, ...overrides });
  return { ...ctx, coord };
}

function wrongCode(i) {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return 'ABCD234' + alphabet[(i + 10) % alphabet.length];
}

test('Durable Object wiring: AuthCoordinator exported from index.js, wrangler.toml binds SQLite DO + migration', () => {
  assert.equal(typeof AuthCoordinator, 'function');
  assert.equal(typeof worker.fetch, 'function');
  assert.equal(indexModule.AuthCoordinator, AuthCoordinator);

  const toml = fs.readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  assert.match(toml, /\[\[durable_objects\.bindings\]\]/);
  assert.match(toml, /name\s*=\s*"AUTH_COORDINATOR"/);
  assert.match(toml, /class_name\s*=\s*"AuthCoordinator"/);
  assert.match(toml, /\[\[migrations\]\]/);
  assert.match(toml, /new_sqlite_classes\s*=\s*\["AuthCoordinator"\]/, 'free-plan SQLite DO class migration');
  assert.match(toml, /REQUIRE_COORDINATOR\s*=\s*"1"/, 'fail closed if binding is missing');
});

test('DO path: full issue -> redeem -> session -> logout; OTP lives in the DO, sessions in KV', async () => {
  const { env, kv, coord, clock } = makeDoEnv();
  const { res: issueRes, data } = await issueCode(env);
  assert.equal(issueRes.status, 200);
  const code = data.code;
  const hash = await sha256Hex(code);

  // OTP record is stored in the Durable Object (single-write), NOT in KV.
  assert.ok(coord.storage.keys().includes(`otp:${hash}`));
  assert.equal(kv.keys().filter((k) => k.startsWith('otp:')).length, 0);
  assert.ok(!coord.storage.dump()[`otp:${hash}`].includes(code), 'plaintext code never stored');
  assert.equal(kv.keys().filter((k) => k.startsWith('rl:')).length, 0, 'admin slot refunded');

  const redeemRes = await callWorker(env, redeemRequest(code));
  assert.equal(redeemRes.status, 200);
  const sc = redeemRes.headers.get('set-cookie') || '';
  const token = /__Host-pickle_session=([0-9a-f]{64})/.exec(sc)[1];
  assert.equal(kv.keys().filter((k) => k.startsWith('sess:')).length, 1);
  assert.ok(!coord.storage.keys().includes(`otp:${hash}`), 'OTP burned in DO');
  assert.ok(coord.storage.keys().includes(`otp_used:${hash}`), 'tombstone recorded in DO');
  assert.equal(kv.keys().filter((k) => k.startsWith('rl:')).length, 0, 'redeem slot settled');

  const sess = await callWorker(env, makeRequest('/auth/session', { cookie: `__Host-pickle_session=${token}` }));
  assert.equal((await readJson(sess)).authenticated, true);

  const out = await callWorker(env, makeRequest('/auth/logout', {
    method: 'POST',
    cookie: `__Host-pickle_session=${token}`,
    origin: ORIGIN,
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  }));
  assert.equal(out.status, 200);
  assert.equal(kv.keys().filter((k) => k.startsWith('sess:')).length, 0);
  void clock;
});

test('DO path: 10 parallel wrong answers -> exactly 5x401 + 5x429 (serialized despite async storage)', async () => {
  const { env, coord } = makeDoEnv({}, { delayMs: 1 });
  const ip = '203.0.113.190';
  const results = await Promise.all(
    Array.from({ length: 10 }, (_, i) => callWorker(env, redeemRequest(wrongCode(i), { ip }))),
  );
  const statuses = results.map((r) => r.status);
  assert.equal(statuses.filter((s) => s === 401).length, 5, `statuses=${statuses.join(',')}`);
  assert.equal(statuses.filter((s) => s === 429).length, 5, `statuses=${statuses.join(',')}`);
  assert.equal(JSON.parse(coord.storage.dump()['rl:global']).count, 5);
  const { data } = await issueCode(env);
  assert.equal((await callWorker(env, redeemRequest(data.code, { ip }))).status, 429);
});

test('DO path: 6 concurrent redemptions of the same code -> exactly one 200 (single-writer consume)', async () => {
  const { env, kv, coord } = makeDoEnv({}, { delayMs: 1 });
  const { data } = await issueCode(env);
  const results = await Promise.all(
    Array.from({ length: 6 }, (_, i) =>
      callWorker(env, redeemRequest(data.code, { ip: `203.0.113.${60 + i}` }))),
  );
  const statuses = results.map((r) => r.status).sort();
  assert.equal(statuses.filter((s) => s === 200).length, 1, `statuses=${statuses.join(',')}`);
  assert.equal(statuses.filter((s) => s === 401).length, 5, `statuses=${statuses.join(',')}`);
  assert.equal(kv.keys().filter((k) => k.startsWith('sess:')).length, 1);
  const hash = await sha256Hex(data.code);
  assert.equal(coord.storage.keys().includes(`otp:${hash}`), false);
  assert.equal(coord.storage.keys().includes(`otp_used:${hash}`), true);
});

test('DO path: cross-isolate double-consume prevented — two isolates sharing one DO cannot both redeem', async () => {
  const coord = makeMockCoordinator({ delayMs: 1 });
  // Two separate Worker "isolates" (separate KV mocks) wired to the SAME AuthCoordinator DO.
  const envA = makeEnv({ AUTH_COORDINATOR: coord.binding }).env;
  const envB = makeEnv({ AUTH_COORDINATOR: coord.binding }).env;

  const { data } = await issueCode(envA);
  const [a, b] = await Promise.all([
    callWorker(envA, redeemRequest(data.code, { ip: '203.0.113.71' })),
    callWorker(envB, redeemRequest(data.code, { ip: '203.0.113.72' })),
  ]);
  const statuses = [a.status, b.status].sort();
  assert.deepEqual(statuses, [200, 401], 'exactly one isolate wins the single-use code');
  const totalSessions = (envA.AUTH_KV.keys().concat(envB.AUTH_KV.keys()))
    .filter((k) => k.startsWith('sess:')).length;
  assert.equal(totalSessions, 1);

  // Sequential cross-isolate reuse after burn is also rejected immediately (DO is strongly consistent).
  const { data: d2 } = await issueCode(envA);
  assert.equal((await callWorker(envA, redeemRequest(d2.code, { ip: '203.0.113.73' }))).status, 200);
  assert.equal((await callWorker(envB, redeemRequest(d2.code, { ip: '203.0.113.74' }))).status, 401);
});

test('DO path: OTP expiry at 300s, tombstone blocks reuse, counter window resets after 600s', async () => {
  const { env, coord, clock } = makeDoEnv();
  const { data } = await issueCode(env);
  const hash = await sha256Hex(data.code);
  clock.t += 299 * 1000;
  assert.equal((await callWorker(env, redeemRequest(data.code))).status, 200);
  assert.equal((await callWorker(env, redeemRequest(data.code, { ip: '203.0.113.81' }))).status, 401);
  assert.ok(coord.storage.keys().includes(`otp_used:${hash}`));

  const { data: d2 } = await issueCode(env);
  const hash2 = await sha256Hex(d2.code);
  clock.t += 301 * 1000;
  assert.equal((await callWorker(env, redeemRequest(d2.code, { ip: '203.0.113.82' }))).status, 401);
  assert.equal(coord.storage.keys().includes(`otp:${hash2}`), false, 'expired OTP record removed');

  // Lock one IP, then advance past the 10-minute window -> admitted again.
  const ip = '203.0.113.83';
  for (let i = 0; i < 5; i++) {
    assert.equal((await callWorker(env, redeemRequest(wrongCode(i), { ip }))).status, 401);
  }
  assert.equal((await callWorker(env, redeemRequest(wrongCode(5), { ip }))).status, 429);
  clock.t += 600 * 1000 + 1;
  const { data: fresh } = await issueCode(env);
  assert.equal((await callWorker(env, redeemRequest(fresh.code, { ip }))).status, 200);
  assert.equal(coord.storage.keys().filter((k) => k === 'rl:global').length, 0, 'success clears counters');
});

test('DO path: 10 parallel wrong ADMIN_SECRET attempts -> exactly 5x401 + 5x429', async () => {
  const { env, coord } = makeDoEnv({ ADMIN_MAX_FAILS: '5' }, { delayMs: 1 });
  const ip = '198.51.100.90';
  const results = await Promise.all(
    Array.from({ length: 10 }, () => issueCode(env, { secret: 'wrong-secret-0123456789', ip })),
  );
  const statuses = results.map((r) => r.res.status);
  assert.equal(statuses.filter((s) => s === 401).length, 5, `statuses=${statuses.join(',')}`);
  assert.equal(statuses.filter((s) => s === 429).length, 5, `statuses=${statuses.join(',')}`);
  const adminKeys = coord.storage.keys().filter((k) => k.startsWith('rl:admin:'));
  assert.equal(adminKeys.length, 1);
  assert.equal(JSON.parse(coord.storage.dump()[adminKeys[0]]).count, 5);
});

test('DO policy: REQUIRE_COORDINATOR=1 without the binding fails closed (503 service_unavailable)', async () => {
  const { env } = makeEnv({ REQUIRE_COORDINATOR: '1' });
  for (const req of [
    makeRequest('/health'),
    makeRequest('/auth/session'),
    makeRequest('/auth/redeem', { method: 'POST', origin: ORIGIN, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: 'ABCD2345' }) }),
  ]) {
    const res = await callWorker(env, req);
    assert.equal(res.status, 503);
    assert.deepEqual(await readJson(res), { ok: false, error: 'service_unavailable' });
  }
});

test('AuthCoordinator.fetch: unknown op -> 404, malformed payload -> 400, serialized consume is single-use', async () => {
  const coord = makeMockCoordinator({ delayMs: 1 });
  const stub = coord.binding.get(coord.binding.idFromName('pickle-auth-v1'));
  const call = (op, payload) => stub.fetch(new Request(`https://auth-coordinator${op}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }));
  const nf = await call('/nope', {});
  assert.equal(nf.status, 404);
  const bad = await call('/otp/issue', { codeHash: 123 });
  assert.equal(bad.status, 400);

  await call('/otp/issue', { codeHash: 'abc', now: 1000, ttlSec: 300 });
  const [r1, r2] = await Promise.all([
    call('/otp/consume', { codeHash: 'abc', now: 1000, tombstoneSec: 600 }),
    call('/otp/consume', { codeHash: 'abc', now: 1000, tombstoneSec: 600 }),
  ]);
  const out = [await r1.json(), await r2.json()].map((x) => x.consumed).sort();
  assert.deepEqual(out, [false, true], 'exactly one consume wins under serialization');
});
