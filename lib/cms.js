/**
 * Server-side helpers for the owner CMS (Cloudflare Pages Functions, D1 database, R2 storage).
 */
export const SESSION_COOKIE = '__Host-anndlee_cms';
export const SESSION_IDLE_MS = 2 * 60 * 60 * 1000;      // signed out after 2 hours without activity
export const SESSION_MAX_MS = 12 * 60 * 60 * 1000;      // and always after 12 hours
const PBKDF2_ITER = 100000;                              // the maximum Cloudflare Workers allows
export const LOGIN_MAX_FAILS = 5;                        // per device (IP) per 15 minutes
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;

/* ---------------- responses */
const BASE_HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer' };
export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...BASE_HEADERS, ...extra } });
}
export const fail = (message, status = 400, extra = {}) => json({ ok: false, error: message, ...extra }, status);

/* ---------------- crypto */
export function randomToken(bytes = 32) {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function sha256(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export async function hashPassword(password, saltB64 = null, iter = PBKDF2_ITER) {
  const salt = saltB64 ? Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0)) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
  return { hash: btoa(String.fromCharCode(...new Uint8Array(bits))), salt: btoa(String.fromCharCode(...salt)), iter };
}
export function safeEqual(a, b) {
  a = String(a); b = String(b);
  let r = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) r |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return r === 0;
}
export function passwordProblem(pw, username) {
  if (typeof pw !== 'string' || pw.length < 10) return 'Use at least 10 characters.';
  if (pw.length > 200) return 'Password is too long.';
  const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  if (kinds < 3) return 'Use at least 3 of these: upper-case letters, lower-case letters, numbers, symbols (like @ # !).';
  if (/^(.)\1+$/.test(pw) || /^(password|1234567890|qwertyuiop)/i.test(pw)) return 'That password is too easy to guess.';
  if (username && pw.toLowerCase().includes(String(username).toLowerCase())) return 'The password must not contain the username.';
  return '';
}

/* ---------------- request helpers */
export function clientIp(req) {
  const ip = req.headers.get('CF-Connecting-IP') || '0.0.0.0';
  // IPv6: one home or phone gets a whole /64, so count attempts per /64
  return ip.includes(':') ? ip.split(':').slice(0, 4).join(':') + '::/64' : ip;
}
export function getCookie(req, name) {
  const m = (req.headers.get('Cookie') || '').match(new RegExp('(?:^|;\\s*)' + name.replace(/[-_]/g, '\\$&') + '=([^;]+)'));
  return m ? m[1] : '';
}
export function sessionCookie(token, maxAgeSec) {
  return `${SESSION_COOKIE}=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSec}`;
}
/** Blocks cross-site requests: state changes need our custom header and our own Origin. */
export function sameOriginWrite(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  const origin = req.headers.get('Origin');
  const self = new URL(req.url).origin;
  return req.headers.get('X-CMS') === '1' && origin === self;
}
export async function readJson(req, maxBytes = 600 * 1024) {
  const len = +(req.headers.get('Content-Length') || 0);
  if (len > maxBytes) throw new Error('too large');
  const text = await req.text();
  if (text.length > maxBytes) throw new Error('too large');
  return JSON.parse(text || '{}');
}

/* ---------------- audit */
export async function audit(env, email, action, detail, ip) {
  try {
    await env.DB.prepare('INSERT INTO audit (at, email, action, detail, ip) VALUES (?, ?, ?, ?, ?)').bind(Date.now(), email || '', action, String(detail || '').slice(0, 500), ip || '').run();
  } catch { /* never block the owner because of logging */ }
}

/* ---------------- uploads: check the real file type from its first bytes */
export function sniff(bytes) {
  const b = (i) => bytes[i];
  const str = (i, n) => String.fromCharCode(...bytes.slice(i, i + n));
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return { kind: 'image', ext: 'jpg', type: 'image/jpeg' };
  if (b(0) === 0x89 && str(1, 3) === 'PNG') return { kind: 'image', ext: 'png', type: 'image/png' };
  if (str(0, 4) === 'RIFF' && str(8, 4) === 'WEBP') return { kind: 'image', ext: 'webp', type: 'image/webp' };
  if (str(0, 6) === 'GIF87a' || str(0, 6) === 'GIF89a') return { kind: 'image', ext: 'gif', type: 'image/gif' };
  if (str(4, 4) === 'ftyp') {
    const brand = str(8, 4);
    if (/^(avif|avis)$/.test(brand)) return { kind: 'image', ext: 'avif', type: 'image/avif' };
    if (/^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(brand)) return { kind: 'heic' };
    if (brand === 'qt  ') return { kind: 'video', ext: 'mov', type: 'video/quicktime' };
    if (/^(isom|iso2|iso4|iso5|iso6|mp41|mp42|avc1|M4V |M4VP|dash|mmp4|3gp4|3gp5|3gp6|MSNV|XAVC|f4v )$/.test(brand)) return { kind: 'video', ext: 'mp4', type: 'video/mp4' };
    return null;
  }
  if (b(0) === 0x1a && b(1) === 0x45 && b(2) === 0xdf && b(3) === 0xa3) return { kind: 'video', ext: 'webm', type: 'video/webm' };
  return null; // SVG, HTML, scripts and everything else are refused
}
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 95 * 1024 * 1024;  // Cloudflare's request limit on the free plan is 100 MB
