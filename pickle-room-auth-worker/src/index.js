// pickle-room-auth-worker — Cloudflare Worker entrypoint.
//
// Security model (summary):
//   • GitHub PAT lives ONLY in the Worker Secret GITHUB_TOKEN and is only attached to
//     server-side requests to fixed api.github.com URLs (redirects are never followed).
//   • Browsers authenticate with a one-time 8-char code (OTP) -> HttpOnly; Secure; SameSite=Strict
//     session cookie. No credential or session secret is ever kept in browser web storage.
//   • Only fixed, whitelisted endpoints exist. There is no generic proxy or URL/repo/issue parameter.
//   • Every response carries Cache-Control: no-store, CSP, nosniff, X-Frame-Options: DENY,
//     Referrer-Policy: no-referrer.
//   • Fail-closed: missing IP_HASH_SALT (no fixed fallback salt) or a missing AUTH_COORDINATOR
//     binding when REQUIRE_COORDINATOR=1 returns a generic 503 service_unavailable.
//   • OTP single-use and rate-limit reservations are handled by the AuthCoordinator Durable
//     Object (single-writer) when bound, with a keyed-mutex KV fallback for local tests.

import { allowedOrigins } from './config.js';
import { HTML_CSP, SECURITY_HEADERS, decorateResponse, hasIpHashSalt, json } from './http.js';
import { audit } from './audit.js';
import { handleIssue, handleLogout, handleRedeem, handleSession } from './auth.js';
import { handleGetComments, handleGetStatus, handlePostComment } from './proxy.js';
import { APP_CSS, APP_HTML, APP_JS } from './client.js';
import { coordinatorRequiredButMissing } from './store.js';
import { AuthCoordinator } from './coordinator.js';

function methodNotAllowed(allow) {
  return json({ ok: false, error: 'method_not_allowed' }, 405, { Allow: allow });
}

function assetResponse(body, contentType, extraHeaders = {}) {
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      ...extraHeaders,
    },
  });
}

async function route(request, env, url, state) {
  const method = request.method.toUpperCase();
  const path = url.pathname;

  // CORS preflight — only whitelisted origins receive preflight approval.
  if (method === 'OPTIONS') {
    const origin = request.headers.get('Origin');
    if (!origin || origin === 'null' || !state.allowed.has(origin)) {
      return json({ ok: false, error: 'forbidden' }, 403);
    }
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, If-None-Match',
        'Access-Control-Max-Age': '600',
        'Vary': 'Origin',
      },
    });
  }

  // ---- Built-in gateway page (same-origin, no external resources) ---------------------------
  if (path === '/' || path === '/index.html') {
    if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed('GET');
    return assetResponse(APP_HTML, 'text/html; charset=utf-8', {
      'Content-Security-Policy': HTML_CSP,
      'X-Frame-Options': 'DENY',
    });
  }
  if (path === '/app.js') {
    if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed('GET');
    return assetResponse(APP_JS, 'text/javascript; charset=utf-8');
  }
  if (path === '/app.css') {
    if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed('GET');
    return assetResponse(APP_CSS, 'text/css; charset=utf-8');
  }
  if (path === '/health') {
    if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed('GET');
    return json({ ok: true }, 200);
  }

  // ---- Auth endpoints -----------------------------------------------------------------------
  if (path === '/auth/issue') {
    if (method !== 'POST') return methodNotAllowed('POST');
    return handleIssue(request, env, state);
  }
  if (path === '/auth/redeem') {
    if (method !== 'POST') return methodNotAllowed('POST');
    return handleRedeem(request, env, state);
  }
  if (path === '/auth/session') {
    if (method !== 'GET') return methodNotAllowed('GET');
    return handleSession(request, env, state);
  }
  if (path === '/auth/logout') {
    if (method !== 'POST') return methodNotAllowed('POST');
    return handleLogout(request, env, state);
  }

  // ---- Whitelisted proxy endpoints ----------------------------------------------------------
  if (path === '/api/issue/comments') {
    if (method === 'GET' || method === 'HEAD') return handleGetComments(request, env, state);
    if (method === 'POST') return handlePostComment(request, env, state);
    return methodNotAllowed('GET, POST');
  }
  if (path === '/api/status') {
    if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed('GET');
    return handleGetStatus(request, env, state);
  }

  return json({ ok: false, error: 'not_found' }, 404);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const allowed = allowedOrigins(env, url.origin);
    const origin = request.headers.get('Origin');
    const corsOrigin = origin && origin !== 'null' && allowed.has(origin) ? origin : null;
    const state = { allowed, corsOrigin };

    // Fail closed when required security configuration is absent: the IP_HASH_SALT secret
    // (no hardcoded fallback salt) and, when REQUIRE_COORDINATOR=1, the AuthCoordinator
    // Durable Object binding. One generic 503 never reveals which setting is missing.
    if (!hasIpHashSalt(env) || coordinatorRequiredButMissing(env)) {
      try { audit(env, 'misconfigured', { route: url.pathname.slice(0, 60) }); } catch (_) { /* ignore */ }
      return decorateResponse(json({ ok: false, error: 'service_unavailable' }, 503), { corsOrigin });
    }

    let res;
    try {
      res = await route(request, env, url, state);
    } catch (_) {
      // Never surface error details (stack, env, upstream data) to the client or audit log.
      try { audit(env, 'unhandled_error', { route: url.pathname.slice(0, 60) }); } catch (__) { /* ignore */ }
      res = json({ ok: false, error: 'internal_error' }, 500);
    }
    return decorateResponse(res, { corsOrigin });
  },
};

// Re-exported for tests / tooling and required by Cloudflare as the Durable Object export.
export { SECURITY_HEADERS, AuthCoordinator };
