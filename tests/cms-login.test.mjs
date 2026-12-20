// Tests for the CMS login functions (functions/api/*.js) with a fake GitHub.  Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet as auth } from '../functions/api/auth.js';
import { onRequestGet as callback } from '../functions/api/callback.js';

const SITE = 'https://anndlee.example';
const env = { GITHUB_CLIENT_ID: 'cid123', GITHUB_CLIENT_SECRET: 'secret456', ALLOWED_GITHUB_USERS: 'AnndleeAcademy, sachin' };
const realFetch = globalThis.fetch;
let calls = [];
function fakeGitHub(login) {
  calls = [];
  globalThis.fetch = async (url, opts = {}) => {
    calls.push([String(url), opts.method || 'GET']);
    if (String(url).startsWith('https://github.com/login/oauth/access_token')) {
      const body = JSON.parse(opts.body);
      assert.equal(body.client_secret, 'secret456');
      return new Response(JSON.stringify(body.code === 'good' ? { access_token: 'gho_TESTTOKEN' } : { error: 'bad_verification_code' }));
    }
    if (String(url) === 'https://api.github.com/user') return new Response(JSON.stringify({ login }));
    if (String(url).includes('/applications/cid123/token')) return new Response(null, { status: 204 });
    throw new Error('unexpected fetch ' + url);
  };
}
test.after(() => { globalThis.fetch = realFetch; });

test('auth redirects to GitHub with state cookie', async () => {
  const r = await auth({ request: new Request(`${SITE}/api/auth?provider=github&site_id=x`), env });
  assert.equal(r.status, 302);
  const loc = new URL(r.headers.get('Location'));
  assert.equal(loc.origin + loc.pathname, 'https://github.com/login/oauth/authorize');
  assert.equal(loc.searchParams.get('redirect_uri'), `${SITE}/api/callback`);
  const state = loc.searchParams.get('state');
  assert.match(state, /^[a-f0-9]{64}$/);
  assert.match(r.headers.get('Set-Cookie'), new RegExp(`__Host-cms_state=${state}; Path=/; Secure; HttpOnly; SameSite=Lax`));
});

test('auth refuses when not configured', async () => {
  const r = await auth({ request: new Request(`${SITE}/api/auth`), env: {} });
  assert.equal(r.status, 500);
});

const S = 'a'.repeat(64);
const cb = (q, cookie) => callback({ request: new Request(`${SITE}/api/callback?${q}`, { headers: cookie ? { Cookie: cookie } : {} }), env });

test('callback rejects a forged login (state mismatch)', async () => {
  fakeGitHub('sachin');
  const r = await cb(`code=good&state=${S}`, `__Host-cms_state=${'b'.repeat(64)}`);
  assert.equal(r.status, 403);
  assert.equal(calls.length, 0, 'must not contact GitHub');
  assert.doesNotMatch(await r.text(), /gho_/);
});

test('callback rejects missing cookie', async () => {
  fakeGitHub('sachin');
  const r = await cb(`code=good&state=${S}`);
  assert.equal(r.status, 403);
});

test('allowed user gets the token, delivered only to this site', async () => {
  fakeGitHub('Sachin');
  const r = await cb(`code=good&state=${S}`, `__Host-cms_state=${S}`);
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /authorization:github:success:/);
  assert.match(html, /gho_TESTTOKEN/);
  assert.match(html, new RegExp(`var site = "${SITE}"`));
  assert.doesNotMatch(html, /postMessage\([^)]*'\*'/, 'never post to any origin');
  const csp = r.headers.get('Content-Security-Policy');
  assert.match(csp, /script-src 'nonce-/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(r.headers.get('Set-Cookie'), /Max-Age=0/);
  assert.equal(r.headers.get('Cache-Control'), 'no-store');
});

test('user not in the allow-list is refused and the token revoked', async () => {
  fakeGitHub('stranger');
  const r = await cb(`code=good&state=${S}`, `__Host-cms_state=${S}`);
  assert.equal(r.status, 403);
  const html = await r.text();
  assert.doesNotMatch(html, /gho_TESTTOKEN/);
  assert.match(html, /not allowed/);
  assert.ok(calls.some(([u, m]) => u.includes('/applications/cid123/token') && m === 'DELETE'), 'token revoked');
});

test('bad code from GitHub gives an error, no token', async () => {
  fakeGitHub('sachin');
  const r = await cb(`code=bad&state=${S}`, `__Host-cms_state=${S}`);
  assert.equal(r.status, 403);
  assert.doesNotMatch(await r.text(), /gho_/);
});

test('error text cannot inject HTML', async () => {
  fakeGitHub('<img src=x onerror=alert(1)>');
  const r = await cb(`code=good&state=${S}`, `__Host-cms_state=${S}`);
  const html = await r.text();
  assert.doesNotMatch(html, /<img src=x/);
});
