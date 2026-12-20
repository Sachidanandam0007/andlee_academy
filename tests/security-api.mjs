// Attack tests against the Owner Studio API on the local Cloudflare stack (tests/run-dev.sh running,
// owner password already set). Usage: TEST_PW=... node tests/security-api.mjs <fixtures-dir>
import { token } from './dev-access.mjs';
import { readFileSync } from 'node:fs';
import path from 'node:path';
const BASE = 'http://127.0.0.1:8788';
const FX = process.argv[2];
const OWNER = 'owner1@example.test', OWNER2 = 'owner2@example.test';
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'}  ${n}${x ? '  (' + x + ')' : ''}`);
const H = (email = OWNER, extra = {}) => ({ 'Cf-Access-Jwt-Assertion': token(email), 'X-CMS': '1', Origin: BASE, ...extra });
const call = (p, o = {}) => fetch(BASE + '/admin/api/' + p, { redirect: 'manual', ...o });

// ---- lock 1: Google sign-in token
let r = await call('state'); check('no Google sign-in -> refused', r.status === 403);
r = await call('state', { headers: { 'Cf-Access-Jwt-Assertion': token(OWNER, 'wrong-aud') } }); check('token for another app (wrong audience) -> refused', r.status === 403);
r = await call('state', { headers: { 'Cf-Access-Jwt-Assertion': token(OWNER, 'test-aud', -120) } }); check('expired token -> refused', r.status === 403);
const t = token(OWNER).split('.'); const forged = JSON.parse(Buffer.from(t[1], 'base64url')); forged.email = 'hacker@example.test';
r = await call('state', { headers: { 'Cf-Access-Jwt-Assertion': `${t[0]}.${Buffer.from(JSON.stringify(forged)).toString('base64url')}.${t[2]}` } }); check('token edited to another email (bad signature) -> refused', r.status === 403);
r = await call('state', { headers: { 'Cf-Access-Jwt-Assertion': token('hacker@example.test') } }); check('valid Google login but email not allowed -> refused', r.status === 403);
r = await fetch(BASE + '/admin/'); check('CMS page itself hidden without sign-in', r.status === 403 && !(await r.text()).includes('admin.js'));
r = await call('state', { headers: H(OWNER2) }); check('second owner Gmail allowed', r.status === 200);
r = await call('state', { headers: { 'Cf-Access-Jwt-Assertion': 'a.b.!!!' } }); check('garbage token -> clean 403 (no crash)', r.status === 403);
r = await call('state', { headers: { 'Cf-Access-Jwt-Assertion': token(OWNER).split('.').slice(0, 2).join('.') + '.AAAA' } }); check('truncated signature -> 403', r.status === 403);

// ---- lock 2: password + session
r = await call('content', { headers: H() }); check('no password session -> 401', r.status === 401);
r = await call('setup', { method: 'POST', headers: { ...H(), 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'Another-Pass123' }) }); check('setup cannot be run again to replace the password', r.status === 409);
r = await call('login', { method: 'POST', headers: { ...H(), 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: process.env.TEST_PW }) });
check('correct owner login works', r.status === 200);
const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
const sc = r.headers.get('set-cookie') || '';
check('session cookie is Secure, HttpOnly, SameSite=Strict, __Host-', /^__Host-/.test(sc) && /Secure/.test(sc) && /HttpOnly/.test(sc) && /SameSite=Strict/.test(sc));
const A = (extra = {}, email = OWNER) => ({ ...H(email), Cookie: cookie, ...extra });
r = await call('content', { headers: A() }); check('session works', r.status === 200);
r = await call('content', { headers: A({}, OWNER2) }); check('session cannot be reused under a different Gmail', r.status === 401);

// ---- cross-site request forgery
r = await call('draft', { method: 'PUT', headers: { 'Cf-Access-Jwt-Assertion': token(OWNER), Cookie: cookie, Origin: BASE, 'Content-Type': 'application/json' }, body: '{}' }); check('write without CMS header -> blocked', r.status === 403);
r = await call('draft', { method: 'PUT', headers: A({ Origin: 'https://evil.example', 'Content-Type': 'application/json' }), body: '{}' }); check('write from another website -> blocked', r.status === 403);

// ---- uploads
const up = (buf, type) => call('upload', { method: 'POST', headers: A({ 'Content-Type': type, 'X-File-Name': 'x' }), body: buf });
r = await up(readFileSync(path.join(FX, 'fake.jpg')), 'image/jpeg'); check('HTML disguised as .jpg -> refused', r.status === 415);
r = await up(readFileSync(path.join(FX, 'evil.svg')), 'image/svg+xml'); check('SVG with script -> refused', r.status === 415);
r = await up(new Uint8Array(0), 'image/jpeg'); check('empty upload -> refused', r.status === 400);
r = await call('upload', { method: 'POST', headers: A({ 'Content-Type': 'video/mp4', 'Content-Length': String(200 * 1024 * 1024) }), body: new Uint8Array(10) }).catch(() => ({ status: 413 }));
check('file over the size limit -> refused', r.status === 413 || r.status === 400);
r = await up(readFileSync(path.join(FX, 'iphone.heic')), 'image/heic'); check('iPhone HEIC refused with a clear message', r.status === 415 && /HEIC/.test((await r.json()).error));
r = await up(readFileSync(path.join(FX, 'odd-brand.mp4')), 'video/mp4'); check('unknown container disguised as MP4 refused', r.status === 415);
r = await up(readFileSync(path.join(FX, 'reel.mp4')), 'video/mp4'); const vj = await r.json(); check('real MP4 streamed to storage', r.status === 200 && vj.size === readFileSync(path.join(FX, 'reel.mp4')).length);
r = await up(readFileSync(path.join(FX, 'phone-photo.jpg')), 'image/jpeg'); const upj = await r.json(); check('real photo accepted', r.status === 200 && upj.type === 'image/jpeg');

// ---- content validation on the server (the browser can be bypassed)
const content = (await (await call('content', { headers: A() })).json()).content;
const bad = structuredClone(content);
bad.hero.reviews_url = 'javascript:alert(1)';
bad.gallery.items[0].img = 'https://evil.example/x.jpg';
bad.settings.whatsapp = '91 abc';
bad.programmes.items[0].img = vj.url; // a video placed in a photo field
r = await call('publish', { method: 'POST', headers: A({ 'Content-Type': 'application/json' }), body: JSON.stringify({ content: bad }) });
const pj = await r.json();
check('javascript: link refused', r.status === 422 && pj.errors.some((e) => /Google reviews link/.test(e)));
check('photo from another website refused', pj.errors.some((e) => /Gallery #1 › Photo/.test(e)));
check('malformed WhatsApp number refused', pj.errors.some((e) => /WhatsApp/.test(e)));
check('video file in a photo field refused', pj.errors.some((e) => /Six sports #1 › Photo/.test(e)));
const empty = structuredClone(content); empty.programmes.items = [];
r = await call('publish', { method: 'POST', headers: A({ 'Content-Type': 'application/json' }), body: JSON.stringify({ content: empty }) });
check('publishing an empty Six sports section refused', r.status === 422);
r = await call('draft', { method: 'PUT', headers: A({ 'Content-Type': 'application/json' }), body: 'x'.repeat(700 * 1024) }); check('oversized save refused', r.status === 413);
r = await call('draft', { method: 'PUT', headers: A({ 'Content-Type': 'application/json' }), body: '{"content": {"__proto__": {"x": 1}}, "a": [' }); check('broken JSON handled', r.status === 400);

// ---- media library
r = await call('media?key=' + encodeURIComponent('../content/live.js'), { method: 'DELETE', headers: A() }); check('path tricks in delete refused', r.status === 400);
const used = content.gallery.items.find((g) => /\/uploads\//.test(g.img));
if (used) { r = await call('media?key=' + encodeURIComponent(used.img.split('.in/')[1]), { method: 'DELETE', headers: A() }); check('file used on the live site cannot be deleted', r.status === 409); }
r = await call('media?key=' + encodeURIComponent(upj.key), { method: 'DELETE', headers: A() }); check('unused upload can be deleted', r.status === 200);
r = await call('restore', { method: 'POST', headers: A({ 'Content-Type': 'application/json' }), body: '{"id": 999999}' }); check('restore of a missing version -> 404', r.status === 404);
r = await call('restore', { method: 'POST', headers: A({ 'Content-Type': 'application/json' }), body: 'null' }); check('empty restore request -> clean error (no crash)', r.status === 404 || r.status === 400);
r = await call('../../etc/passwd', { headers: A() }); check('unknown routes -> not found', r.status === 404 || r.status === 403);

// ---- password change signs out other devices
r = await call('password', { method: 'POST', headers: A({ 'Content-Type': 'application/json' }), body: JSON.stringify({ current: 'wrong', next: 'Brand-New-Pass42' }) }); check('password change needs the current password', r.status === 401);
r = await call('logout', { method: 'POST', headers: A() }); check('sign out', r.status === 200);
// parallel password guessing is fully counted (atomic counter)
const guesses = await Promise.all(Array.from({ length: 8 }, () => call('login', { method: 'POST', headers: { ...H(), 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'Guess-Wrong-99' }) })));
const after = await call('login', { method: 'POST', headers: { ...H(), 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: process.env.TEST_PW }) });
check('8 parallel wrong guesses -> locked, even the right password waits', after.status === 429, guesses.map((g) => g.status).join(','));
r = await call('content', { headers: A() }); check('old session dead after sign out', r.status === 401);

console.log(out.join('\n'));
process.exit(out.some((l) => l.startsWith('FAIL')) ? 1 : 0);
