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
  // No token/secret fields in [vars]
  const nonComment = toml.split('\n').filter((l) => !l.trim().startsWith('#'));
  const joined = nonComment.join('\n');
  assert.ok(!/GITHUB_TOKEN\s*=/.test(joined));
  assert.ok(!/ADMIN_SECRET\s*=/.test(joined));
});

test('.dev.vars.example includes placeholders for GITHUB_TOKEN / ADMIN_SECRET / ALLOWED_ORIGINS', () => {
  const ex = read('.dev.vars.example');
  assert.match(ex, /GITHUB_TOKEN=/);
  assert.match(ex, /ADMIN_SECRET=/);
  assert.match(ex, /ALLOWED_ORIGINS=/);
  assert.ok(/REPLACE|CHANGE_ME|placeholder/i.test(ex));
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
  ]) {
    assert.ok(readme.includes(needle), `README missing: ${needle}`);
  }
  assert.match(readme, /승인|배포 전|실배포/);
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
