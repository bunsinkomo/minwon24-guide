import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  OTP_ALPHABET,
  constantTimeEqual,
  generateOtp,
  normalizeOtp,
  sha256Hex,
} from '../src/crypto.js';
import { readRawCapped } from '../src/http.js';
import {
  ADMIN_SECRET,
  GITHUB_TOKEN,
  IP_HASH_SALT,
  ORIGIN,
  assertSecurityHeaders,
  callWorker,
  issueCode,
  makeEnv,
  makeRequest,
  readJson,
  redeemRequest,
  setCookieHeader,
} from './helpers/harness.js';

test('OTP: 8 characters, safe alphabet only (no 0/O/1/I/L)', () => {
  assert.equal(OTP_ALPHABET.length, 31);
  for (const ch of '0O1IL') assert.equal(OTP_ALPHABET.includes(ch), false);
  for (let i = 0; i < 200; i++) {
    const code = generateOtp();
    assert.equal(code.length, 8);
    assert.match(code, /^[A-Z2-9]{8}$/);
    for (const ch of code) assert.ok(OTP_ALPHABET.includes(ch), `unexpected char ${ch}`);
  }
});

test('OTP: high uniqueness across 500 generations', () => {
  const seen = new Set();
  for (let i = 0; i < 500; i++) seen.add(generateOtp());
  assert.equal(seen.size, 500);
});

test('OTP: rejection sampling gives uniform character distribution (no modulo bias)', () => {
  const samples = 4000;
  const counts = new Map();
  for (const ch of OTP_ALPHABET) counts.set(ch, 0);
  let total = 0;
  for (let i = 0; i < samples; i++) {
    for (const ch of generateOtp()) {
      counts.set(ch, counts.get(ch) + 1);
      total++;
    }
  }
  const expected = total / OTP_ALPHABET.length;
  // Expected ~1032 per symbol; allow +-30% (very generous vs. 3-sigma ~9%).
  for (const [ch, n] of counts) {
    assert.ok(Math.abs(n - expected) < expected * 0.3, `char ${ch} count ${n} vs expected ${expected.toFixed(1)}`);
    assert.ok(n > 0);
  }
});

test('normalizeOtp: trims, uppercases, rejects ambiguous chars and wrong lengths', () => {
  const code = 'ABC23456';
  assert.equal(normalizeOtp('  abc23456 '), code);
  assert.equal(normalizeOtp('ABC2345'), '');
  assert.equal(normalizeOtp('ABC234567'), '');
  assert.equal(normalizeOtp('ABC2345O'), '');
  assert.equal(normalizeOtp('ABC23450'), '');
  assert.equal(normalizeOtp('ABC23451'), '');
  assert.equal(normalizeOtp('ABC2345I'), '');
  assert.equal(normalizeOtp('ABC2345L'), '');
  assert.equal(normalizeOtp(12345678), '');
  assert.equal(normalizeOtp(null), '');
});

test('constantTimeEqual: correct equality and source uses fixed 32-byte XOR compare', async () => {
  assert.equal(await constantTimeEqual('secret-value-123', 'secret-value-123'), true);
  assert.equal(await constantTimeEqual('secret-value-123', 'secret-value-124'), false);
  assert.equal(await constantTimeEqual('secret-value-123', 'secret-value-12'), false);
  assert.equal(await constantTimeEqual('', 'secret-value-123'), false);
  assert.equal(await constantTimeEqual('', ''), false);
  assert.equal(await constantTimeEqual(null, 'x'), false);
  const src = fs.readFileSync(new URL('../src/crypto.js', import.meta.url), 'utf8');
  assert.ok(src.includes('for (let i = 0; i < 32; i++) diff |= ha[i] ^ hb[i]'), 'fixed 32-byte XOR loop present');
  assert.ok(src.includes("crypto.subtle.digest('SHA-256'"), 'both sides hashed with SHA-256');
});

test('POST /auth/issue: valid ADMIN_SECRET returns 200 with 8-char code and 300s TTL', async () => {
  const { env, clock } = makeEnv();
  const { res, data } = await issueCode(env);
  assert.equal(res.status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.code.length, 8);
  assert.match(data.code, /^[A-Z2-9]{8}$/);
  assert.equal(data.expires_in, 300);
  assert.equal(Date.parse(data.expires_at), clock.t + 300 * 1000);
  assert.equal(res.headers.get('set-cookie'), null);
  assertSecurityHeaders(assert, res, 'issue');
  assert.ok(!JSON.stringify(data).includes(ADMIN_SECRET));
  assert.ok(!JSON.stringify(data).includes(GITHUB_TOKEN));
});

test('POST /auth/issue: stores only SHA-256 hash in KV with TTL 300s', async () => {
  const { env, kv, clock } = makeEnv();
  const { data } = await issueCode(env);
  const code = data.code;
  const hash = await sha256Hex(code);
  const keys = kv.keys();
  assert.deepEqual(keys, [`otp:${hash}`]);
  const dump = JSON.stringify(kv.dump());
  assert.ok(!dump.includes(code), 'plaintext code must not be in KV');
  assert.ok(!keys.some((k) => k.includes(code)));
  const rec = JSON.parse(kv.dump()[`otp:${hash}`]);
  assert.equal(rec.exp, clock.t + 300 * 1000);
  assert.equal(kv.putsForKey(`otp:${hash}`)[0].opts.expirationTtl, 300);
});

test('POST /auth/issue: missing / wrong / truncated / different-length secrets return uniform 401', async () => {
  const { env, kv } = makeEnv();
  const cases = [
    { name: 'no header', headers: {} },
    { name: 'wrong same length', secret: 'x'.repeat(ADMIN_SECRET.length) },
    { name: 'wrong first char', secret: 'X' + ADMIN_SECRET.slice(1) },
    { name: 'wrong last char', secret: ADMIN_SECRET.slice(0, -1) + 'X' },
    { name: 'prefix only', secret: ADMIN_SECRET.slice(0, 16) },
    { name: 'appended junk', secret: ADMIN_SECRET + 'junk' },
    { name: 'GITHUB_TOKEN as secret', secret: GITHUB_TOKEN },
  ];
  for (const c of cases) {
    const headers = { 'Content-Type': 'application/json', ...(c.headers || {}) };
    if (c.secret !== undefined) headers.Authorization = `Bearer ${c.secret}`;
    const req = makeRequest('/auth/issue', { method: 'POST', ip: '198.51.100.5', headers, body: '{}' });
    const res = await callWorker(env, req);
    const data = await readJson(res);
    assert.equal(res.status, 401, c.name);
    assert.deepEqual(data, { ok: false, error: 'unauthorized' }, c.name);
    assert.equal(res.headers.get('www-authenticate'), 'Bearer', c.name);
    assert.ok(!JSON.stringify(data).includes(ADMIN_SECRET));
    assert.ok(!JSON.stringify(data).includes(GITHUB_TOKEN));
  }
  assert.equal(kv.keys().filter((k) => k.startsWith('otp:')).length, 0);
});

test('POST /auth/issue: lowercase bearer scheme is rejected', async () => {
  const { env } = makeEnv();
  const req = makeRequest('/auth/issue', {
    method: 'POST',
    headers: { Authorization: `bearer ${ADMIN_SECRET}`, 'Content-Type': 'application/json' },
    body: '{}',
  });
  const res = await callWorker(env, req);
  assert.equal(res.status, 401);
});

test('POST /auth/issue: browser Origin/Referer is rejected even with valid secret', async () => {
  const { env, kv } = makeEnv();
  const r1 = await issueCode(env, { origin: ORIGIN });
  assert.equal(r1.res.status, 403);
  const r2 = await issueCode(env, { referer: 'https://bykosh.com/pickle-room/' });
  assert.equal(r2.res.status, 403);
  assert.equal(kv.keys().filter((k) => k.startsWith('otp:')).length, 0);
});

test('POST /auth/issue: non-JSON Content-Type -> 415', async () => {
  const { env } = makeEnv();
  const r = await issueCode(env, { contentType: 'text/plain' });
  assert.equal(r.res.status, 415);
});

test('POST /auth/issue: missing or short ADMIN_SECRET -> generic 503 service_unavailable (no config hint)', async () => {
  for (const value of [undefined, '', 'short']) {
    const { env } = makeEnv({ ADMIN_SECRET: value });
    const { res, data } = await issueCode(env, { secret: 'anything-here' });
    assert.equal(res.status, 503);
    assert.deepEqual(data, { ok: false, error: 'service_unavailable' });
    const text = JSON.stringify(data);
    for (const leak of ['ADMIN_SECRET', 'GITHUB_TOKEN', 'IP_HASH_SALT', 'misconfigured', 'secret']) {
      assert.ok(!text.includes(leak), `503 response leaked config hint: ${leak}`);
    }
  }
});

test('IP_HASH_SALT missing / empty / whitespace / too short -> fail closed 503 on every route', async () => {
  for (const value of [undefined, '', '        ', 'short']) {
    const { env } = makeEnv({ IP_HASH_SALT: value });
    const reqs = [
      makeRequest('/health'),
      makeRequest('/auth/session'),
      makeRequest('/auth/redeem', { method: 'POST', origin: ORIGIN, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: 'ABCD2345' }) }),
      makeRequest('/auth/issue', { method: 'POST', headers: { Authorization: `Bearer ${ADMIN_SECRET}`, 'Content-Type': 'application/json' }, body: '{}' }),
    ];
    for (const req of reqs) {
      const res = await callWorker(env, req);
      assert.equal(res.status, 503, `${req.url} with salt=${JSON.stringify(value)}`);
      const text = await res.text();
      assert.deepEqual(JSON.parse(text), { ok: false, error: 'service_unavailable' });
      assert.ok(!/salt|secret|misconfigured/i.test(text), 'must not reveal which config is missing');
      assertSecurityHeaders(assert, res, 'salt fail-closed');
    }
  }
});

test('IP_HASH_SALT is actually used for ip_hash (no fixed fallback salt; changing the salt changes the hash)', async () => {
  const logs = [];
  const origLog = console.log;
  console.log = (...args) => logs.push(args.join(' '));
  try {
    const { env: envA } = makeEnv({ IP_HASH_SALT: 'salt-aaaaaaaaaaaaaaaaaaaaaaaa' });
    await callWorker(envA, redeemRequest('ABCD2345', { ip: '203.0.113.5' }));
    const entryA = JSON.parse(logs[0]);
    const { env: envB } = makeEnv({ IP_HASH_SALT: 'salt-bbbbbbbbbbbbbbbbbbbbbbbb' });
    await callWorker(envB, redeemRequest('ABCD2345', { ip: '203.0.113.5' }));
    const entryB = JSON.parse(logs[1]);
    assert.equal(entryA.action, 'auth_redeem_fail');
    assert.equal(entryA.ip_hash, await sha256Hex(`203.0.113.5|salt-aaaaaaaaaaaaaaaaaaaaaaaa`));
    assert.equal(entryB.ip_hash, await sha256Hex(`203.0.113.5|salt-bbbbbbbbbbbbbbbbbbbbbbbb`));
    assert.notEqual(entryA.ip_hash, entryB.ip_hash);
    assert.notEqual(entryA.ip_hash, await sha256Hex('203.0.113.5|pickle-room-auth-worker-v1'));
    assert.notEqual(entryA.ip_hash, await sha256Hex(`203.0.113.5|${IP_HASH_SALT}`));
  } finally {
    console.log = origLog;
  }
});

test('oversized auth body without Content-Length is rejected with 413 and does not consume a rate-limit slot', async () => {
  const { env, kv } = makeEnv();
  const ip = '203.0.113.160';
  const hugeBody = JSON.stringify({ code: 'ABCD2345', pad: 'x'.repeat(5000) });
  const res = await callWorker(env, redeemRequest('', { ip, body: hugeBody }));
  assert.equal(res.status, 413);
  assert.deepEqual(await readJson(res), { ok: false, error: 'payload_too_large' });
  assert.equal(kv.keys().filter((k) => k.startsWith('rl:')).length, 0, 'reserved slot refunded on 413');
  // The IP is not penalized: 5 wrong attempts are still admitted before locking.
  for (let i = 0; i < 5; i++) {
    assert.equal((await callWorker(env, redeemRequest('ABCD2345', { ip }))).status, 401);
  }
  assert.equal((await callWorker(env, redeemRequest('ABCD2345', { ip }))).status, 429);
});

test('readRawCapped streams with a hard cap and cancels the reader once the limit is crossed', async () => {
  let pulls = 0;
  const stream = new ReadableStream({
    pull(controller) {
      pulls++;
      if (pulls > 20) { controller.close(); return; }
      controller.enqueue(new TextEncoder().encode('x'.repeat(1000)));
    },
  });
  const req = new Request('https://auth.bykosh.com/auth/redeem', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: stream,
    duplex: 'half',
  });
  const out = await readRawCapped(req, 2048);
  assert.equal(out.ok, false);
  assert.equal(out.status, 413);
  assert.ok(pulls <= 4, `must stop reading once over the cap (pulls=${pulls})`);

  const small = new Request('https://auth.bykosh.com/x', { method: 'POST', body: '{"a":1}' });
  const okOut = await readRawCapped(small, 2048);
  assert.equal(okOut.ok, true);
  assert.equal(okOut.text, '{"a":1}');
  const noBody = new Request('https://auth.bykosh.com/x', { method: 'GET' });
  const emptyOut = await readRawCapped(noBody, 2048);
  assert.equal(emptyOut.ok, true);
  assert.equal(emptyOut.text, '');
});

test('POST /auth/issue: rejects non-empty / non-object bodies', async () => {
  const { env } = makeEnv();
  assert.equal((await issueCode(env, { body: '{"ttl":99999}' })).res.status, 400);
  assert.equal((await issueCode(env, { body: '[]' })).res.status, 400);
  assert.equal((await issueCode(env, { body: 'not json' })).res.status, 400);
  assert.equal((await issueCode(env, { body: '' })).res.status, 200);
});

test('POST /auth/redeem: valid code -> 200 + session cookie, OTP deleted & tombstoned', async () => {
  const { env, kv, clock } = makeEnv();
  const { data } = await issueCode(env);
  const code = data.code;
  const hash = await sha256Hex(code);
  const res = await callWorker(env, redeemRequest(code));
  assert.equal(res.status, 200);
  const body = await readJson(res);
  assert.equal(body.ok, true);
  assert.equal(body.authenticated, true);
  assert.equal(body.expires_in, 7200);
  assert.equal(Date.parse(body.expires_at), clock.t + 7200 * 1000);
  assert.match(setCookieHeader(res), /__Host-pickle_session=[0-9a-f]{64}/);
  // OTP consumed
  assert.equal(kv.keys().includes(`otp:${hash}`), false);
  assert.equal(kv.keys().includes(`otp_used:${hash}`), true);
  // Session stored as hash only
  const sessKeys = kv.keys().filter((k) => k.startsWith('sess:'));
  assert.equal(sessKeys.length, 1);
});

test('OTP is single-use: redeeming the same code again fails with 401', async () => {
  const { env, kv } = makeEnv();
  const { data } = await issueCode(env);
  const first = await callWorker(env, redeemRequest(data.code, { ip: '203.0.113.10' }));
  assert.equal(first.status, 200);
  const second = await callWorker(env, redeemRequest(data.code, { ip: '203.0.113.11' }));
  assert.equal(second.status, 401);
  assert.deepEqual(await readJson(second), { ok: false, error: 'unauthorized' });
  assert.equal(kv.keys().filter((k) => k.startsWith('sess:')).length, 1);
  assert.equal(setCookieHeader(second), '');
});

test('OTP expiry: fails at 300s + 1ms and deletes the record; works at 299s', async () => {
  const { env, kv, clock } = makeEnv();
  const { data } = await issueCode(env);
  const hash = await sha256Hex(data.code);
  clock.t += 299 * 1000;
  const okRes = await callWorker(env, redeemRequest(data.code));
  assert.equal(okRes.status, 200);

  const { data: d2 } = await issueCode(env);
  const hash2 = await sha256Hex(d2.code);
  clock.t += 300 * 1000 + 1;
  const failRes = await callWorker(env, redeemRequest(d2.code));
  assert.equal(failRes.status, 401);
  assert.equal(kv.keys().includes(`otp:${hash2}`), false, 'expired OTP key removed');
  assert.ok(!kv.keys().includes(`otp:${hash}`));
  void hash;
});

test('uniform 401 failure: nonexistent vs expired vs malformed vs wrong code are indistinguishable', async () => {
  const { env, clock } = makeEnv();
  // nonexistent but valid format
  const r1 = await callWorker(env, redeemRequest('ABCD2345', { ip: '203.0.113.21' }));
  // malformed (contains I)
  const r2 = await callWorker(env, redeemRequest('ABCD234I', { ip: '203.0.113.22' }));
  // wrong valid-format code (different from issued)
  const { data } = await issueCode(env);
  let wrong = 'ABCD2345';
  if (wrong === data.code) wrong = 'ABCD2346';
  const r3 = await callWorker(env, redeemRequest(wrong, { ip: '203.0.113.23' }));
  // expired
  const { data: d2 } = await issueCode(env);
  clock.t += 301 * 1000;
  const r4 = await callWorker(env, redeemRequest(d2.code, { ip: '203.0.113.24' }));

  for (const r of [r1, r2, r3, r4]) {
    assert.equal(r.status, 401);
    assert.equal(await r.text(), JSON.stringify({ ok: false, error: 'unauthorized' }));
  }
});

test('uniform 401 failure: malformed redeem JSON bodies are counted and return 401', async () => {
  const { env } = makeEnv();
  const bodies = ['not json', '[]', '{}', '{"code":123}', '{"code":"ABCD2345","x":1}'];
  let i = 0;
  for (const body of bodies) {
    const res = await callWorker(env, redeemRequest('', { ip: `203.0.113.${30 + i++}`, body }));
    assert.equal(res.status, 401, body);
    assert.deepEqual(await readJson(res), { ok: false, error: 'unauthorized' });
  }
});

test('concurrent redeem of one code: exactly one succeeds, others get 401', async () => {
  const { env, kv } = makeEnv({ _kvDelayMs: 2 });
  const { data } = await issueCode(env);
  const results = await Promise.all(
    Array.from({ length: 6 }, (_, i) =>
      callWorker(env, redeemRequest(data.code, { ip: `203.0.113.${50 + i}` }))),
  );
  const statuses = results.map((r) => r.status).sort();
  assert.equal(statuses.filter((s) => s === 200).length, 1, `statuses=${statuses.join(',')}`);
  assert.equal(statuses.filter((s) => s === 401).length, 5, `statuses=${statuses.join(',')}`);
  assert.equal(kv.keys().filter((k) => k.startsWith('sess:')).length, 1);
});

test('concurrent redeem with distinct codes from the same IP all succeed', async () => {
  const { env } = makeEnv();
  const codes = [];
  for (let i = 0; i < 3; i++) codes.push((await issueCode(env)).data.code);
  const results = await Promise.all(codes.map((c) => callWorker(env, redeemRequest(c))));
  for (const r of results) assert.equal(r.status, 200);
});
