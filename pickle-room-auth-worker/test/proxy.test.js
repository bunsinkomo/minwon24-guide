import test from 'node:test';
import assert from 'node:assert/strict';

import { sanitizeComment, parseLinkLastPage } from '../src/proxy.js';
import {
  GITHUB_TOKEN,
  ORIGIN,
  assertSecurityHeaders,
  callWorker,
  jsonResponse,
  makeEnv,
  makeRequest,
  mockUpstream,
  readJson,
  redeemFlow,
} from './helpers/harness.js';

const ISSUE_URL = 'https://api.github.com/repos/bunsinkomo/pickle-chat/issues/3/comments';
const STATUS_URL = 'https://api.github.com/repos/bunsinkomo/pickle-chat/contents/status.json?ref=main';

async function sessionEnv(overrides = {}) {
  const ctx = makeEnv(overrides);
  const flow = await redeemFlow(ctx.env);
  return { ...ctx, ...flow };
}

test('GET /api/issue/comments without session -> 401 and upstream is never called', async () => {
  const { env } = makeEnv();
  const up = mockUpstream(() => jsonResponse([]));
  try {
    const res = await callWorker(env, makeRequest('/api/issue/comments'));
    assert.equal(res.status, 401);
    assert.deepEqual(await readJson(res), { ok: false, error: 'unauthorized' });
    assert.equal(up.calls.length, 0);
  } finally { up.restore(); }
});

test('GET /api/issue/comments: fixed upstream URL, token only server-side, redirect manual', async () => {
  const { env, cookie } = await sessionEnv();
  const up = mockUpstream(() => jsonResponse([{ id: 1, body: 'hello', created_at: '2026-12-28T08:00:00Z', updated_at: '2026-12-28T08:00:00Z', user: { login: 'bunsinkomo' }, html_url: 'https://github.com/bunsinkomo/pickle-chat/issues/3#issuecomment-1' }], 200, { ETag: 'W/"abc123def456"', Link: `<${ISSUE_URL}?per_page=20&page=9>; rel="last"` }));
  try {
    const res = await callWorker(env, makeRequest('/api/issue/comments', { cookie, origin: ORIGIN }));
    assert.equal(res.status, 200);
    assert.equal(up.calls.length, 1);
    const call = up.calls[0];
    assert.equal(call.url, ISSUE_URL);
    assert.equal(call.method, 'GET');
    assert.equal(call.headers.get('authorization'), `Bearer ${GITHUB_TOKEN}`);
    assert.equal(call.headers.get('accept'), 'application/vnd.github+json');
    assert.equal(call.headers.get('x-github-api-version'), '2022-11-28');
    assert.equal(call.redirect, 'manual');
    const body = await readJson(res);
    assert.equal(body.ok, true);
    assert.equal(body.count, 1);
    assert.equal(body.last_page, 9);
    assert.equal(body.comments[0].body, 'hello');
    assert.ok(!JSON.stringify(body).includes(GITHUB_TOKEN));
    assert.equal(res.headers.get('etag'), 'W/"abc123def456"');
  } finally { up.restore(); }
});

test('GET /api/issue/comments: whitelisted query params are validated and forwarded', async () => {
  const { env, cookie } = await sessionEnv();
  const up = mockUpstream(() => jsonResponse([]));
  try {
    const res = await callWorker(env, makeRequest('/api/issue/comments?page=2&per_page=20&since=2026-12-28T00:00:00Z', { cookie }));
    assert.equal(res.status, 200);
    const u = new URL(up.calls[0].url);
    assert.equal(u.origin + u.pathname, ISSUE_URL);
    assert.equal(u.searchParams.get('page'), '2');
    assert.equal(u.searchParams.get('per_page'), '20');
    assert.equal(u.searchParams.get('since'), '2026-12-28T00:00:00.000Z');
    assert.equal(u.searchParams.has('repo'), false);
  } finally { up.restore(); }
});

test('GET /api/issue/comments: non-whitelisted or invalid query params -> 400, no upstream call', async () => {
  const { env, cookie } = await sessionEnv();
  const up = mockUpstream(() => jsonResponse([]));
  const bad = [
    '?repo=evil/repo',
    '?issue=1',
    '?url=https://evil.example/steal',
    '?path=/user/repos',
    '?owner=evil',
    '?per_page=101',
    '?per_page=0',
    '?per_page=-1',
    '?page=abc',
    '?page=0',
    '?page=101',
    '?since=yesterday',
    '?since=2026-12-28',
    '?page=1&page=2',
    '?page=1&foo=bar',
  ];
  try {
    for (const q of bad) {
      const res = await callWorker(env, makeRequest(`/api/issue/comments${q}`, { cookie }));
      assert.equal(res.status, 400, q);
      assert.deepEqual(await readJson(res), { ok: false, error: 'invalid_query' }, q);
    }
    assert.equal(up.calls.length, 0);
  } finally { up.restore(); }
});

test('open-proxy blocking: arbitrary GitHub-looking paths return 404 and never call upstream', async () => {
  const { env, cookie } = await sessionEnv();
  const up = mockUpstream(() => jsonResponse([]));
  const paths = [
    '/api/repos/bunsinkomo/pickle-chat/issues/3/comments',
    '/api/repos/bunsinkomo/minwon24-guide/contents/index.html',
    '/api/github?url=https://api.github.com/user',
    '/api/issue/1/comments',
    '/api/issue/4/comments',
    '/proxy?url=https://api.github.com/user',
    '/api/issue/comments/extra',
    '/api/issue/comments%2F..%2Fstatus',
    '/api/issue/..%2F..%2Fuser',
    '/api/user',
    '/repos/bunsinkomo/pickle-chat',
    '//api.github.com/repos/bunsinkomo/pickle-chat',
  ];
  try {
    for (const p of paths) {
      const res = await callWorker(env, makeRequest(p, { cookie }));
      assert.equal(res.status, 404, p);
      assert.deepEqual(await readJson(res), { ok: false, error: 'not_found' }, p);
    }
    assert.equal(up.calls.length, 0);
  } finally { up.restore(); }
});

test('sanitizeComment: whitelists fields, strips emails/body_html/unsafe URLs', () => {
  const c = sanitizeComment({
    id: 42,
    body: 'hi <script>alert(1)</script>',
    created_at: '2026-12-28T08:00:00Z',
    updated_at: 'not-a-date',
    html_url: 'javascript:alert(1)',
    body_html: '<p>html</p>',
    user: { login: 'bunsinkomo', email: 'leak@example.com', id: 999 },
    reactions: { total_count: 5 },
    author_association: 'OWNER',
    node_id: 'IC_123',
  });
  assert.deepEqual(c, {
    id: 42,
    body: 'hi <script>alert(1)</script>',
    created_at: '2026-12-28T08:00:00.000Z',
    updated_at: null,
    user: { login: 'bunsinkomo' },
    author_association: 'OWNER',
  });
  assert.ok(!JSON.stringify(c).includes('leak@example.com'));
  assert.ok(!('body_html' in c));
  const c2 = sanitizeComment({
    id: 7, body: 'x', created_at: '2026-12-28T08:00:00Z', updated_at: '2026-12-28T08:00:00Z',
    html_url: 'https://github.com/bunsinkomo/pickle-chat/issues/3#issuecomment-7', user: { login: 'a' },
  });
  assert.equal(c2.html_url, 'https://github.com/bunsinkomo/pickle-chat/issues/3#issuecomment-7');
  assert.equal(sanitizeComment(null), null);
  assert.equal(sanitizeComment('nope'), null);
});

test('parseLinkLastPage: extracts last page number only', () => {
  assert.equal(parseLinkLastPage(`<${ISSUE_URL}?per_page=20&page=9>; rel="last", <${ISSUE_URL}?per_page=20&page=2>; rel="next"`), 9);
  assert.equal(parseLinkLastPage(`<${ISSUE_URL}?page=3>; rel="last"`), 3);
  assert.equal(parseLinkLastPage('garbage'), null);
  assert.equal(parseLinkLastPage(''), null);
  assert.equal(parseLinkLastPage(null), null);
  assert.equal(parseLinkLastPage('<https://evil.example/?page=5>; rel="last"'), 5); // number only; URL never exposed
});

test('ETag: valid If-None-Match forwarded; 304 passes through with ETag and no body', async () => {
  const { env, cookie } = await sessionEnv();
  const up = mockUpstream(() => new Response(null, { status: 304, headers: { ETag: 'W/"abc123def456"' } }));
  try {
    const res = await callWorker(env, makeRequest('/api/issue/comments', {
      cookie,
      headers: { 'If-None-Match': 'W/"abc123def456"' },
    }));
    assert.equal(res.status, 304);
    assert.equal(res.headers.get('etag'), 'W/"abc123def456"');
    assert.equal(await res.text(), '');
    assert.equal(up.calls[0].headers.get('if-none-match'), 'W/"abc123def456"');
    assertSecurityHeaders(assert, res, '304');
  } finally { up.restore(); }
});

test('ETag: malformed If-None-Match is not forwarded', async () => {
  const { env, cookie } = await sessionEnv();
  const up = mockUpstream(() => jsonResponse([]));
  try {
    await callWorker(env, makeRequest('/api/issue/comments', {
      cookie,
      headers: { 'If-None-Match': 'W/"abc", https://evil.example/x' },
    }));
    assert.equal(up.calls[0].headers.get('if-none-match'), null);
  } finally { up.restore(); }
});

test('upstream errors: 500 -> 502 generic (no upstream body leak); 403 rate limit -> 503 + Retry-After', async () => {
  const { env, cookie } = await sessionEnv();
  let up = mockUpstream(() => jsonResponse({ message: 'leak ghp_UPSTREAM_LEAK_TOKEN' }, 500));
  try {
    const res = await callWorker(env, makeRequest('/api/issue/comments', { cookie }));
    assert.equal(res.status, 502);
    const text = await res.text();
    assert.deepEqual(JSON.parse(text), { ok: false, error: 'upstream_error' });
    assert.ok(!text.includes('ghp_UPSTREAM_LEAK_TOKEN'));
  } finally { up.restore(); }

  up = mockUpstream(() => jsonResponse({ message: 'API rate limit exceeded' }, 403));
  try {
    const res = await callWorker(env, makeRequest('/api/issue/comments', { cookie }));
    assert.equal(res.status, 503);
    assert.deepEqual(await readJson(res), { ok: false, error: 'upstream_rate_limited' });
    assert.equal(res.headers.get('retry-after'), '60');
  } finally { up.restore(); }
});

test('upstream network failure -> 503 upstream_unavailable; missing GITHUB_TOKEN -> 503, no crash', async () => {
  const { env, cookie } = await sessionEnv();
  const up = mockUpstream(() => { throw new Error('network down'); });
  try {
    const res = await callWorker(env, makeRequest('/api/issue/comments', { cookie }));
    assert.equal(res.status, 503);
    assert.deepEqual(await readJson(res), { ok: false, error: 'upstream_unavailable' });
  } finally { up.restore(); }

  const { env: env2, cookie: cookie2 } = await sessionEnv({ GITHUB_TOKEN: undefined });
  const up2 = mockUpstream(() => jsonResponse([]));
  try {
    const res = await callWorker(env2, makeRequest('/api/issue/comments', { cookie: cookie2 }));
    assert.equal(res.status, 503);
    assert.deepEqual(await readJson(res), { ok: false, error: 'upstream_unavailable' });
    assert.equal(up2.calls.length, 0, 'no upstream call without token');
  } finally { up2.restore(); }
});

test('GET /api/issue/comments: foreign Origin -> 403; allowed Origin gets CORS headers', async () => {
  const { env, cookie } = await sessionEnv();
  const up = mockUpstream(() => jsonResponse([]));
  try {
    const bad = await callWorker(env, makeRequest('/api/issue/comments', { cookie, origin: 'https://evil.example' }));
    assert.equal(bad.status, 403);
    assert.equal(bad.headers.get('access-control-allow-origin'), null);

    const good = await callWorker(env, makeRequest('/api/issue/comments', { cookie, origin: ORIGIN }));
    assert.equal(good.status, 200);
    assert.equal(good.headers.get('access-control-allow-origin'), ORIGIN);
    assert.equal(good.headers.get('access-control-allow-credentials'), 'true');
    assert.match(good.headers.get('vary') || '', /Origin/);
  } finally { up.restore(); }
});

test('POST /api/issue/comments: valid body posts to fixed Issue #3 URL and returns sanitized 201', async () => {
  const { env, cookie } = await sessionEnv();
  const up = mockUpstream(() => jsonResponse({
    id: 555,
    body: '테스트 댓글',
    created_at: '2026-12-28T08:10:00Z',
    updated_at: '2026-12-28T08:10:00Z',
    user: { login: 'bykosh', email: 'x@example.com' },
    html_url: 'https://github.com/bunsinkomo/pickle-chat/issues/3#issuecomment-555',
    body_html: '<p>x</p>',
  }, 201));
  try {
    const res = await callWorker(env, makeRequest('/api/issue/comments', {
      method: 'POST',
      cookie,
      origin: ORIGIN,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: '  테스트 댓글  ' }),
    }));
    assert.equal(res.status, 201);
    const call = up.calls[0];
    assert.equal(call.url, ISSUE_URL);
    assert.equal(call.method, 'POST');
    assert.equal(call.headers.get('authorization'), `Bearer ${GITHUB_TOKEN}`);
    assert.equal(call.headers.get('content-type'), 'application/json');
    assert.equal(call.redirect, 'manual');
    assert.equal(call.body, JSON.stringify({ body: '테스트 댓글' }));
    const body = await readJson(res);
    assert.equal(body.ok, true);
    assert.equal(body.comment.id, 555);
    assert.deepEqual(body.comment.user, { login: 'bykosh' });
    assert.ok(!JSON.stringify(body).includes('x@example.com'));
  } finally { up.restore(); }
});

test('POST /api/issue/comments CSRF: missing origin, evil origin, evil origin + good referer -> 403; good referer alone -> 201', async () => {
  const { env, cookie } = await sessionEnv();
  const up = mockUpstream(() => jsonResponse({ id: 1, body: 'ok', created_at: '2026-12-28T08:10:00Z', updated_at: '2026-12-28T08:10:00Z', user: { login: 'a' } }, 201));
  const base = { method: 'POST', cookie, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body: 'hi' }) };
  try {
    for (const extra of [
      {},
      { origin: 'https://evil.example' },
      { origin: 'https://evil.example', referer: 'https://bykosh.com/pickle-room/' },
      { origin: 'null', referer: 'https://bykosh.com/pickle-room/' },
      { referer: 'https://evil.example/page' },
      { referer: 'not a url' },
    ]) {
      const res = await callWorker(env, makeRequest('/api/issue/comments', { ...base, ...extra }));
      assert.equal(res.status, 403, JSON.stringify(extra));
    }
    assert.equal(up.calls.length, 0);
    const ok = await callWorker(env, makeRequest('/api/issue/comments', { ...base, referer: 'https://bykosh.com/pickle-room/' }));
    assert.equal(ok.status, 201);
    assert.equal(up.calls.length, 1);
  } finally { up.restore(); }
});

test('POST /api/issue/comments: wrong Content-Type -> 415; without session -> 401', async () => {
  const { env, cookie } = await sessionEnv();
  const up = mockUpstream(() => jsonResponse({ id: 1 }, 201));
  try {
    const ct = await callWorker(env, makeRequest('/api/issue/comments', {
      method: 'POST', cookie, origin: ORIGIN, headers: { 'Content-Type': 'text/plain' }, body: '{"body":"hi"}',
    }));
    assert.equal(ct.status, 415);
    const noSess = await callWorker(env, makeRequest('/api/issue/comments', {
      method: 'POST', origin: ORIGIN, headers: { 'Content-Type': 'application/json' }, body: '{"body":"hi"}',
    }));
    assert.equal(noSess.status, 401);
    assert.equal(up.calls.length, 0);
  } finally { up.restore(); }
});

test('POST /api/issue/comments input validation: extra keys, non-string, empty, control chars, oversize', async () => {
  const { env, cookie } = await sessionEnv();
  const up = mockUpstream(() => jsonResponse({ id: 1 }, 201));
  const post = (body) => callWorker(env, makeRequest('/api/issue/comments', {
    method: 'POST', cookie, origin: ORIGIN, headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }));
  try {
    assert.equal((await post({ body: 'x', repo: 'evil' })).status, 400);
    assert.equal((await post({ body: 123 })).status, 400);
    assert.equal((await post({})).status, 400);
    assert.equal((await post([])).status, 400);
    assert.equal((await post({ body: '   ' })).status, 400);
    assert.equal((await post({ body: 'a\u0000b' })).status, 400);
    assert.equal((await post({ body: 'a'.repeat(65001) })).status, 400);
    assert.equal((await post({ body: '가'.repeat(65001) })).status, 400, 'multibyte chars counted by char length');
    assert.equal((await post('not json')).status, 400);
    const huge = await post({ body: 'a'.repeat(270000) });
    assert.equal(huge.status, 413);
    assert.equal(up.calls.length, 0);
    // 65,000 Korean chars (~195KB UTF-8) must still be accepted by the body cap
    const upOk = mockUpstream(() => jsonResponse({ id: 2, body: 'ok', created_at: '2026-12-28T08:10:00Z', updated_at: '2026-12-28T08:10:00Z', user: { login: 'a' } }, 201));
    try {
      assert.equal((await post({ body: '가'.repeat(65000) })).status, 201);
      assert.equal(upOk.calls.length, 1);
    } finally { upOk.restore(); }
    assert.equal(up.calls.length, 0);
  } finally { up.restore(); }
});

test('POST /api/issue/comments: CRLF normalized and upstream 422/500 mapped generically', async () => {
  const { env, cookie } = await sessionEnv();
  let up = mockUpstream(() => jsonResponse({ id: 9, body: 'a\nb', created_at: '2026-12-28T08:10:00Z', updated_at: '2026-12-28T08:10:00Z', user: { login: 'a' } }, 201));
  const req = () => makeRequest('/api/issue/comments', {
    method: 'POST', cookie, origin: ORIGIN, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: 'a\r\nb' }),
  });
  try {
    assert.equal((await callWorker(env, req())).status, 201);
    assert.equal(up.calls[0].body, JSON.stringify({ body: 'a\nb' }));
  } finally { up.restore(); }

  up = mockUpstream(() => jsonResponse({ message: 'Validation Failed' }, 422));
  try {
    const res = await callWorker(env, req());
    assert.equal(res.status, 400);
    assert.deepEqual(await readJson(res), { ok: false, error: 'invalid_comment' });
  } finally { up.restore(); }

  up = mockUpstream(() => jsonResponse({ message: 'boom ghp_LEAK' }, 500));
  try {
    const res = await callWorker(env, req());
    assert.equal(res.status, 502);
    const text = await res.text();
    assert.deepEqual(JSON.parse(text), { ok: false, error: 'upstream_error' });
    assert.ok(!text.includes('ghp_LEAK'));
  } finally { up.restore(); }
});

test('GET /api/status: fixed contents path, base64 UTF-8 decode, sha passthrough', async () => {
  const { env, cookie } = await sessionEnv();
  const statusObj = { 코웹: { task: 'auth-worker', state: 'working' } };
  const b64 = Buffer.from(JSON.stringify(statusObj), 'utf8').toString('base64');
  const sha = 'a'.repeat(40);
  const up = mockUpstream(() => jsonResponse({ type: 'file', encoding: 'base64', content: b64, sha, size: b64.length }));
  try {
    const res = await callWorker(env, makeRequest('/api/status', { cookie }));
    assert.equal(res.status, 200);
    assert.equal(up.calls[0].url, STATUS_URL);
    assert.equal(up.calls[0].redirect, 'manual');
    const body = await readJson(res);
    assert.equal(body.ok, true);
    assert.deepEqual(body.status, statusObj);
    assert.equal(body.sha, sha);
    assert.ok(!Number.isNaN(Date.parse(body.fetched_at)));
  } finally { up.restore(); }
});

test('GET /api/status: invalid sha -> null; oversized / bad base64 JSON -> 502; no session -> 401', async () => {
  const { env, cookie } = await sessionEnv();
  let up = mockUpstream(() => jsonResponse({ type: 'file', encoding: 'base64', content: Buffer.from('{}').toString('base64'), sha: 'zzz', size: 2 }));
  try {
    const res = await callWorker(env, makeRequest('/api/status', { cookie }));
    assert.equal(res.status, 200);
    assert.equal((await readJson(res)).sha, null);
  } finally { up.restore(); }

  up = mockUpstream(() => jsonResponse({ type: 'file', encoding: 'base64', content: Buffer.from('{}').toString('base64'), sha: 'a'.repeat(40), size: 600 * 1024 }));
  try {
    const res = await callWorker(env, makeRequest('/api/status', { cookie }));
    assert.equal(res.status, 502);
    assert.deepEqual(await readJson(res), { ok: false, error: 'status_too_large' });
  } finally { up.restore(); }

  up = mockUpstream(() => jsonResponse({ type: 'file', encoding: 'base64', content: Buffer.from('not json').toString('base64'), sha: 'a'.repeat(40), size: 8 }));
  try {
    const res = await callWorker(env, makeRequest('/api/status', { cookie }));
    assert.equal(res.status, 502);
    assert.deepEqual(await readJson(res), { ok: false, error: 'upstream_error' });
  } finally { up.restore(); }

  const noSess = await callWorker(env, makeRequest('/api/status'));
  assert.equal(noSess.status, 401);
});

test('method allowlist: wrong method -> 405 with Allow header, no upstream call', async () => {
  const { env, cookie } = await sessionEnv();
  const up = mockUpstream(() => jsonResponse([]));
  try {
    const r1 = await callWorker(env, makeRequest('/api/status', { method: 'POST', cookie, origin: ORIGIN, headers: { 'Content-Type': 'application/json' }, body: '{}' }));
    assert.equal(r1.status, 405);
    assert.equal(r1.headers.get('allow'), 'GET');
    const r2 = await callWorker(env, makeRequest('/api/issue/comments', { method: 'DELETE', cookie }));
    assert.equal(r2.status, 405);
    assert.equal(r2.headers.get('allow'), 'GET, POST');
    const r3 = await callWorker(env, makeRequest('/auth/redeem', { method: 'GET' }));
    assert.equal(r3.status, 405);
    assert.equal(r3.headers.get('allow'), 'POST');
    const r4 = await callWorker(env, makeRequest('/auth/session', { method: 'POST' }));
    assert.equal(r4.status, 405);
    assert.equal(up.calls.length, 0);
  } finally { up.restore(); }
});
