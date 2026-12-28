import test from 'node:test';
import assert from 'node:assert/strict';

import { sha256Hex } from '../src/crypto.js';
import { parseCookie } from '../src/http.js';
import {
  ORIGIN,
  callWorker,
  issueCode,
  jsonResponse,
  makeEnv,
  makeRequest,
  mockUpstream,
  readJson,
  redeemFlow,
  redeemRequest,
  setCookieHeader,
} from './helpers/harness.js';

test('session cookie: __Host- prefix, HttpOnly, Secure, SameSite=Strict, Path=/, Max-Age=7200, no Domain', async () => {
  const { env } = makeEnv();
  const { redeemRes, token } = await redeemFlow(env);
  const sc = setCookieHeader(redeemRes);
  assert.match(sc, /^__Host-pickle_session=[0-9a-f]{64};/);
  assert.match(sc, /HttpOnly/);
  assert.match(sc, /Secure/);
  assert.match(sc, /SameSite=Strict/);
  assert.match(sc, /Path=\//);
  assert.match(sc, /Max-Age=7200/);
  assert.ok(!/Domain=/i.test(sc), 'must not set Domain (required by __Host- prefix)');
  assert.equal(token.length, 64);
});

test('session token: KV stores ONLY the SHA-256 hash, TTL 7200s, never the raw token', async () => {
  const { env, kv } = makeEnv();
  const { token } = await redeemFlow(env);
  const hash = await sha256Hex(token);
  const dump = JSON.stringify(kv.dump());
  const keys = kv.keys();
  assert.equal(keys.filter((k) => k.startsWith('sess:')).length, 1);
  assert.ok(keys.includes(`sess:${hash}`));
  assert.ok(!dump.includes(token), 'raw session token must never be stored in KV');
  assert.ok(!keys.some((k) => k.includes(token)));
  assert.equal(kv.putsForKey(`sess:${hash}`)[0].opts.expirationTtl, 7200);
  const rec = JSON.parse(kv.dump()[`sess:${hash}`]);
  assert.equal(typeof rec.exp, 'number');
  assert.equal(rec.iat + 7200 * 1000, rec.exp);
});

test('GET /auth/session without cookie -> 200 authenticated:false', async () => {
  const { env } = makeEnv();
  const res = await callWorker(env, makeRequest('/auth/session'));
  assert.equal(res.status, 200);
  assert.deepEqual(await readJson(res), { ok: true, authenticated: false });
});

test('GET /auth/session with valid cookie -> authenticated:true, expiry only, no secrets', async () => {
  const { env, clock } = makeEnv();
  const { cookie, token } = await redeemFlow(env);
  const res = await callWorker(env, makeRequest('/auth/session', { cookie }));
  assert.equal(res.status, 200);
  const body = await readJson(res);
  assert.deepEqual(Object.keys(body).sort(), ['authenticated', 'expires_at', 'expires_in', 'ok']);
  assert.equal(body.authenticated, true);
  assert.equal(Date.parse(body.expires_at), clock.t + 7200 * 1000);
  assert.equal(body.expires_in, 7200);
  const raw = JSON.stringify(body);
  assert.ok(!raw.includes(token));
  assert.ok(!raw.includes(await sha256Hex(token)));
});

test('session expiry is fixed: reads never extend it and never write to KV', async () => {
  const { env, kv, clock } = makeEnv();
  const { cookie } = await redeemFlow(env);
  const putsBefore = kv.puts.length;
  clock.t += 3600 * 1000;
  const res = await callWorker(env, makeRequest('/auth/session', { cookie }));
  const body = await readJson(res);
  assert.equal(body.authenticated, true);
  assert.equal(body.expires_in, 3600);
  assert.equal(Date.parse(body.expires_at), clock.t - 3600 * 1000 + 7200 * 1000);
  assert.equal(kv.puts.length, putsBefore, 'session check must not write/extend KV');
  const putsAfterRead = kv.puts.length;
  const up = mockUpstream(() => jsonResponse([]));
  try {
    await callWorker(env, makeRequest('/api/issue/comments', { cookie }));
  } finally {
    up.restore();
  }
  assert.equal(kv.puts.length, putsAfterRead, 'proxy GET must not extend session either');
});

test('session expires at exactly 2h: session check returns false + clear cookie, API returns 401', async () => {
  const { env, kv, clock } = makeEnv();
  const { cookie, token } = await redeemFlow(env);
  clock.t += 7200 * 1000;
  const sres = await callWorker(env, makeRequest('/auth/session', { cookie }));
  assert.equal(sres.status, 200);
  assert.deepEqual(await readJson(sres), { ok: true, authenticated: false });
  const sc = setCookieHeader(sres);
  assert.match(sc, /^__Host-pickle_session=;/);
  assert.match(sc, /Max-Age=0/);
  assert.match(sc, /HttpOnly/);
  assert.match(sc, /Secure/);
  assert.match(sc, /SameSite=Strict/);
  assert.match(sc, /Expires=Thu, 01 Jan 1970 00:00:00 GMT/);
  // expired key cleaned up
  assert.equal(kv.keys().includes(`sess:${await sha256Hex(token)}`), false);

  const ares = await callWorker(env, makeRequest('/api/issue/comments', { cookie }));
  assert.equal(ares.status, 401);
});

test('session at 7199s is still valid; at 7200s it is not', async () => {
  const { env, clock } = makeEnv();
  const { cookie } = await redeemFlow(env);
  clock.t += 7199 * 1000;
  const r1 = await callWorker(env, makeRequest('/auth/session', { cookie }));
  assert.equal((await readJson(r1)).authenticated, true);
  clock.t += 1000;
  const r2 = await callWorker(env, makeRequest('/auth/session', { cookie }));
  assert.equal((await readJson(r2)).authenticated, false);
});

test('forged / unknown / malformed cookies are rejected', async () => {
  const { env } = makeEnv();
  const fake = 'a'.repeat(64);
  const cases = [
    `__Host-pickle_session=${fake}`,
    '__Host-pickle_session=not-a-token',
    '__Host-pickle_session=',
    `evil__Host-pickle_session=${fake}; __Host-pickle_session=deadbeef`,
    `other=${fake}`,
    `__Host-pickle_session=${fake.toUpperCase()}`,
  ];
  for (const cookie of cases) {
    const api = await callWorker(env, makeRequest('/api/issue/comments', { cookie }));
    assert.equal(api.status, 401, `api ${cookie}`);
    const sess = await callWorker(env, makeRequest('/auth/session', { cookie }));
    const body = await readJson(sess);
    assert.equal(body.authenticated, false, `session ${cookie}`);
  }
});

test('parseCookie: exact name match only', () => {
  const tok = 'f'.repeat(64);
  assert.equal(parseCookie(`a=1; __Host-pickle_session=${tok}; b=2`, '__Host-pickle_session'), tok);
  assert.equal(parseCookie(`x__Host-pickle_session=${tok}`, '__Host-pickle_session'), '');
  assert.equal(parseCookie('', '__Host-pickle_session'), '');
  assert.equal(parseCookie(null, '__Host-pickle_session'), '');
});

test('POST /auth/logout: deletes session from KV, clears cookie, old cookie now rejected', async () => {
  const { env, kv } = makeEnv();
  const { cookie, token } = await redeemFlow(env);
  const hash = await sha256Hex(token);
  assert.ok(kv.keys().includes(`sess:${hash}`));
  const res = await callWorker(env, makeRequest('/auth/logout', {
    method: 'POST',
    origin: ORIGIN,
    cookie,
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  }));
  assert.equal(res.status, 200);
  assert.deepEqual(await readJson(res), { ok: true, authenticated: false });
  const sc = setCookieHeader(res);
  assert.match(sc, /^__Host-pickle_session=;/);
  assert.match(sc, /Max-Age=0/);
  assert.equal(kv.keys().includes(`sess:${hash}`), false);
  // replay old cookie -> rejected
  const api = await callWorker(env, makeRequest('/api/issue/comments', { cookie }));
  assert.equal(api.status, 401);
  const sess = await callWorker(env, makeRequest('/auth/session', { cookie }));
  assert.equal((await readJson(sess)).authenticated, false);
});

test('POST /auth/logout is idempotent without a cookie', async () => {
  const { env } = makeEnv();
  const res = await callWorker(env, makeRequest('/auth/logout', {
    method: 'POST',
    origin: ORIGIN,
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  }));
  assert.equal(res.status, 200);
  assert.match(setCookieHeader(res), /Max-Age=0/);
});

test('POST /auth/logout: rejects missing/foreign Origin and wrong Content-Type without revoking', async () => {
  const { env, kv } = makeEnv();
  const { cookie, token } = await redeemFlow(env);
  const hash = await sha256Hex(token);
  for (const opts of [
    { method: 'POST', cookie, headers: { 'Content-Type': 'application/json' }, body: '{}' },
    { method: 'POST', cookie, origin: 'https://evil.example', headers: { 'Content-Type': 'application/json' }, body: '{}' },
  ]) {
    const res = await callWorker(env, makeRequest('/auth/logout', opts));
    assert.equal(res.status, 403);
  }
  const ctRes = await callWorker(env, makeRequest('/auth/logout', {
    method: 'POST', cookie, origin: ORIGIN, headers: { 'Content-Type': 'text/plain' }, body: '{}',
  }));
  assert.equal(ctRes.status, 415);
  assert.ok(kv.keys().includes(`sess:${hash}`), 'session still alive after rejected logout');
});
