import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function listFiles(dir, base = dir) {
  let out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out = out.concat(listFiles(full, base));
    else out.push(path.relative(base, full));
  }
  return out;
}

test('wrangler.toml: essential configuration present (worker name, main, KV binding, compat date)', () => {
  const toml = read('wrangler.toml');
  assert.match(toml, /^name\s*=\s*"pickle-room-auth-worker"/m);
  assert.match(toml, /^main\s*=\s*"src\/index\.js"/m);
  assert.match(toml, /^compatibility_date\s*=\s*"2026-\d{2}-\d{2}"/m);
  assert.match(toml, /^binding\s*=\s*"AUTH_KV"/m);
  assert.match(toml, /^id\s*=\s*"<.*>"|^id\s*=\s*"[A-Za-z0-9_-]{16,}"/m);
  // No token/secret fields in [vars] — including IP_HASH_SALT (required secret, never in toml)
  const nonComment = toml.split('\n').filter((l) => !l.trim().startsWith('#'));
  const joined = nonComment.join('\n');
  assert.ok(!/GITHUB_TOKEN\s*=/.test(joined));
  assert.ok(!/ADMIN_SECRET\s*=/.test(joined));
  assert.ok(!/IP_HASH_SALT\s*=/.test(joined), 'IP_HASH_SALT is a Secret, not a plain var');
  // Durable Object (free-tier SQLite backend) binding + migration for AuthCoordinator
  assert.match(toml, /\[\[durable_objects\.bindings\]\]/);
  assert.match(toml, /^name\s*=\s*"AUTH_COORDINATOR"$/m);
  assert.match(toml, /^class_name\s*=\s*"AuthCoordinator"$/m);
  assert.match(toml, /^new_sqlite_classes\s*=\s*\["AuthCoordinator"\]$/m);
  assert.match(toml, /^REQUIRE_COORDINATOR\s*=\s*"1"$/m);
  // Deployment comments list all three required secrets.
  for (const secret of ['wrangler secret put GITHUB_TOKEN', 'wrangler secret put ADMIN_SECRET', 'wrangler secret put IP_HASH_SALT']) {
    assert.ok(toml.includes(secret), `wrangler.toml missing secret instruction: ${secret}`);
  }
});

test('.dev.vars.example includes placeholders for GITHUB_TOKEN / ADMIN_SECRET / IP_HASH_SALT / ALLOWED_ORIGINS', () => {
  const ex = read('.dev.vars.example');
  assert.match(ex, /GITHUB_TOKEN=/);
  assert.match(ex, /ADMIN_SECRET=/);
  assert.match(ex, /^IP_HASH_SALT=/m, 'IP_HASH_SALT must be an active required variable');
  assert.match(ex, /ALLOWED_ORIGINS=/);
  assert.ok(/REPLACE|CHANGE_ME|placeholder/i.test(ex));
  assert.ok(!/defaults to a fixed/i.test(ex), 'no fixed default salt documented');
});

test('README covers architecture, all endpoints, security requirements, and deployment checklist', () => {
  const readme = read('README.md');
  for (const needle of [
    '/auth/issue', '/auth/redeem', '/auth/session', '/auth/logout',
    '/api/issue/comments', '/api/status',
    'GITHUB_TOKEN', 'ADMIN_SECRET', 'AUTH_KV',
    'wrangler secret put GITHUB_TOKEN', 'wrangler secret put ADMIN_SECRET',
    'ADMIN_SECRET', 'kv namespace create',
    'Issues', 'Contents',
    '300', '7200', 'HttpOnly', 'SameSite=Strict', '__Host-pickle_session',
    'no-store', 'CSP', 'Origin', 'Referer', 'SHA-256',
    'npm test',
    'IP_HASH_SALT', 'wrangler secret put IP_HASH_SALT',
    'Durable Object', 'AuthCoordinator', 'new_sqlite_classes',
    'AUTH_COORDINATOR', 'REQUIRE_COORDINATOR', 'service_unavailable',
  ]) {
    assert.ok(readme.includes(needle), `README missing: ${needle}`);
  }
  assert.match(readme, /승인|배포 전|실배포/);
  assert.ok(!readme.includes('server_misconfigured'), 'README must document the generalized 503');
});

test('README: security requirements 1-5 are explicitly mapped', () => {
  const readme = read('README.md');
  for (const needle of [
    '토큰 격리', '일회용 코드', '세션', '오픈 프록시', '실배포',
  ]) {
    assert.ok(readme.includes(needle), `README missing section: ${needle}`);
  }
});

test('no personal info or emails in any file under pickle-room-auth-worker', () => {
  const files = listFiles(ROOT).filter((f) => !f.startsWith('test/'));
  for (const rel of files) {
    const s = read(rel);
    assert.ok(!/고승현/.test(s), `${rel} contains personal name`);
    assert.ok(!/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(s), `${rel} contains an email address`);
    assert.ok(!/\+82[ -]?10/.test(s), `${rel} contains a phone number`);
  }
});

test('client/server source never references localStorage/sessionStorage or token input UI', () => {
  const files = listFiles(path.join(ROOT, 'src'));
  for (const rel of files) {
    const s = read(path.join('src', rel));
    assert.ok(!/localStorage|sessionStorage/.test(s), `src/${rel} references web storage`);
    assert.ok(!/ghp_|github_pat_/.test(s), `src/${rel} contains token literal`);
  }
});

test('router exposes only fixed paths (no dynamic route params or generic proxy)', () => {
  const indexSrc = read('src/index.js');
  for (const p of [
    "'/auth/issue'", "'/auth/redeem'", "'/auth/session'", "'/auth/logout'",
    "'/api/issue/comments'", "'/api/status'", "'/health'", "'/'",
  ]) {
    assert.ok(indexSrc.includes(p), `router missing ${p}`);
  }
  assert.ok(!/path\.startsWith\s*\(\s*'\/api\/'/.test(indexSrc), 'no wildcard /api/ passthrough');
  assert.ok(!/url\.searchParams/.test(indexSrc), 'router does not read query params');
});

test('single source of truth for OTP_LENGTH (no duplicate definition) and no fixed fallback salt', () => {
  const config = read('src/config.js');
  const crypto = read('src/crypto.js');
  const http = read('src/http.js');
  // OTP_LENGTH is defined once (config.js FIXED.OTP_LENGTH); crypto.js reads it instead of
  // redeclaring its own constant.
  assert.match(config, /OTP_LENGTH:\s*8/);
  assert.ok(!/export\s+const\s+OTP_LENGTH\s*=/.test(crypto), 'crypto.js must not redeclare OTP_LENGTH');
  assert.ok(!/OTP_LENGTH\s*=\s*8/.test(crypto));
  assert.match(crypto, /FIXED\.OTP_LENGTH/);
  // No hardcoded fallback IP hash salt anywhere in src/.
  for (const rel of listFiles(path.join(ROOT, 'src'))) {
    const s = read(path.join('src', rel));
    assert.ok(!s.includes('pickle-room-auth-worker-v1'), `src/${rel} still contains the old fixed salt`);
  }
  assert.ok(http.includes('IP_HASH_SALT'), 'http.js reads IP_HASH_SALT');
});

test('package.json: ESM module, node test script, no runtime dependencies', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.type, 'module');
  assert.match(pkg.scripts.test, /node --test/);
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
});

test('.gitignore excludes .dev.vars and build artifacts', () => {
  const gi = read('.gitignore');
  for (const needle of ['.dev.vars', 'node_modules/', '.wrangler/']) {
    assert.ok(gi.includes(needle), `.gitignore missing ${needle}`);
  }
  assert.ok(gi.includes('!.dev.vars.example'));
});
