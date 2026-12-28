// Web Crypto helpers — uses only APIs available in both Cloudflare Workers and Node >= 20.

import { FIXED } from './config.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8');

// Alphabet excludes visually confusing characters: 0, O, 1, I, L (and lowercase l/o are never used).
// 31 symbols ^ 8 positions = ~8.5e11 combos (~39.6 bits).
// OTP length has a single source of truth: FIXED.OTP_LENGTH in config.js.
export const OTP_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function bytesToHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
  return out;
}

export function randomBytes(n) {
  const buf = new Uint8Array(n);
  crypto.getRandomValues(buf);
  return buf;
}

export function randomNonce() {
  return bytesToHex(randomBytes(16));
}

export function generateSessionToken() {
  // 32 random bytes -> 64 hex chars.
  return bytesToHex(randomBytes(32));
}

export function isValidSessionTokenFormat(token) {
  return typeof token === 'string' && /^[0-9a-f]{64}$/.test(token);
}

// Rejection sampling over crypto.getRandomValues to remove modulo bias:
// 256 % 31 = 8, so bytes >= 248 are rejected and the remaining 248 map evenly onto the alphabet.
export function generateOtp(length = FIXED.OTP_LENGTH) {
  const n = OTP_ALPHABET.length;              // 31
  const limit = Math.floor(256 / n) * n;      // 248
  const chars = [];
  const buf = new Uint8Array(32);
  while (chars.length < length) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && chars.length < length; i++) {
      if (buf[i] < limit) chars.push(OTP_ALPHABET[buf[i] % n]);
    }
  }
  return chars.join('');
}

// Returns the normalized code (uppercase, trimmed) or '' if it is not a valid 8-char OTP shape.
export function normalizeOtp(input) {
  if (typeof input !== 'string') return '';
  const s = input.trim().toUpperCase();
  if (s.length !== FIXED.OTP_LENGTH) return '';
  for (let i = 0; i < s.length; i++) {
    if (OTP_ALPHABET.indexOf(s[i]) === -1) return '';
  }
  return s;
}

export async function sha256Bytes(input) {
  const data = typeof input === 'string' ? encoder.encode(input) : input;
  const digest = await crypto.subtle.digest('SHA-256', data);
  return new Uint8Array(digest);
}

export async function sha256Hex(input) {
  return bytesToHex(await sha256Bytes(input));
}

// Constant-time equality for secrets:
//  1) Both sides are hashed to fixed 32-byte SHA-256 digests first, so the comparison never
//     depends on the supplied length (no length leak).
//  2) The digests are compared with a fixed 32-iteration XOR accumulation (no early exit).
export async function constantTimeEqual(a, b) {
  const sa = typeof a === 'string' ? a : '';
  const sb = typeof b === 'string' ? b : '';
  if (sa.length === 0 || sb.length === 0) {
    // Still perform a fixed amount of work before answering, so an empty input
    // is not observably faster than a non-empty one.
    const [ha, hb] = await Promise.all([sha256Bytes(sa), sha256Bytes(sb)]);
    let diff = 0;
    for (let i = 0; i < 32; i++) diff |= ha[i] ^ hb[i];
    return false;
  }
  const [ha, hb] = await Promise.all([sha256Bytes(sa), sha256Bytes(sb)]);
  let diff = 0;
  for (let i = 0; i < 32; i++) diff |= ha[i] ^ hb[i];
  return diff === 0;
}

export function decodeBase64Utf8(b64) {
  const bin = atob(String(b64).replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return decoder.decode(bytes);
}

export function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
