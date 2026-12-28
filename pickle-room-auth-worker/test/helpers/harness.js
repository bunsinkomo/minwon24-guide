import worker from '../../src/index.js';
import { MockKV } from './mock-kv.js';

export const ADMIN_SECRET = 'test-admin-secret-0123456789abcdef0123456789';
export const GITHUB_TOKEN = 'test-github-token-SECRET-0123456789abcdef';
// Required secret (no built-in fallback salt in the Worker).
export const IP_HASH_SALT = 'test-ip-hash-salt-0123456789abcdef0123456789';
export const ORIGIN = 'https://bykosh.com';
export const AUTH_ORIGIN = 'https://auth.bykosh.com';

export function makeEnv(overrides = {}) {
  const clock = { t: Date.UTC(2026, 11, 28, 8, 0, 0) };
  const kvDelayMs = overrides._kvDelayMs || 0;
  const kv = new MockKV({ now: () => clock.t, delayMs: kvDelayMs });
  const env = {
    AUTH_KV: kv,
    ADMIN_SECRET,
    GITHUB_TOKEN,
    IP_HASH_SALT,
    ALLOWED_ORIGINS: ORIGIN,
    _now: () => clock.t,
    ...overrides,
  };
  delete env._kvDelayMs;
  return { env, kv, clock };
}

export function captureLogs() {
  const entries = [];
  const orig = console.log;
  console.log = (...args) => { entries.push(args.map((a) => String(a)).join(' ')); };
  return { entries, restore: () => { console.log = orig; } };
}

export function makeRequest(path, opts = {}) {
  const headers = new Headers(opts.headers || {});
  if (opts.ip !== null) headers.set('CF-Connecting-IP', opts.ip || '203.0.113.10');
  if (opts.origin) headers.set('Origin', opts.origin);
  if (opts.referer) headers.set('Referer', opts.referer);
  if (opts.cookie) headers.set('Cookie', opts.cookie);
  return new Request(AUTH_ORIGIN + path, {
    method: opts.method || 'GET',
    headers,
    body: opts.body,
  });
}

export async function callWorker(env, req) {
  return worker.fetch(req, env, {});
}

export async function readJson(res) {
  try { return await res.clone().json(); } catch (_) { return null; }
}

export async function issueCode(env, opts = {}) {
  const req = makeRequest('/auth/issue', {
    method: 'POST',
    ip: opts.ip || '198.51.100.1',
    headers: {
      Authorization: `Bearer ${opts.secret !== undefined ? opts.secret : env.ADMIN_SECRET}`,
      'Content-Type': opts.contentType || 'application/json',
      ...(opts.headers || {}),
    },
    body: opts.body !== undefined ? opts.body : '{}',
    origin: opts.origin,
    referer: opts.referer,
  });
  const res = await callWorker(env, req);
  const data = await readJson(res);
  return { res, data };
}

export function redeemRequest(code, opts = {}) {
  return makeRequest('/auth/redeem', {
    method: 'POST',
    ip: opts.ip || '203.0.113.10',
    origin: opts.origin === undefined ? ORIGIN : opts.origin,
    referer: opts.referer,
    headers: opts.headers || (opts.contentType !== null ? { 'Content-Type': opts.contentType || 'application/json' } : {}),
    body: opts.body !== undefined ? opts.body : JSON.stringify({ code }),
  });
}

export function cookieFrom(res) {
  const sc = res.headers.get('set-cookie') || '';
  const m = /__Host-pickle_session=([0-9a-f]{64})/.exec(sc);
  return m ? m[1] : '';
}

export function setCookieHeader(res) {
  return res.headers.get('set-cookie') || '';
}

export async function redeemFlow(env, opts = {}) {
  const { res: issueRes, data: issueData } = await issueCode(env, opts);
  const code = issueData && issueData.code;
  const redeemRes = await callWorker(env, redeemRequest(code, opts));
  const token = cookieFrom(redeemRes);
  return {
    issueRes,
    issueData,
    code,
    redeemRes,
    token,
    cookie: token ? `__Host-pickle_session=${token}` : '',
  };
}

export function mockUpstream(handler) {
  const calls = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    const headers = new Headers(init.headers || {});
    calls.push({
      url,
      method: init.method || 'GET',
      headers,
      body: init.body,
      redirect: init.redirect,
    });
    return handler(url, init, headers);
  };
  return { calls, restore: () => { globalThis.fetch = orig; } };
}

export function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

export function assertSecurityHeaders(assert, res, label = '') {
  const h = res.headers;
  assert.match(h.get('cache-control') || '', /no-store/, `${label} Cache-Control no-store`);
  assert.ok(h.get('content-security-policy'), `${label} CSP present`);
  assert.equal(h.get('x-content-type-options'), 'nosniff', `${label} nosniff`);
  assert.equal(h.get('x-frame-options'), 'DENY', `${label} X-Frame-Options`);
  assert.equal(h.get('referrer-policy'), 'no-referrer', `${label} Referrer-Policy`);
}
