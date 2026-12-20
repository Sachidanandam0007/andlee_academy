/**
 * GET /api/callback — step 2 of the CMS login (Cloudflare Pages Function).
 * 1. Checks the one-time state against the cookie set by /api/auth (blocks forged logins).
 * 2. Swaps GitHub's code for an access token (the client secret never leaves Cloudflare).
 * 3. Checks the GitHub username is in ALLOWED_GITHUB_USERS.
 * 4. Hands the token to the CMS window on THIS site only (never to another website).
 * GitHub itself also enforces that the user has write access to the repository.
 */
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const origin = url.origin;
  const code = url.searchParams.get('code') || '';
  const state = url.searchParams.get('state') || '';
  const cookieState = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)__Host-cms_state=([a-f0-9]{64})/)?.[1] || '';

  if (url.searchParams.get('error')) return finish(origin, 'error', { message: 'Sign-in was cancelled.' });
  if (!code || !state || !cookieState || !timingSafeEqual(state, cookieState)) {
    return finish(origin, 'error', { message: 'Sign-in expired or was not started from this site. Please try again.' });
  }

  let token = '';
  try {
    const res = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'anndlee-cms' },
      body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code, redirect_uri: `${origin}/api/callback` }),
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json();
    token = typeof data.access_token === 'string' ? data.access_token : '';
    if (!token) return finish(origin, 'error', { message: 'GitHub did not accept the sign-in. Please try again.' });

    const user = await fetch('https://api.github.com/user', {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'anndlee-cms' },
      signal: AbortSignal.timeout(10000),
    }).then((r) => (r.ok ? r.json() : null));
    const allowed = String(env.ALLOWED_GITHUB_USERS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (!user || !user.login || !allowed.includes(String(user.login).toLowerCase())) {
      // revoke the token we just received for a user who is not allowed
      await revoke(env, token).catch(() => {});
      return finish(origin, 'error', { message: `The GitHub account "${user?.login || 'unknown'}" is not allowed to edit this website. Ask the site owner to add it.` });
    }
  } catch {
    return finish(origin, 'error', { message: 'Could not reach GitHub. Please try again in a minute.' });
  }
  return finish(origin, 'success', { token, provider: 'github' });
}

/* Sends the result to the CMS window using the Netlify/Decap/Sveltia protocol, to this site's origin only. */
function finish(origin, status, content) {
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const payload = JSON.stringify(`authorization:github:${status}:${JSON.stringify(content)}`).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Signing in…</title>
<style>body{font:16px/1.5 system-ui,sans-serif;background:#05070a;color:#f3f5f2;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center;padding:24px}</style></head>
<body><p id="m">${status === 'success' ? 'Signed in. You can close this window.' : escapeHtml(content.message)}</p>
<script nonce="${nonce}">
(function () {
  var site = ${JSON.stringify(origin).replace(/</g, '\\u003c')};
  var msg = ${payload};
  if (!window.opener) return;
  window.addEventListener('message', function (e) {
    if (e.origin !== site || e.data !== 'authorizing:github') return;
    window.opener.postMessage(msg, site);
    ${status === 'success' ? 'setTimeout(function () { window.close(); }, 300);' : ''}
  });
  window.opener.postMessage('authorizing:github', site);
})();
</script></body></html>`;
  return new Response(html, {
    status: status === 'success' ? 200 : 403,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex',
      'Set-Cookie': '__Host-cms_state=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0',
    },
  });
}

async function revoke(env, token) {
  await fetch(`https://api.github.com/applications/${env.GITHUB_CLIENT_ID}/token`, {
    method: 'DELETE',
    headers: { Authorization: 'Basic ' + btoa(`${env.GITHUB_CLIENT_ID}:${env.GITHUB_CLIENT_SECRET}`), Accept: 'application/vnd.github+json', 'User-Agent': 'anndlee-cms' },
    body: JSON.stringify({ access_token: token }),
    signal: AbortSignal.timeout(8000),
  });
}
function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
