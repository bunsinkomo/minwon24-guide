import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ORIGIN,
  callWorker,
  issueCode,
  makeEnv,
  makeRequest,
  readJson,
  redeemRequest,
} from './helpers/harness.js';

async function failTimes(env, n, code, ip) {
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push(await callWorker(env, redeemRequest(code, { ip })));
  }
  return out;
}

test('IP rate limit: 5 failed redeems -> 6th request (even with a valid code) gets 429', async () => {
  const { env, kv } = makeEnv();
  const ip = '203.0.113.100';
  const fails = await failTimes(env, 5, 'ABCD2345', ip);
  for (const r of fails) assert.equal(r.status, 401);

  const { data } = await issueCode(env);
  const locked = await callWorker(env, redeemRequest(data.code, { ip }));
  assert.equal(locked.status, 429);
  assert.deepEqual(await readJson(locked), { ok: false, error: 'rate_limited' });
  const ra = Number(locked.headers.get('retry-after'));
  assert.ok(Number.isFinite(ra) && ra >= 1 && ra <= 600, `Retry-After=${ra}`);
  // The locked attempt must NOT consume the code.
  const otpKeys = kv.keys().filter((k) => k.startsWith('otp:') && !k.startsWith('otp_used:'));
  assert.equal(otpKeys.length, 1, 'otp record intact after locked attempt');
  assert.equal(JSON.parse(kv.dump()[otpKeys[0]]).exp > 0, true);
  assert.equal(kv.keys().filter((k) => k.startsWith('otp_used:')).length, 0);
  void data;
});

test('IP rate limit window resets after 10 minutes', async () => {
  const { env, clock } = makeEnv();
  const ip = '203.0.113.101';
  await failTimes(env, 5, 'ABCD2345', ip);
  const { data: before } = await issueCode(env);
  assert.equal((await callWorker(env, redeemRequest(before.code, { ip }))).status, 429);
  clock.t += 600 * 1000 + 1;
  const { data: fresh } = await issueCode(env);
  const res = await callWorker(env, redeemRequest(fresh.code, { ip }));
  assert.equal(res.status, 200);
});

test('successful redeem resets that IP failure counter', async () => {
  const { env } = makeEnv();
  const ip = '203.0.113.102';
  await failTimes(env, 4, 'ABCD2345', ip);
  const { data: d1 } = await issueCode(env);
  assert.equal((await callWorker(env, redeemRequest(d1.code, { ip }))).status, 200);
  // counter cleared -> 1 more failure allowed, then another valid code still works
  assert.equal((await callWorker(env, redeemRequest('ABCD2346', { ip }))).status, 401);
  const { data: d2 } = await issueCode(env);
  assert.equal((await callWorker(env, redeemRequest(d2.code, { ip }))).status, 200);
});

test('global rate limit: after GLOBAL_MAX_FAILS failures across IPs, a fresh IP is locked (429)', async () => {
  const { env } = makeEnv({ GLOBAL_MAX_FAILS: '3' });
  for (let i = 0; i < 3; i++) {
    const r = await callWorker(env, redeemRequest('ABCD2345', { ip: `203.0.113.${110 + i}` }));
    assert.equal(r.status, 401);
  }
  const { data } = await issueCode(env);
  const locked = await callWorker(env, redeemRequest(data.code, { ip: '203.0.114.200' }));
  assert.equal(locked.status, 429);
  assert.deepEqual(await readJson(locked), { ok: false, error: 'rate_limited' });
  assert.ok(Number(locked.headers.get('retry-after')) >= 1);
});

test('successful redeem does not reset the global failure counter', async () => {
  const { env } = makeEnv({ GLOBAL_MAX_FAILS: '4' });
  assert.equal((await callWorker(env, redeemRequest('ABCD2345', { ip: '203.0.113.120' }))).status, 401);
  assert.equal((await callWorker(env, redeemRequest('ABCD2345', { ip: '203.0.113.121' }))).status, 401);
  const { data: ok } = await issueCode(env);
  assert.equal((await callWorker(env, redeemRequest(ok.code, { ip: '203.0.113.122' }))).status, 200);
  assert.equal((await callWorker(env, redeemRequest('ABCD2345', { ip: '203.0.113.123' }))).status, 401);
  assert.equal((await callWorker(env, redeemRequest('ABCD2345', { ip: '203.0.113.124' }))).status, 401);
  const { data: code } = await issueCode(env);
  assert.equal((await callWorker(env, redeemRequest(code.code, { ip: '203.0.113.125' }))).status, 429);
});

test('different IPs have independent buckets', async () => {
  const { env } = makeEnv();
  await failTimes(env, 5, 'ABCD2345', '203.0.113.130');
  const { data } = await issueCode(env);
  assert.equal((await callWorker(env, redeemRequest(data.code, { ip: '203.0.113.131' }))).status, 200);
});

test('X-Forwarded-For spoofing does not bypass the per-IP lock (CF-Connecting-IP is used)', async () => {
  const { env } = makeEnv();
  const ip = '203.0.113.140';
  await failTimes(env, 5, 'ABCD2345', ip);
  const { data } = await issueCode(env);
  const req = makeRequest('/auth/redeem', {
    method: 'POST',
    ip,
    origin: ORIGIN,
    headers: {
      'Content-Type': 'application/json',
      'X-Forwarded-For': '198.51.100.99',
      'X-Real-IP': '198.51.100.98',
    },
    body: JSON.stringify({ code: data.code }),
  });
  const res = await callWorker(env, req);
  assert.equal(res.status, 429);
});

test('malformed redeem attempts count toward the IP lock', async () => {
  const { env } = makeEnv();
  const ip = '203.0.113.150';
  for (let i = 0; i < 5; i++) {
    const r = await callWorker(env, redeemRequest('', { ip, body: '{bad json' }));
    assert.equal(r.status, 401);
  }
  const { data } = await issueCode(env);
  assert.equal((await callWorker(env, redeemRequest(data.code, { ip }))).status, 429);
});

test('admin issue endpoint: repeated wrong ADMIN_SECRET attempts are rate limited per IP', async () => {
  const { env } = makeEnv({ ADMIN_MAX_FAILS: '3' });
  for (let i = 0; i < 3; i++) {
    const r = await issueCode(env, { secret: 'wrong-secret-0123456789', ip: '198.51.100.60' });
    assert.equal(r.res.status, 401);
  }
  const locked = await issueCode(env, { ip: '198.51.100.60' }); // correct secret now
  assert.equal(locked.res.status, 429);
  // another IP is unaffected
  const other = await issueCode(env, { ip: '198.51.100.61' });
  assert.equal(other.res.status, 200);
});

// ---- Concurrency (QA Medium 1): atomic reservation closes the parallel-bypass ---------------
// Without pre-reservation, 10 parallel wrong answers would all read count 0 and end with
// count 1 (all 401). With reserve-before-verify, need exactly 5 admitted and 5 rejected.

function wrongCode(i) {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return 'ABCD234' + alphabet[(i + 10) % alphabet.length];
}

test('KV fallback concurrency: 10 parallel wrong answers -> exactly 5x401 + 5x429, counter=5', async () => {
  const { env, kv } = makeEnv({ _kvDelayMs: 1 });
  const ip = '203.0.113.180';
  const results = await Promise.all(
    Array.from({ length: 10 }, (_, i) => callWorker(env, redeemRequest(wrongCode(i), { ip }))),
  );
  const statuses = results.map((r) => r.status);
  assert.equal(statuses.filter((s) => s === 401).length, 5, `statuses=${statuses.join(',')}`);
  assert.equal(statuses.filter((s) => s === 429).length, 5, `statuses=${statuses.join(',')}`);
  const dump = kv.dump();
  assert.equal(JSON.parse(dump['rl:global']).count, 5);
  // 429 responses carry Retry-After and the limit stays locked afterwards.
  for (const r of results.filter((x) => x.status === 429)) {
    assert.deepEqual(await readJson(r), { ok: false, error: 'rate_limited' });
    assert.ok(Number(r.headers.get('retry-after')) >= 1);
  }
  const { data } = await issueCode(env);
  assert.equal((await callWorker(env, redeemRequest(data.code, { ip }))).status, 429);
});

test('KV fallback concurrency: global limit admits exactly GLOBAL_MAX_FAILS across IPs', async () => {
  const { env, kv } = makeEnv({ GLOBAL_MAX_FAILS: '5', _kvDelayMs: 1 });
  const results = await Promise.all(
    Array.from({ length: 10 }, (_, i) =>
      callWorker(env, redeemRequest(wrongCode(i), { ip: `203.0.114.${20 + i}` }))),
  );
  const statuses = results.map((r) => r.status);
  assert.equal(statuses.filter((s) => s === 401).length, 5, `statuses=${statuses.join(',')}`);
  assert.equal(statuses.filter((s) => s === 429).length, 5, `statuses=${statuses.join(',')}`);
  assert.equal(JSON.parse(kv.dump()['rl:global']).count, 5);
  // Fresh IP is now globally locked.
  const { data } = await issueCode(env);
  assert.equal((await callWorker(env, redeemRequest(data.code, { ip: '203.0.114.99' }))).status, 429);
});

test('KV fallback concurrency: 10 parallel wrong ADMIN_SECRET attempts -> exactly 5x401 + 5x429', async () => {
  const { env, kv } = makeEnv({ ADMIN_MAX_FAILS: '5', _kvDelayMs: 1 });
  const ip = '198.51.100.70';
  const results = await Promise.all(
    Array.from({ length: 10 }, () =>
      issueCode(env, { secret: 'wrong-secret-0123456789', ip })),
  );
  const statuses = results.map((r) => r.res.status);
  assert.equal(statuses.filter((s) => s === 401).length, 5, `statuses=${statuses.join(',')}`);
  assert.equal(statuses.filter((s) => s === 429).length, 5, `statuses=${statuses.join(',')}`);
  const adminKeys = kv.keys().filter((k) => k.startsWith('rl:admin:'));
  assert.equal(adminKeys.length, 1);
  assert.equal(JSON.parse(kv.dump()[adminKeys[0]]).count, 5);
});

test('admin issue: valid secret refunds its reservation (success does not consume ADMIN_MAX_FAILS)', async () => {
  const { env, kv } = makeEnv({ ADMIN_MAX_FAILS: '3' });
  const ip = '198.51.100.71';
  assert.equal((await issueCode(env, { secret: 'wrong-secret-0123456789', ip })).res.status, 401);
  assert.equal((await issueCode(env, { secret: 'wrong-secret-0123456789', ip })).res.status, 401);
  assert.equal((await issueCode(env, { ip })).res.status, 200); // refunds its slot -> count stays 2
  assert.equal((await issueCode(env, { secret: 'wrong-secret-0123456789', ip })).res.status, 401); // count 3
  assert.equal((await issueCode(env, { secret: 'wrong-secret-0123456789', ip })).res.status, 429);
  void kv;
});
