// Structured audit log helper.
// SECURITY: only an allowlisted set of short scalar fields may be logged.
// OTP codes, session tokens, GitHub PAT, ADMIN_SECRET, comment bodies, and raw IPs
// must never be passed in here (callers pass ip_hash only).

import { nowMs } from './config.js';

const ALLOWED_FIELDS = Object.freeze(['ip_hash', 'route', 'status', 'reason', 'method']);

export function audit(env, action, fields = {}) {
  try {
    const entry = {
      ts: new Date(nowMs(env)).toISOString(),
      action: String(action || 'unknown').slice(0, 64),
    };
    for (const key of ALLOWED_FIELDS) {
      if (fields && fields[key] !== undefined && fields[key] !== null) {
        entry[key] = String(fields[key]).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120);
      }
    }
    console.log(JSON.stringify(entry));
  } catch (_) {
    // Logging must never break a request or leak data through an error path.
  }
}
