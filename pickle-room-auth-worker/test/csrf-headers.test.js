import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { APP_CSS, APP_HTML, APP_JS } from '../src/client.js';
import { escapeHtml } from '../src/crypto.js';
import { allowedOrigins } from '../src/config.js';
import {
  ADMIN_SECRET,
  ORIGIN,
  assertSecurityHeaders,
  callWorker,
  issueCode,
  makeEnv,
  makeRequest,
  redeemFlow,
  redeemRequest,
} from './helpers/harness.js';

function readSrc(name) {
  return fs.readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');
}

test('security headers are present on every response type', async () => {
  const { env } = makeEnv();
  const cases = [];
  cases.push(['GET /', await callWorker(env, makeRequest('/'))]);
  cases.push(['GET /app.js', await callWorker(env, makeRequest('/app.js'))]);
  cases.push(['GET /app.css', await callWorker(env, makeRequest('/app.css'))]);
  cases.push(['GET /health', await callWorker(env, makeRequest('/health'))]);
  cases.push(['GET /auth/session', await callWorker(env, makeRequest('/auth/session'))]);
  cases.push(['GET /api/issue/comments 401', await callWorker(env, makeRequest('/api/issue/comments'))]);
  cases.push(['POST /auth/redeem 403', await callWorker(env, makeRequest('/auth/redeem', { method: 'POST', origin: 'https://evil.example', headers: { 'Content-Type': 'application/json' }, body: '{}' }))]);
  cases.push(['GET /nope 404', await callWorker(env, makeRequest('/nope'))]);
  cases.push(['DELETE /api/status 405', await callWorker(env, makeRequest('/api/status', { method: 'DELETE' }))]);
  cases.push(['POST /auth/issue 415', await callWorker(env, makeRequest('/auth/issue', { method: 'POST', headers: { Authorization: `Bearer ${ADMIN_SECRET}`, 'Content-Type': 'text/plain' }, body: '{}' }))]);
  for (let i = 0; i < 5; i++) await callWorker(env, redeemRequest('ABCD2345', { ip: '203.0.113.201' }));
  cases.push(['POST /auth/redeem 429', await callWorker(env, redeemRequest('ABCD2345', { ip: '203.0.113.201' }))]);
  const { env: broken } = makeEnv();
  broken.AUTH_KV.failGets = true;
  cases.push(['GET /api/issue/comments 500', await callWorker(broken, makeRequest('/api/issue/comments', { cookie: `__Host-pickle_session=${'a'.repeat(64)}` }))]);
  for (const [label, res] of cases) assertSecurityHeaders(assert, res, label);
});

test('HTML client: strict CSP (self scripts/styles only, no unsafe-inline, no framing)', async () => {
  const { env } = makeEnv();
  const res = await callWorker(env, makeRequest('/'));
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^text\/html; charset=utf-8/);
  const csp = res.headers.get('content-security-policy');
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /script-src 'self'/);
  assert.match(csp, /style-src 'self'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /base-uri 'none'/);
  assert.match(csp, /form-action 'none'/);
  assert.ok(!csp.includes('unsafe-inline'));
  assert.ok(!csp.includes('unsafe-eval'));
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  const html = await res.text();
  assert.equal(html, APP_HTML);
});

test('HTML client static audit: no inline scripts/handlers, no external resources, no javascript: URLs', () => {
  assert.ok(!/<script(?![^>]*\bsrc="\/app\.js")/i.test(APP_HTML), 'only external /app.js script');
  assert.ok(!/\son[a-z]+\s*=/i.test(APP_HTML), 'no inline event handlers');
  assert.ok(!/javascript:/i.test(APP_HTML));
  assert.ok(!/style\s*=/i.test(APP_HTML), 'no inline style attributes');
  assert.ok(!/https?:\/\//i.test(APP_HTML), 'no external URLs in HTML');
  assert.ok(!/https?:\/\//i.test(APP_CSS), 'no external URLs in CSS');
  assert.ok(!/url\s*\(/i.test(APP_CSS));
  assert.ok(APP_HTML.includes('href="/app.css"'));
  assert.ok(APP_HTML.includes('src="/app.js"'));
});

test('client JS static audit: no innerHTML/storage/eval, textContent-only rendering, relative fetch paths', () => {
  for (const bad of [
    'innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write',
    'localStorage', 'sessionStorage', 'indexedDB', 'eval(', 'new Function',
    'https://', 'http://', 'XMLHttpRequest', 'sendBeacon',
  ]) {
    assert.ok(!APP_JS.includes(bad), `client JS must not use ${bad}`);
  }
  assert.ok(APP_JS.includes('textContent'), 'renders text via textContent');
  assert.ok(APP_JS.includes("'/auth/redeem'"));
  assert.ok(APP_JS.includes("'/auth/session'"));
  assert.ok(APP_JS.includes("'/auth/logout'"));
  assert.ok(APP_JS.includes("'/api/issue/comments"));
});

test('server source: no localStorage/sessionStorage usage anywhere in src/', () => {
  for (const f of ['index.js', 'auth.js', 'proxy.js', 'http.js', 'crypto.js', 'config.js', 'audit.js', 'client.js']) {
    const s = readSrc(f);
    assert.ok(!s.includes('localStorage'), `${f} localStorage`);
    assert.ok(!s.includes('sessionStorage'), `${f} sessionStorage`);
  }
});

test('CSRF: redeem requires a whitelisted Origin (or allowed Referer fallback)', async () => {
  const { env } = makeEnv();
  const code = (await issueCode(env)).data.code;
  const cases = [
    [{}, 403],
    [{ origin: 'https://evil.example' }, 403],
    [{ origin: 'null' }, 403],
    [{ origin: 'https://bykosh.com.evil.example' }, 403],
    [{ origin: 'http://bykosh.com' }, 403],
    [{ origin: 'https://evil.example', referer: 'https://bykosh.com/pickle-room/' }, 403],
    [{ referer: 'https://evil.example/x' }, 403],
    [{ referer: 'not a url' }, 403],
    [{ referer: 'https://bykosh.com/pickle-room/' }, 401], // origin passes; bad code
    [{ origin: ORIGIN }, 401],
  ];
  for (const [extra, expected] of cases) {
    const req = makeRequest('/auth/redeem', {
      method: 'POST',
      ip: '203.0.113.210',
      origin: extra.origin,
      referer: extra.referer,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'ABCD2345' }),
    });
    const res = await callWorker(env, req);
    assert.equal(res.status, expected, JSON.stringify(extra));
  }
  // valid code with allowed origin succeeds
  const ok = await callWorker(env, redeemRequest(code, { ip: '203.0.113.211' }));
  assert.equal(ok.status, 200);
});

test('CSRF: same-origin worker page origin is implicitly allowed', async () => {
  const { env } = makeEnv();
  const code = (await issueCode(env)).data.code;
  const res = await callWorker(env, redeemRequest(code, { origin: 'https://auth.bykosh.com' }));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://auth.bykosh.com');
});

test('CSRF: GET /auth/session rejects foreign Origin, accepts allowed or absent', async () => {
  const ctx = makeEnv();
  const { cookie } = await redeemFlow(ctx.env);
  const env = ctx.env;
  const bad = await callWorker(env, makeRequest('/auth/session', { cookie, origin: 'https://evil.example' }));
  assert.equal(bad.status, 403);
  const badRef = await callWorker(env, makeRequest('/auth/session', { cookie, referer: 'https://evil.example/' }));
  assert.equal(badRef.status, 403);
  const good = await callWorker(env, makeRequest('/auth/session', { cookie, origin: ORIGIN }));
  assert.equal(good.status, 200);
  const same = await callWorker(env, makeRequest('/auth/session', { cookie }));
  assert.equal(same.status, 200);
});

test('CORS preflight: allowed Origin -> 204 with explicit allow headers; evil/none -> 403', async () => {
  const { env } = makeEnv();
  const pre = await callWorker(env, makeRequest('/api/issue/comments', {
    method: 'OPTIONS',
    origin: ORIGIN,
    headers: { 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' },
  }));
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), ORIGIN);
  assert.equal(pre.headers.get('access-control-allow-credentials'), 'true');
  assert.match(pre.headers.get('access-control-allow-methods'), /GET, POST/);
  assert.match(pre.headers.get('access-control-allow-headers'), /Content-Type/);
  assert.equal(pre.headers.get('access-control-max-age'), '600');
  assertSecurityHeaders(assert, pre, 'preflight');

  const evil = await callWorker(env, makeRequest('/api/issue/comments', { method: 'OPTIONS', origin: 'https://evil.example' }));
  assert.equal(evil.status, 403);
  const none = await callWorker(env, makeRequest('/api/issue/comments', { method: 'OPTIONS' }));
  assert.equal(none.status, 403);
});

test('CORS: responses to disallowed origins never carry ACAO; allowed origins are echoed exactly (never *)', async () => {
  const { env } = makeEnv();
  const evil = await callWorker(env, makeRequest('/health', { origin: 'https://evil.example' }));
  assert.equal(evil.headers.get('access-control-allow-origin'), null);
  const good = await callWorker(env, makeRequest('/health', { origin: ORIGIN }));
  assert.equal(good.headers.get('access-control-allow-origin'), ORIGIN);
  assert.notEqual(good.headers.get('access-control-allow-origin'), '*');
});

test('Content-Type validation: JSON required on all POST endpoints (charset parameter allowed)', async () => {
  const ctx = makeEnv();
  const { cookie } = await redeemFlow(ctx.env);
  const env = ctx.env;
  const bad1 = await callWorker(env, makeRequest('/auth/redeem', {
    method: 'POST', origin: ORIGIN, headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ code: 'ABCD2345' }),
  }));
  assert.equal(bad1.status, 415);
  const bad2 = await callWorker(env, makeRequest('/auth/logout', {
    method: 'POST', origin: ORIGIN, cookie, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'a=b',
  }));
  assert.equal(bad2.status, 415);
  const bad3 = await callWorker(env, makeRequest('/api/issue/comments', {
    method: 'POST', origin: ORIGIN, cookie, headers: { 'Content-Type': 'multipart/form-data' }, body: 'x',
  }));
  assert.equal(bad3.status, 415);
  // no Content-Type at all
  const noCt = await callWorker(env, makeRequest('/auth/redeem', {
    method: 'POST', origin: ORIGIN, body: JSON.stringify({ code: 'ABCD2345' }),
  }));
  assert.equal(noCt.status, 415);
  // charset parameter is accepted (fails on bad code -> 401, not 415)
  const withCharset = await callWorker(env, makeRequest('/auth/redeem', {
    method: 'POST', origin: ORIGIN, ip: '203.0.113.220', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ code: 'ABCD2345' }),
  }));
  assert.equal(withCharset.status, 401);
});

test('escapeHtml: escapes all HTML metacharacters', () => {
  assert.equal(escapeHtml('<script>alert("x&y\'z\')</script>'), '&lt;script&gt;alert(&quot;x&amp;y&#39;z&#39;)&lt;/script&gt;');
  assert.equal(escapeHtml('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
  assert.equal(escapeHtml(0), '0');
});

test('XSS defense: comment bodies are returned as JSON (never HTML) with nosniff', async () => {
  const ctx = makeEnv();
  const { cookie } = await redeemFlow(ctx.env);
  const env = ctx.env;
  const payload = '<script>alert(1)</script><img src=x onerror=alert(2)>';
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify([{
    id: 1, body: payload, created_at: '2026-12-28T08:00:00Z', updated_at: '2026-12-28T08:00:00Z',
    user: { login: '<b>x</b>' }, html_url: 'javascript:alert(1)',
  }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
  try {
    const res = await callWorker(env, makeRequest('/api/issue/comments', { cookie }));
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/json; charset=utf-8');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    const data = await res.json();
    assert.equal(data.comments[0].body, payload);
    assert.equal(data.comments[0].user.login, '<b>x</b>');
    assert.equal('html_url' in data.comments[0], false);
  } finally { globalThis.fetch = origFetch; }
});

test('allowedOrigins: env whitelist is validated (https only, localhost dev allowed), self origin added', () => {
  const env = { ALLOWED_ORIGINS: 'https://bykosh.com, https://www.bykosh.com/, http://evil.example, javascript:alert(1), https://a.b.example:8443' };
  const set = allowedOrigins(env, 'https://auth.bykosh.com/');
  assert.ok(set.has('https://bykosh.com'));
  assert.ok(set.has('https://www.bykosh.com'));
  assert.ok(set.has('https://a.b.example:8443'));
  assert.ok(set.has('https://auth.bykosh.com'));
  assert.ok(!set.has('http://evil.example'));
  assert.ok(!set.has('javascript:alert(1)'));
  const empty = allowedOrigins({}, 'http://localhost:8787/');
  assert.ok(empty.has('http://localhost:8787'));
  assert.ok(empty.has('https://bykosh.com'));
});

test('unknown routes -> 404 JSON with security headers', async () => {
  const { env } = makeEnv();
  for (const p of ['/robots.txt', '/favicon.ico', '/auth', '/auth/session/x', '/api', '/api/status.json', '/index.htm']) {
    const res = await callWorker(env, makeRequest(p));
    assert.equal(res.status, 404, p);
    assert.deepEqual(await res.json(), { ok: false, error: 'not_found' });
    assertSecurityHeaders(assert, res, p);
  }
});
