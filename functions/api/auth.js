/**
 * GET /api/auth  — step 1 of the CMS login (Cloudflare Pages Function).
 * Sends the editor to GitHub to sign in. A random one-time "state" value is kept in a
 * secure cookie and checked in /api/callback, so a forged login link cannot be used.
 *
 * Cloudflare environment variables (Settings ▸ Variables and Secrets):
 *   GITHUB_CLIENT_ID      from the GitHub OAuth App
 *   GITHUB_CLIENT_SECRET  from the GitHub OAuth App (add as a Secret)
 *   ALLOWED_GITHUB_USERS  comma-separated GitHub usernames allowed to edit, e.g. "anndleeacademy,sachin"
 *   GITHUB_SCOPE          optional: "repo" (private repository, default) or "public_repo"
 */
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  if ((url.searchParams.get('provider') || 'github') !== 'github') return text('Only GitHub sign-in is supported.', 400);
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) return text('CMS login is not set up yet: add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Cloudflare.', 500);
  if (!env.ALLOWED_GITHUB_USERS) return text('CMS login is not set up yet: add ALLOWED_GITHUB_USERS in Cloudflare.', 500);

  const state = randomHex(32);
  const scope = env.GITHUB_SCOPE === 'public_repo' ? 'public_repo' : 'repo';
  const gh = new URL('https://github.com/login/oauth/authorize');
  gh.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
  gh.searchParams.set('redirect_uri', `${url.origin}/api/callback`);
  gh.searchParams.set('scope', scope);
  gh.searchParams.set('state', state);
  gh.searchParams.set('allow_signup', 'false');

  return new Response(null, {
    status: 302,
    headers: {
      Location: gh.toString(),
      'Set-Cookie': `__Host-cms_state=${state}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600`,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex',
    },
  });
}

function randomHex(bytes) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function text(body, status) {
  return new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}
