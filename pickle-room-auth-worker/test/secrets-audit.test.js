import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { audit } from '../src/audit.js';
import {
  ADMIN_SECRET,
  GITHUB_TOKEN,
  ORIGIN,
  callWorker,
  captureLogs,
  issueCode,
  jsonResponse,
  makeEnv,
  makeRequest,
  mockUpstream,
  readJson,
  redeemFlow,
  redeemRequest,
} from './helpers/harness.js';

function readSrc(name) {
  return fs.readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');
}

test('audit log: full flow logs actions + ip_hash only, never codes/tokens/secrets/raw IP/comment body', async () => {
  const logs = captureLogs();
  try {
    const { env } = makeEnv();
    const { data } = await issueCode(env, { ip: '198.51.100.77' });
    const code = data.code;
    const redeemRes = await callWorker(env, redeemRequest(code, { ip: '203.0.113.77' }));
    const sc = redeemRes.headers.get('set-cookie') || '';
    const token = /__Host-pickle_session=([0-9a-f]{64})/.exec(sc)[1];
    const cookie = `__Host-pickle_session=${token}`;

    const up = mockUpstream((url, init) => {
      if (init.method === 'POST') {
        return jsonResponse({ id: 10, body: 'SECRET_COMMENT_BODY_XYZ', created_at: '2026-12-28T08:00:00Z', updated_at: '2026-12-28T08:00:00Z', user: { login: 'bykosh' } }, 201);
      }
      return jsonResponse([]);
    });
    try {
      await callWorker(env, makeRequest('/auth/session', { cookie, ip: '203.0.113.77' }));
      await callWorker(env, makeRequest('/api/issue/comments', { cookie, ip: '203.0.113.77' }));
      await callWorker(env, makeRequest('/api/issue/comments', {
        method: 'POST', cookie, origin: ORIGIN, ip: '203.0.113.77',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body: 'SECRET_COMMENT_BODY_XYZ' }),
      }));
      await callWorker(env, makeRequest('/auth/logout', {
        method: 'POST', cookie, origin: ORIGIN, ip: '203.0.113.77',
        headers: { 'Content-Type': 'application/json' }, body: '{}',
      }));
    } finally { up.restore(); }

    // Every line is valid JSON audit entry with ts + action
    assert.ok(logs.entries.length >= 5, `entries=${logs.entries.length}`);
    const actions = [];
    for (const line of logs.entries) {
      const e = JSON.parse(line);
      assert.ok(!Number.isNaN(Date.parse(e.ts)));
      assert.equal(typeof e.action, 'string');
      actions.push(e.action);
      if (e.ip_hash) assert.match(e.ip_hash, /^[0-9a-f]{64}$/);
      assert.deepEqual(Object.keys(e).sort().every((k) => ['action', 'ip_hash', 'method', 'reason', 'route', 'status', 'ts'].includes(k)), true);
    }
    for (const want of ['auth_issue_ok', 'auth_redeem_ok', 'session_ok', 'proxy_get_comments', 'proxy_post_comment', 'logout']) {
      assert.ok(actions.includes(want), `missing action ${want}; got ${actions.join(',')}`);
    }

    const all = logs.entries.join('\n');
    for (const secret of [code, token, ADMIN_SECRET, GITHUB_TOKEN, '203.0.113.77', '198.51.100.77', 'SECRET_COMMENT_BODY_XYZ']) {
      assert.ok(!all.includes(secret), `audit log leaked value: ${secret.slice(0, 12)}...`);
    }
    // ip hash is salted so raw IP never appears
    assert.ok(!all.includes('"ip"'));
  } finally {
    logs.restore();
  }
});

test('responses never contain GITHUB_TOKEN or ADMIN_SECRET', async () => {
  const { env } = makeEnv();
  const { data: issueData, res: issueRes } = await issueCode(env);
  const issueText = JSON.stringify(issueData);
  assert.ok(!issueText.includes(GITHUB_TOKEN));
  assert.ok(!issueText.includes(ADMIN_SECRET));
  const issueHeaders = JSON.stringify([...issueRes.headers.entries()]);
  assert.ok(!issueHeaders.includes(GITHUB_TOKEN));
  assert.ok(!issueHeaders.includes(ADMIN_SECRET));

  const redeemRes = await callWorker(env, redeemRequest(issueData.code));
  const redeemBody = await redeemRes.text();
  assert.ok(!redeemBody.includes(GITHUB_TOKEN));
  assert.ok(!redeemBody.includes(ADMIN_SECRET));
  const redeemData = JSON.parse(redeemBody);
  assert.deepEqual(Object.keys(redeemData).sort(), ['authenticated', 'expires_at', 'expires_in', 'ok']);
  const token = /__Host-pickle_session=([0-9a-f]{64})/.exec(redeemRes.headers.get('set-cookie'))[1];
  assert.ok(!redeemBody.includes(token), 'session token is only in the HttpOnly Set-Cookie header');
  const cookie = `__Host-pickle_session=${token}`;

  const up = mockUpstream(() => jsonResponse([{ id: 1, body: 'ok', created_at: '2026-12-28T08:00:00Z', updated_at: '2026-12-28T08:00:00Z', user: { login: 'a' } }]));
  try {
    const res = await callWorker(env, makeRequest('/api/issue/comments', { cookie }));
    const text = await res.text();
    assert.ok(!text.includes(GITHUB_TOKEN));
    assert.ok(!text.includes(ADMIN_SECRET));
    assert.ok(!text.includes(token));
    const headerStr = JSON.stringify([...res.headers.entries()]);
    assert.ok(!headerStr.includes(GITHUB_TOKEN));
    assert.ok(!headerStr.includes(ADMIN_SECRET));
  } finally { up.restore(); }
});

test('upstream error body that echoes a token-like string is never forwarded to the browser', async () => {
  const logs = captureLogs();
  try {
    const ctx = makeEnv();
    const { cookie } = await redeemFlow(ctx.env);
    const env = ctx.env;
    const up = mockUpstream(() => jsonResponse({ message: 'ghp_UPSTREAM_FAKE_LEAK_1234567890 and bearer token echo' }, 500));
    try {
      const res = await callWorker(env, makeRequest('/api/issue/comments', { cookie }));
      assert.equal(res.status, 502);
      const text = await res.text();
      assert.ok(!text.includes('ghp_UPSTREAM_FAKE_LEAK'));
      assert.ok(!text.includes('bearer token echo'));
      const all = logs.entries.join('\n');
      assert.ok(!all.includes('ghp_UPSTREAM_FAKE_LEAK'));
    } finally { up.restore(); }
  } finally { logs.restore(); }
});

// small helper to satisfy the flow call above without reusing outer scope
test('internal error (KV failure) -> generic 500 without stack/message/secret', async () => {
  const logs = captureLogs();
  try {
    const { env } = makeEnv();
    env.AUTH_KV.failGets = true;
    const res = await callWorker(env, makeRequest('/auth/session', { cookie: `__Host-pickle_session=${'a'.repeat(64)}` }));
    assert.equal(res.status, 500);
    const text = await res.text();
    assert.deepEqual(JSON.parse(text), { ok: false, error: 'internal_error' });
    assert.ok(!text.includes('mock kv get failure'));
    assert.ok(!text.includes('stack'));
    assert.ok(!text.includes(ADMIN_SECRET));
    assert.ok(!text.includes(GITHUB_TOKEN));
    const all = logs.entries.join('\n');
    assert.ok(all.includes('unhandled_error'));
    assert.ok(!all.includes('mock kv get failure'));
  } finally { logs.restore(); }
});

test('audit(): only allowlisted fields are logged — code/token/body/ip/extra are dropped', () => {
  const logs = captureLogs();
  try {
    const { env } = makeEnv();
    audit(env, 'unit_test_action', {
      ip_hash: 'abc123',
      code: 'OTPSECRET',
      token: 'TOKSECRET',
      secret: 'ADMINSECRET',
      body: 'BODYSECRET',
      ip: '203.0.113.99',
      route: '/x',
      extra: 'EXTRA',
    });
    assert.equal(logs.entries.length, 1);
    const e = JSON.parse(logs.entries[0]);
    assert.deepEqual(Object.keys(e).sort(), ['action', 'ip_hash', 'route', 'ts']);
    for (const s of ['OTPSECRET', 'TOKSECRET', 'ADMINSECRET', 'BODYSECRET', '203.0.113.99', 'EXTRA']) {
      assert.ok(!logs.entries[0].includes(s), `leaked ${s}`);
    }
  } finally { logs.restore(); }
});

test('static source audit: no hardcoded credentials; console.log only in audit.js', () => {
  const srcFiles = [
    'index.js', 'auth.js', 'proxy.js', 'http.js', 'crypto.js', 'config.js', 'audit.js', 'client.js',
    'coordinator.js', 'store.js', 'limits.js',
  ];
  for (const f of srcFiles) {
    const s = readSrc(f);
    assert.ok(!/ghp_[A-Za-z0-9]{10,}/.test(s), `${f} contains PAT-like literal`);
    assert.ok(!/github_pat_[A-Za-z0-9_]{10,}/.test(s), `${f} contains fine-grained PAT-like literal`);
    if (f !== 'audit.js') {
      assert.ok(!/console\.(log|error|warn|info|debug)\s*\(/.test(s), `${f} must not console.log (only audit.js)`);
    }
  }
  // Upstream request carries GITHUB_TOKEN only to hardcoded api.github.com constants
  const proxySrc = readSrc('proxy.js');
  assert.ok(proxySrc.includes('API_BASE}/repos/${FIXED.GITHUB_OWNER}/${FIXED.GITHUB_REPO}/issues/${FIXED.ISSUE_NUMBER}'));
  assert.ok(proxySrc.includes('new URL(`${ISSUE_BASE}/comments`)'), 'upstream base built from fixed ISSUE_BASE');
  assert.ok(!/upstream\s*=\s*new URL\(\s*req\.url/.test(proxySrc), 'upstream URL never derived from request URL');
  assert.equal((proxySrc.match(/\bfetch\(/g) || []).length, 1, 'single upstream fetch call site');
  assert.ok(proxySrc.includes("redirect: 'manual'"));
});

test('security config source: no fixed IP hash salt, generic 503 wording, IP_HASH_SALT required', async () => {
  const httpSrc = readSrc('http.js');
  const authSrc = readSrc('auth.js');
  assert.ok(!/pickle-room-auth-worker-v1/.test(httpSrc), 'fixed fallback salt must be gone');
  assert.ok(!/server_misconfigured/.test(authSrc), '503 must use the generic service_unavailable body');
  const { ipHashSalt, hasIpHashSalt } = await import('../src/http.js');
  assert.equal(ipHashSalt({}), '');
  assert.equal(ipHashSalt({ IP_HASH_SALT: '' }), '');
  assert.equal(ipHashSalt({ IP_HASH_SALT: 'short' }), '');
  assert.equal(hasIpHashSalt({}), false);
  assert.equal(ipHashSalt({ IP_HASH_SALT: 'a-valid-salt-123' }), 'a-valid-salt-123');
  assert.equal(hasIpHashSalt({ IP_HASH_SALT: 'a-valid-salt-123' }), true);
  // fetch handler must fail closed before routing any request when the salt is absent.
  const indexSrc = readSrc('index.js');
  assert.ok(indexSrc.includes('hasIpHashSalt(env)'), 'entrypoint checks the salt');
  assert.ok(indexSrc.includes('service_unavailable'), 'entrypoint returns generic 503');
});

test('wrangler.toml / .dev.vars.example contain no real secret values', () => {
  const toml = fs.readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  const activeLines = toml.split('\n').filter((l) => !l.trim().startsWith('#'));
  for (const line of activeLines) {
    assert.ok(!/^\s*(GITHUB_TOKEN|ADMIN_SECRET)\s*=/.test(line), `secret assigned in wrangler.toml: ${line}`);
    assert.ok(!/ghp_|github_pat_/.test(line));
  }
  try {
    const example = fs.readFileSync(new URL('../.dev.vars.example', import.meta.url), 'utf8');
    assert.ok(!/ghp_[A-Za-z0-9]{10,}/.test(example));
    assert.ok(!/github_pat_[A-Za-z0-9_]{10,}/.test(example));
  } catch (e) {
    assert.fail(`.dev.vars.example missing: ${e.message}`);
  }
});
