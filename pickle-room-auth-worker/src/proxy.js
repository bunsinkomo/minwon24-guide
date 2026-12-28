// Whitelisted GitHub proxy endpoints. Every upstream URL is built from constants in config.js —
// no request parameter can change the host, owner, repo, issue number, or path.

import { API_BASE, FIXED, nowMs } from './config.js';
import { decodeBase64Utf8 } from './crypto.js';
import {
  auditRequest,
  checkOptionalOrigin,
  checkStrictOrigin,
  contentTypeIsJson,
  json,
  readJsonBody,
  validIsoOrNull,
} from './http.js';
import { requireSession } from './auth.js';

const ISSUE_BASE = `${API_BASE}/repos/${FIXED.GITHUB_OWNER}/${FIXED.GITHUB_REPO}/issues/${FIXED.ISSUE_NUMBER}`;
const STATUS_URL = `${API_BASE}/repos/${FIXED.GITHUB_OWNER}/${FIXED.GITHUB_REPO}/contents/${FIXED.STATUS_PATH}?ref=main`;

const UNAUTHORIZED = Object.freeze({ ok: false, error: 'unauthorized' });
const RATE_ORIGIN_FORBIDDEN = Object.freeze({ ok: false, error: 'forbidden' });

// Extracts the numeric `page` from the upstream Link header's rel="last" entry.
// Only the number is exposed (never the raw upstream URL).
export function parseLinkLastPage(linkHeader) {
  if (typeof linkHeader !== 'string') return null;
  const m = /[?&]page=(\d{1,4})>;\s*rel="last"/.exec(linkHeader);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 1 && n <= 10000 ? n : null;
}

// Strict allowlist for upstream GitHub comment fields returned to the browser.
// Everything else (emails, body_html, arbitrary URLs, reactions, etc.) is dropped.
function sanitizedIssueUrl(v) {
  if (typeof v !== 'string') return undefined;
  const re = new RegExp(`^https://github\\.com/${FIXED.GITHUB_OWNER}/${FIXED.GITHUB_REPO}/issues/${FIXED.ISSUE_NUMBER}(?:#issuecomment-\\d+)?$`);
  return re.test(v) ? v : undefined;
}

export function sanitizeComment(c) {
  if (!c || typeof c !== 'object') return null;
  const out = {
    id: typeof c.id === 'number' && Number.isFinite(c.id) ? c.id : null,
    body: typeof c.body === 'string' ? c.body.slice(0, FIXED.MAX_COMMENT_LENGTH) : '',
    created_at: validIsoOrNull(c.created_at),
    updated_at: validIsoOrNull(c.updated_at),
    user: {
      login: c.user && typeof c.user.login === 'string' ? c.user.login.slice(0, 100) : 'unknown',
    },
  };
  const url = sanitizedIssueUrl(c.html_url);
  if (url) out.html_url = url;
  if (typeof c.author_association === 'string' && /^[A-Z_]{1,20}$/.test(c.author_association)) {
    out.author_association = c.author_association;
  }
  return out;
}

async function githubFetch(env, url, { method = 'GET', headers = {}, body } = {}) {
  if (typeof env.GITHUB_TOKEN !== 'string' || env.GITHUB_TOKEN.length < 8) {
    return { ok: false, error: 'misconfigured' };
  }
  const h = new Headers(headers);
  h.set('Authorization', `Bearer ${env.GITHUB_TOKEN}`);
  h.set('Accept', 'application/vnd.github+json');
  h.set('X-GitHub-Api-Version', '2022-11-28');
  h.set('User-Agent', 'pickle-room-auth-worker');
  if (body !== undefined) h.set('Content-Type', 'application/json');
  try {
    // redirect: 'manual' — never follow a redirect carrying the bearer token to another host.
    const res = await fetch(url, { method, headers: h, body, redirect: 'manual' });
    return { ok: true, res };
  } catch (_) {
    return { ok: false, error: 'network' };
  }
}

async function guardSession(req, env, state, { strictOrigin }) {
  const origin = strictOrigin
    ? checkStrictOrigin(req, state.allowed)
    : checkOptionalOrigin(req, state.allowed);
  if (!origin.ok) {
    await auditRequest(env, req, 'csrf_blocked', { reason: origin.reason });
    return { ok: false, response: json(RATE_ORIGIN_FORBIDDEN, 403) };
  }
  const session = await requireSession(req, env);
  if (!session.ok) {
    await auditRequest(env, req, 'proxy_unauthorized', {});
    return { ok: false, response: json(UNAUTHORIZED, 401) };
  }
  return { ok: true, session };
}

// ---- GET /api/issue/comments?page=&per_page=&since= ------------------------------------------
// Whitelisted query parameters only. Anything else (repo, issue, url, path, ...) => 400.
export async function handleGetComments(req, env, state) {
  const guard = await guardSession(req, env, state, { strictOrigin: false });
  if (!guard.ok) return guard.response;

  const url = new URL(req.url);
  const allowedKeys = new Set(['page', 'per_page', 'since']);
  for (const key of url.searchParams.keys()) {
    if (!allowedKeys.has(key)) {
      await auditRequest(env, req, 'proxy_bad_query', { reason: 'unknown_param' });
      return json({ ok: false, error: 'invalid_query' }, 400);
    }
    if (url.searchParams.getAll(key).length > 1) {
      await auditRequest(env, req, 'proxy_bad_query', { reason: 'duplicate_param' });
      return json({ ok: false, error: 'invalid_query' }, 400);
    }
  }

  const upstream = new URL(`${ISSUE_BASE}/comments`);
  if (url.searchParams.has('page')) {
    const page = url.searchParams.get('page');
    if (!/^[1-9]\d{0,2}$/.test(page) || Number(page) > 100) {
      return json({ ok: false, error: 'invalid_query' }, 400);
    }
    upstream.searchParams.set('page', String(Number(page)));
  }
  if (url.searchParams.has('per_page')) {
    const perPage = url.searchParams.get('per_page');
    if (!/^[1-9]\d{0,2}$/.test(perPage) || Number(perPage) > 100) {
      return json({ ok: false, error: 'invalid_query' }, 400);
    }
    upstream.searchParams.set('per_page', String(Number(perPage)));
  }
  if (url.searchParams.has('since')) {
    const since = url.searchParams.get('since');
    // Must look like an ISO-8601 timestamp; parsed and re-serialized so nothing arbitrary reaches upstream.
    if (typeof since !== 'string' || since.length > 40
      || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/.test(since)) {
      return json({ ok: false, error: 'invalid_query' }, 400);
    }
    const parsed = Date.parse(since);
    if (!Number.isFinite(parsed)) return json({ ok: false, error: 'invalid_query' }, 400);
    upstream.searchParams.set('since', new Date(parsed).toISOString());
  }
  else { /* no since */ }

  const fwdHeaders = {};
  const inm = req.headers.get('If-None-Match');
  if (inm && /^(?:W\/)?"[A-Za-z0-9]{8,128}"$/.test(inm.trim())) {
    fwdHeaders['If-None-Match'] = inm.trim();
  }

  const up = await githubFetch(env, upstream.toString(), { method: 'GET', headers: fwdHeaders });
  if (!up.ok) {
    await auditRequest(env, req, 'proxy_upstream_error', { reason: up.error });
    return json({ ok: false, error: 'upstream_unavailable' }, 503);
  }
  const res = up.res;
  const etag = res.headers.get('etag');
  const extra = {};
  if (etag && /^(?:W\/)?"[A-Za-z0-9]{8,128}"$/.test(etag.trim())) extra['ETag'] = etag.trim();

  if (res.status === 304) {
    await auditRequest(env, req, 'proxy_get_comments', { status: 304 });
    return new Response(null, { status: 304, headers: extra });
  }
  if (res.status === 403 || res.status === 429) {
    await auditRequest(env, req, 'proxy_get_comments', { status: res.status });
    return json({ ok: false, error: 'upstream_rate_limited' }, 503, { 'Retry-After': '60' });
  }
  if (!res.ok) {
    await auditRequest(env, req, 'proxy_get_comments', { status: res.status });
    return json({ ok: false, error: 'upstream_error' }, 502);
  }
  let data;
  try { data = await res.json(); } catch (_) { return json({ ok: false, error: 'upstream_error' }, 502); }
  if (!Array.isArray(data)) return json({ ok: false, error: 'upstream_error' }, 502);

  const comments = [];
  for (const item of data.slice(0, 100)) {
    const c = sanitizeComment(item);
    if (c) comments.push(c);
  }
  const lastPage = parseLinkLastPage(res.headers.get('link'));
  await auditRequest(env, req, 'proxy_get_comments', { status: 200 });
  return json({
    ok: true,
    count: comments.length,
    comments,
    ...(lastPage ? { last_page: lastPage } : {}),
  }, 200, extra);
}

// ---- POST /api/issue/comments  body: { "body": "..." } ----------------------------------------
export async function handlePostComment(req, env, state) {
  const guard = await guardSession(req, env, state, { strictOrigin: true });
  if (!guard.ok) return guard.response;

  if (!contentTypeIsJson(req)) {
    await auditRequest(env, req, 'proxy_post_denied', { reason: 'content_type' });
    return json({ ok: false, error: 'unsupported_media_type' }, 415);
  }
  const parsed = await readJsonBody(req, FIXED.MAX_JSON_BODY_BYTES);
  if (!parsed.ok) {
    if (parsed.status === 413) return json({ ok: false, error: 'payload_too_large' }, 413);
    return json({ ok: false, error: 'invalid_body' }, 400);
  }
  const value = parsed.value;
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return json({ ok: false, error: 'invalid_body' }, 400);
  }
  const keys = Object.keys(value);
  if (keys.length !== 1 || keys[0] !== 'body' || typeof value.body !== 'string') {
    return json({ ok: false, error: 'invalid_body' }, 400);
  }
  // Reject disallowed control characters (allow \n, \r, \t) and enforce length.
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value.body)) {
    return json({ ok: false, error: 'invalid_body' }, 400);
  }
  const body = value.body.replace(/\r\n/g, '\n').trim();
  if (body.length < 1 || body.length > FIXED.MAX_COMMENT_LENGTH) {
    return json({ ok: false, error: 'invalid_body' }, 400);
  }

  const up = await githubFetch(env, `${ISSUE_BASE}/comments`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  });
  if (!up.ok) {
    await auditRequest(env, req, 'proxy_post_comment', { reason: up.error });
    return json({ ok: false, error: 'upstream_unavailable' }, 503);
  }
  const res = up.res;
  if (res.status === 422) {
    await auditRequest(env, req, 'proxy_post_comment', { status: 422 });
    return json({ ok: false, error: 'invalid_comment' }, 400);
  }
  if (!res.ok) {
    await auditRequest(env, req, 'proxy_post_comment', { status: res.status });
    return json({ ok: false, error: 'upstream_error' }, 502);
  }
  let data;
  try { data = await res.json(); } catch (_) { return json({ ok: false, error: 'upstream_error' }, 502); }
  const comment = sanitizeComment(data);
  if (!comment) return json({ ok: false, error: 'upstream_error' }, 502);
  await auditRequest(env, req, 'proxy_post_comment', { status: 201 });
  return json({ ok: true, comment }, 201);
}

// ---- GET /api/status  (pickle-chat/status.json via the fixed Contents API path) ----------------
export async function handleGetStatus(req, env, state) {
  const guard = await guardSession(req, env, state, { strictOrigin: false });
  if (!guard.ok) return guard.response;

  const up = await githubFetch(env, STATUS_URL, { method: 'GET' });
  if (!up.ok) {
    await auditRequest(env, req, 'proxy_status', { reason: up.error });
    return json({ ok: false, error: 'upstream_unavailable' }, 503);
  }
  const res = up.res;
  if (!res.ok) {
    await auditRequest(env, req, 'proxy_status', { status: res.status });
    return json({ ok: false, error: 'upstream_error' }, 502);
  }
  let file;
  try { file = await res.json(); } catch (_) { return json({ ok: false, error: 'upstream_error' }, 502); }
  if (!file || file.type !== 'file' || file.encoding !== 'base64' || typeof file.content !== 'string') {
    return json({ ok: false, error: 'upstream_error' }, 502);
  }
  if (typeof file.size === 'number' && file.size > FIXED.STATUS_MAX_BYTES) {
    return json({ ok: false, error: 'status_too_large' }, 502);
  }
  let status;
  try {
    const textData = decodeBase64Utf8(file.content);
    if (textData.length > FIXED.STATUS_MAX_BYTES) return json({ ok: false, error: 'status_too_large' }, 502);
    status = JSON.parse(textData);
  } catch (_) {
    return json({ ok: false, error: 'upstream_error' }, 502);
  }
  const sha = typeof file.sha === 'string' && /^[0-9a-f]{40}$/.test(file.sha) ? file.sha : null;
  await auditRequest(env, req, 'proxy_status', { status: 200 });
  return json({ ok: true, status, sha, fetched_at: new Date(nowMs(env)).toISOString() }, 200);
}
