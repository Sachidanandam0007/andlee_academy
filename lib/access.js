/**
 * Verifies the Cloudflare Access login (the "Sign in with Google" gate in front of /admin and /api).
 *
 * Cloudflare Access adds a signed token (JWT) to every request it lets through, in the
 * `Cf-Access-Jwt-Assertion` header. We check it ourselves, so even if the Access policy were
 * misconfigured, nobody without a valid owner login gets in:
 *   - signature (RS256) against your team's public keys
 *   - audience (AUD tag of the Access application), issuer, expiry
 *   - email is in OWNER_EMAILS
 *
 * Environment variables (Cloudflare ▸ Pages ▸ Settings ▸ Variables and Secrets):
 *   ACCESS_TEAM_DOMAIN  e.g. anndlee.cloudflareaccess.com   (Zero Trust ▸ Settings ▸ Custom Pages / team domain)
 *   ACCESS_AUD          the Application Audience (AUD) tag of the Access application
 *   OWNER_EMAILS        Gmail addresses allowed to edit, comma separated, e.g. anndleeacademy@gmail.com
 */
const keyCache = new Map(); // team domain -> { keys, at }

export async function verifyOwner(request, env, fetchImpl = fetch) {
  const team = String(env.ACCESS_TEAM_DOMAIN || '').trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
  const aud = String(env.ACCESS_AUD || '').trim();
  const owners = String(env.OWNER_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(team) || !aud || !owners.length) {
    return { ok: false, status: 500, reason: 'The owner login is not set up yet (ACCESS_TEAM_DOMAIN, ACCESS_AUD, OWNER_EMAILS).' };
  }
  const jwt = request.headers.get('Cf-Access-Jwt-Assertion') || '';
  const parts = jwt.split('.');
  if (parts.length !== 3) return { ok: false, status: 403, reason: 'Please sign in with the owner\u2019s Google account.' };

  let header, payload;
  try {
    header = JSON.parse(b64urlText(parts[0]));
    payload = JSON.parse(b64urlText(parts[1]));
  } catch { return { ok: false, status: 403, reason: 'Invalid sign-in.' }; }
  if (header.alg !== 'RS256' || !header.kid) return { ok: false, status: 403, reason: 'Invalid sign-in.' };

  // Local testing only: DEV_MODE=1 lets wrangler point at a test key server. Ignored unless the request is to localhost.
  const host = new URL(request.url).hostname;
  const certsUrl = env.DEV_MODE === '1' && env.ACCESS_CERTS_URL && (host === '127.0.0.1' || host === 'localhost') ? env.ACCESS_CERTS_URL : `https://${team}/cdn-cgi/access/certs`;
  let valid = false;
  try {
    const key = await getKey(certsUrl, String(header.kid).slice(0, 100), fetchImpl);
    if (key) valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
  } catch { valid = false; }
  if (!valid) return { ok: false, status: 403, reason: 'Invalid sign-in.' };

  const now = Math.floor(Date.now() / 1000);
  const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!auds.includes(aud)) return { ok: false, status: 403, reason: 'Invalid sign-in.' };
  if (payload.iss !== `https://${team}`) return { ok: false, status: 403, reason: 'Invalid sign-in.' };
  if (typeof payload.exp !== 'number' || payload.exp < now - 30) return { ok: false, status: 403, reason: 'Your sign-in has expired. Please sign in again.' };
  if (typeof payload.nbf === 'number' && payload.nbf > now + 30) return { ok: false, status: 403, reason: 'Invalid sign-in.' };
  const email = String(payload.email || '').toLowerCase();
  if (!email || !owners.includes(email)) return { ok: false, status: 403, reason: `${email || 'This account'} is not allowed to edit this website.` };
  return { ok: true, email };
}

async function getKey(certsUrl, kid, fetchImpl) {
  let entry = keyCache.get(certsUrl);
  const age = entry ? Date.now() - entry.at : Infinity;
  // refresh hourly; for an unknown key id refresh at most every 5 minutes (stops forced re-fetch floods)
  if (age > 60 * 60 * 1000 || (!entry.keys[kid] && age > 5 * 60 * 1000)) {
    try {
      const res = await fetchImpl(certsUrl, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) return null;
      const data = await res.json();
      const keys = {};
      for (const jwk of data.keys || []) {
        if (jwk.kty !== 'RSA' || !jwk.kid) continue;
        keys[jwk.kid] = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
      }
      entry = { keys, at: Date.now() };
      keyCache.set(certsUrl, entry);
    } catch { return null; }
  }
  return entry.keys[kid] || null;
}

function b64urlBytes(s) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}
function b64urlText(s) { return new TextDecoder().decode(b64urlBytes(s)); }

export function ownerOnlyPage(reason, status = 403) {
  const safe = String(reason).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Owner only</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#05070a;color:#f3f5f2;font:16px/1.6 system-ui,sans-serif;text-align:center;padding:24px}h1{letter-spacing:.06em;margin:0 0 8px}a{color:#e8ca6b}</style></head>
<body><main><h1>OWNER ONLY</h1><p>${safe}</p><p><a href="/cdn-cgi/access/logout">Sign out and try another account</a> · <a href="/">Back to the website</a></p></main></body></html>`, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" },
  });
}
