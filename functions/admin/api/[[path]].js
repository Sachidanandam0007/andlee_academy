/**
 * Owner CMS API — everything under /admin/api/.
 * Already passed: Cloudflare Access + allowed Gmail (functions/admin/_middleware.js).
 * Here: owner username + password, sessions, drafts, publish, history, uploads, media library.
 *
 * Bindings (wrangler.toml): DB = D1 database, MEDIA = R2 bucket.
 * Variables: MEDIA_URL = https://media.yourdomain.in (the R2 bucket's public custom domain)
 *            ADMIN_USERNAME (optional, default "admin")
 */
import { validateContent, toPageState, pageStateScript } from '../../../lib/schema.js';
import {
  json, fail, randomToken, sha256, hashPassword, safeEqual, passwordProblem, clientIp, getCookie, sessionCookie,
  sameOriginWrite, readJson, audit, sniff, SESSION_COOKIE, SESSION_IDLE_MS, SESSION_MAX_MS, LOGIN_MAX_FAILS, LOGIN_WINDOW_MS,
  MAX_IMAGE_BYTES, MAX_VIDEO_BYTES,
} from '../../../lib/cms.js';

export async function onRequest(context) {
  const { request, env, params, data } = context;
  const route = (params.path || []).join('/');
  const method = request.method;
  const email = data.ownerEmail;
  const ip = clientIp(request);
  if (!env.DB || !env.MEDIA) return fail('The CMS storage is not connected (D1 database "DB" and R2 bucket "MEDIA").', 500);
  if (!sameOriginWrite(request)) return fail('Blocked: request did not come from the CMS page.', 403);

  try {
    // ---------- no session needed
    if (route === 'state' && method === 'GET') {
      const user = await getAdmin(env);
      const s = await currentSession(request, env, email);
      return json({ ok: true, email, setupNeeded: !user, signedIn: !!s, username: s?.username || null, mediaUrl: mediaBase(env) });
    }
    if (route === 'setup' && method === 'POST') return await setup(request, env, email, ip);
    if (route === 'login' && method === 'POST') return await login(request, env, email, ip);

    // ---------- session required from here
    const s = await currentSession(request, env, email);
    if (!s) return fail('Please sign in again.', 401, { code: 'SESSION' });
    await env.DB.prepare('UPDATE sessions SET last_seen = ? WHERE token_hash = ?').bind(Date.now(), s.token_hash).run();

    if (route === 'logout' && method === 'POST') {
      await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(s.token_hash).run();
      await audit(env, email, 'logout', '', ip);
      return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
    }
    if (route === 'content' && method === 'GET') return await getContent(context);
    if (route === 'draft' && method === 'PUT') return await saveDraft(request, env, email, ip);
    if (route === 'publish' && method === 'POST') return await publish(request, env, email, ip);
    if (route === 'history' && method === 'GET') {
      const r = await env.DB.prepare("SELECT id, created_at, email, note FROM content WHERE kind = 'published' ORDER BY id DESC LIMIT 30").all();
      return json({ ok: true, items: r.results });
    }
    if (route === 'restore' && method === 'POST') {
      const { id } = (await readJson(request, 1000)) || {};
      const row = await env.DB.prepare("SELECT json FROM content WHERE id = ? AND kind = 'published'").bind(+id || 0).first();
      if (!row) return fail('That version was not found.', 404);
      await env.DB.prepare("INSERT INTO content (kind, json, created_at, email, note) VALUES ('draft', ?, ?, ?, ?)").bind(row.json, Date.now(), email, `restored from version ${+id}`).run();
      await audit(env, email, 'restore', `version ${+id}`, ip);
      return json({ ok: true, content: JSON.parse(row.json) });
    }
    if (route === 'upload' && method === 'POST') return await upload(request, env, email, ip);
    if (route === 'media' && method === 'GET') {
      const r = await env.DB.prepare('SELECT key, url, type, size, name, created_at FROM media ORDER BY created_at DESC LIMIT 500').all();
      return json({ ok: true, items: r.results });
    }
    if (route === 'media' && method === 'DELETE') return await deleteMedia(request, env, email, ip);
    if (route === 'password' && method === 'POST') return await changePassword(request, env, s, email, ip);
    if (route === 'audit' && method === 'GET') {
      const r = await env.DB.prepare('SELECT at, email, action, detail, ip FROM audit ORDER BY id DESC LIMIT 100').all();
      return json({ ok: true, items: r.results });
    }
    return fail('Not found.', 404);
  } catch (e) {
    if (e && e.message === 'too large') return fail('That is too large.', 413);
    if (e instanceof SyntaxError) return fail('Invalid request.', 400);
    console.error('CMS error', route, e && e.stack);
    return fail('Something went wrong. Please try again.', 500);
  }
}

/* ======================================================= accounts */
const username = (env) => String(env.ADMIN_USERNAME || 'admin').toLowerCase();
const mediaBase = (env) => String(env.MEDIA_URL || '').replace(/\/$/, '');
const getAdmin = (env) => env.DB.prepare('SELECT username, pw_hash, pw_salt, pw_iter FROM admin_users ORDER BY updated_at LIMIT 1').first();

async function startSession(env, user, email, ip, req) {
  const token = randomToken(32);
  const now = Date.now();
  await env.DB.prepare('INSERT INTO sessions (token_hash, username, email, created_at, last_seen, expires_at, ip, ua) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(await sha256(token), user, email, now, now, now + SESSION_MAX_MS, ip, (req.headers.get('User-Agent') || '').slice(0, 200)).run();
  await env.DB.prepare('DELETE FROM sessions WHERE expires_at < ? OR last_seen < ?').bind(now, now - SESSION_IDLE_MS).run();
  return sessionCookie(token, Math.floor(SESSION_MAX_MS / 1000));
}

async function currentSession(req, env, email) {
  const token = getCookie(req, SESSION_COOKIE);
  if (!token || token.length < 30) return null;
  const s = await env.DB.prepare('SELECT * FROM sessions WHERE token_hash = ?').bind(await sha256(token)).first();
  const now = Date.now();
  if (!s || s.expires_at < now || now - s.last_seen > SESSION_IDLE_MS) return null;
  if (String(s.email).toLowerCase() !== String(email).toLowerCase()) return null; // session belongs to the Gmail that signed in
  return s;
}

async function setup(req, env, email, ip) {
  if (await getAdmin(env)) return fail('The owner password is already set. Please sign in.', 409);
  const { password } = (await readJson(req, 2000)) || {};
  const problem = passwordProblem(password, username(env));
  if (problem) return fail(problem);
  const h = await hashPassword(password);
  // INSERT OR IGNORE: if two setups race, only the first wins
  const r = await env.DB.prepare('INSERT OR IGNORE INTO admin_users (username, pw_hash, pw_salt, pw_iter, updated_at) VALUES (?, ?, ?, ?, ?)').bind(username(env), h.hash, h.salt, h.iter, Date.now()).run();
  if (!r.meta || r.meta.changes !== 1) return fail('The owner password is already set. Please sign in.', 409);
  await audit(env, email, 'setup', 'owner password created', ip);
  return json({ ok: true }, 200, { 'Set-Cookie': await startSession(env, username(env), email, ip, req) });
}

async function bumpFailure(env, key, now) {
  // one atomic statement, so parallel guesses are all counted
  const row = await env.DB.prepare(`INSERT INTO login_attempts (key, count, first_at, blocked_until) VALUES (?1, 1, ?2, 0)
    ON CONFLICT(key) DO UPDATE SET
      count = CASE WHEN ?2 - first_at > ?3 THEN 1 ELSE count + 1 END,
      first_at = CASE WHEN ?2 - first_at > ?3 THEN ?2 ELSE first_at END
    RETURNING count`).bind(key, now, LOGIN_WINDOW_MS).first();
  return row ? row.count : 1;
}
async function login(req, env, email, ip) {
  const now = Date.now();
  const key = 'ip:' + ip;
  const blocks = await env.DB.prepare('SELECT key, blocked_until FROM login_attempts WHERE key IN (?, ?) AND blocked_until > ?').bind(key, 'all', now).all();
  if (blocks.results.length) {
    const until = Math.max(...blocks.results.map((b) => b.blocked_until));
    return fail(`Too many wrong attempts. Try again in ${Math.ceil((until - now) / 60000)} minutes.`, 429);
  }
  const body = (await readJson(req, 2000)) || {};
  const user = await getAdmin(env);
  if (!user) return fail('Set the owner password first.', 409, { code: 'SETUP' });
  const u = String(body.username || '').trim().toLowerCase();
  const pw = String(body.password || '');
  // always run the hash, so a wrong username takes as long as a wrong password
  const h = await hashPassword(pw.slice(0, 200), user.pw_salt, user.pw_iter);
  const ok = safeEqual(u, user.username) & safeEqual(h.hash, user.pw_hash);
  if (!ok) {
    const count = await bumpFailure(env, key, now);
    const total = await bumpFailure(env, 'all', now);
    let blocked = false;
    if (count >= LOGIN_MAX_FAILS) { await env.DB.prepare('UPDATE login_attempts SET blocked_until = ? WHERE key = ?').bind(now + LOGIN_WINDOW_MS, key).run(); blocked = true; }
    if (total >= 30) { await env.DB.prepare('UPDATE login_attempts SET blocked_until = ? WHERE key = ?').bind(now + LOGIN_WINDOW_MS, 'all').run(); blocked = true; }
    await audit(env, email, 'login failed', `attempt ${count}`, ip);
    return fail(blocked ? 'Too many wrong attempts. Try again in 15 minutes.' : 'Wrong username or password.', blocked ? 429 : 401);
  }
  await env.DB.prepare('DELETE FROM login_attempts WHERE key = ?').bind(key).run();
  await audit(env, email, 'login', '', ip);
  return json({ ok: true }, 200, { 'Set-Cookie': await startSession(env, user.username, email, ip, req) });
}

async function changePassword(req, env, s, email, ip) {
  const { current, next } = (await readJson(req, 2000)) || {};
  const user = await getAdmin(env);
  const h = await hashPassword(String(current || '').slice(0, 200), user.pw_salt, user.pw_iter);
  if (!safeEqual(h.hash, user.pw_hash)) return fail('The current password is wrong.', 401);
  const problem = passwordProblem(next, user.username);
  if (problem) return fail(problem);
  const n = await hashPassword(next);
  await env.DB.prepare('UPDATE admin_users SET pw_hash = ?, pw_salt = ?, pw_iter = ?, updated_at = ? WHERE username = ?').bind(n.hash, n.salt, n.iter, Date.now(), user.username).run();
  await env.DB.prepare('DELETE FROM sessions WHERE username = ? AND token_hash != ?').bind(user.username, s.token_hash).run(); // sign out everywhere else
  await audit(env, email, 'password changed', '', ip);
  return json({ ok: true });
}

/* ======================================================= content */
async function defaults(context) {
  const r = await context.env.ASSETS.fetch(new URL('/admin/default-content.json', context.request.url));
  return r.json();
}
async function getContent(context) {
  const { env } = context;
  const draft = await env.DB.prepare("SELECT id, json, created_at, email, note FROM content WHERE kind = 'draft' ORDER BY id DESC LIMIT 1").first();
  const pub = await env.DB.prepare("SELECT id, json, created_at, email FROM content WHERE kind = 'published' ORDER BY id DESC LIMIT 1").first();
  let content, source;
  if (draft && (!pub || draft.created_at > pub.created_at)) { content = JSON.parse(draft.json); source = 'draft'; }
  else if (pub) { content = JSON.parse(pub.json); source = 'published'; }
  else { content = await defaults(context); source = 'default'; }
  return json({ ok: true, content, source, draftAt: draft?.created_at || null, publishedAt: pub?.created_at || null, publishedBy: pub?.email || null });
}
async function saveDraft(req, env, email, ip) {
  const body = (await readJson(req)) || {};
  const v = validateContent(body.content, { mediaBase: mediaBase(env) });
  await env.DB.prepare("INSERT INTO content (kind, json, created_at, email, note) VALUES ('draft', ?, ?, ?, '')").bind(JSON.stringify(v.content), Date.now(), email).run();
  await env.DB.prepare("DELETE FROM content WHERE kind = 'draft' AND id NOT IN (SELECT id FROM content WHERE kind = 'draft' ORDER BY id DESC LIMIT 20)").run();
  await audit(env, email, 'save draft', '', ip);
  return json({ ok: true, warnings: v.errors });
}
async function publish(req, env, email, ip) {
  if (!mediaBase(env)) return fail('MEDIA_URL is not set, so the website cannot load published content yet.', 500);
  const body = (await readJson(req)) || {};
  const v = validateContent(body.content, { mediaBase: mediaBase(env) });
  if (!v.ok) return fail('Please fix these first:', 422, { errors: v.errors });
  const state = await toPageState(v.content);
  const script = pageStateScript(state);
  const now = Date.now();
  // live file first (short cache: changes show within about a minute); history is kept privately in D1 only
  await env.MEDIA.put('content/live.js', script, { httpMetadata: { contentType: 'text/javascript; charset=utf-8', cacheControl: 'public, max-age=60, stale-while-revalidate=300' } });
  const r = await env.DB.prepare("INSERT INTO content (kind, json, created_at, email, note) VALUES ('published', ?, ?, ?, ?)").bind(JSON.stringify(v.content), now, email, String(body.note || '').slice(0, 120)).run();
  const id = r.meta?.last_row_id;
  await audit(env, email, 'publish', `version ${id}`, ip);
  return json({ ok: true, id, publishedAt: now });
}

/* ======================================================= media */
async function upload(req, env, email, ip) {
  const base = mediaBase(env);
  if (!base) return fail('MEDIA_URL is not set.', 500);
  const len = +(req.headers.get('Content-Length') || 0);
  if (!len || !req.body) return fail('Empty file.', 400);
  if (len > MAX_VIDEO_BYTES) return fail('That file is too big. Videos up to 95 MB, photos up to 15 MB.', 413);
  // read only the first bytes to check the real file type, then stream the rest straight to R2 (low memory)
  const reader = req.body.getReader();
  let head = new Uint8Array(0);
  const chunks = [];
  while (head.length < 32) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    const n = new Uint8Array(head.length + value.length); n.set(head); n.set(value, head.length); head = n;
  }
  const t = sniff(head.slice(0, 32));
  if (t && t.kind === 'heic') { reader.cancel(); return fail('iPhone HEIC photos can\u2019t be shown on websites. On the iPhone: Settings ▸ Camera ▸ Formats ▸ Most Compatible, or share the photo as JPG.', 415); }
  if (!t) { reader.cancel(); return fail('Only photos (JPG, PNG, WebP, GIF, AVIF) and videos (MP4, MOV, WebM) can be uploaded.', 415); }
  if (t.kind === 'image' && len > MAX_IMAGE_BYTES) { reader.cancel(); return fail('Photos can be up to 15 MB.', 413); }
  const d = new Date();
  const key = `uploads/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${randomToken(12).replace(/[^A-Za-z0-9]/g, 'x')}.${t.ext}`;
  const { readable, writable } = new FixedLengthStream(len);
  const pump = (async () => {
    const w = writable.getWriter();
    try {
      for (const c of chunks) await w.write(c);
      for (;;) { const { done, value } = await reader.read(); if (done) break; await w.write(value); }
      await w.close();
    } catch (e) { await w.abort(e).catch(() => {}); throw e; }
  })();
  try {
    await Promise.all([env.MEDIA.put(key, readable, { httpMetadata: { contentType: t.type, cacheControl: 'public, max-age=31536000, immutable', contentDisposition: 'inline' } }), pump]);
  } catch { await env.MEDIA.delete(key).catch(() => {}); return fail('Upload was interrupted or the size did not match. Please try again.', 400); }
  const name = String(req.headers.get('X-File-Name') || '').replace(/[^\w .()-]/g, '').slice(0, 120);
  const url = `${base}/${key}`;
  await env.DB.prepare('INSERT INTO media (key, url, type, size, name, created_at, email) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(key, url, t.type, len, name, Date.now(), email).run();
  await audit(env, email, 'upload', `${name} (${Math.round(len / 1024)} KB)`, ip);
  return json({ ok: true, url, key, type: t.type, size: len });
}
async function deleteMedia(req, env, email, ip) {
  const key = new URL(req.url).searchParams.get('key') || '';
  if (!/^uploads\/\d{4}\/\d{2}\/[A-Za-z0-9]+\.(jpg|png|webp|gif|avif|mp4|mov|webm)$/.test(key)) return fail('Invalid file.', 400);
  const url = `${mediaBase(env)}/${key}`;
  const used = await env.DB.prepare('SELECT id, kind FROM content WHERE instr(json, ?) > 0 ORDER BY id DESC LIMIT 1').bind(url).first();
  if (used) return fail(used.kind === 'published' ? 'This file is used on the website or in an older version (version history). Remove it from the page first.' : 'This file is used in a saved draft. Remove it from the page first.', 409);
  await env.MEDIA.delete(key);
  await env.DB.prepare('DELETE FROM media WHERE key = ?').bind(key).run();
  await audit(env, email, 'delete media', key, ip);
  return json({ ok: true });
}
