/* Anndlee Owner Studio. Every value is shown with textContent / value; data is never inserted as HTML. */
import { SECTIONS } from '/admin/schema.js';

const app = document.getElementById('app');
const S = { email: '', username: '', mediaUrl: '', content: null, saved: '', section: 'hero', source: '', publishedAt: null };

/* ---------------------------------------------------------------- tiny DOM helper */
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
}
let toastTimer;
function toast(msg, bad = false) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.className = 'show' + (bad ? ' bad' : '');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = ''; }, bad ? 6000 : 3000);
}

/* ---------------------------------------------------------------- API */
async function api(path, { method = 'GET', body, raw, headers = {} } = {}) {
  const opt = { method, headers: { 'X-CMS': '1', ...headers }, credentials: 'same-origin', cache: 'no-store' };
  if (body !== undefined) { opt.body = JSON.stringify(body); opt.headers['Content-Type'] = 'application/json'; }
  if (raw) opt.body = raw;
  let res;
  try { res = await fetch('/admin/api/' + path, opt); }
  catch { throw new Error('No internet connection. Your changes are still here; try again.'); }
  let data = {};
  try { data = await res.json(); } catch { /* ignore */ }
  if (res.status === 401 && data.code === 'SESSION') { await relogin(); return api(path, { method, body, raw, headers }); }
  if (data.code === 'ACCESS') { location.reload(); throw new Error(data.error); }
  if (!res.ok || data.ok === false) { const e = new Error(data.error || `Error ${res.status}`); e.data = data; throw e; }
  return data;
}

/* ---------------------------------------------------------------- start */
boot();
async function boot() {
  try {
    const st = await api('state');
    Object.assign(S, { email: st.email, mediaUrl: st.mediaUrl || '' });
    if (st.setupNeeded) return setupScreen();
    if (!st.signedIn) return loginScreen();
    S.username = st.username;
    await loadContent();
  } catch (e) { app.replaceChildren(h('p', { class: 'pad', text: e.message })); }
}

function authCard(title, sub, ...kids) {
  app.replaceChildren(h('main', { class: 'auth' }, h('div', { class: 'auth-card' },
    h('img', { src: '/assets/photos/anndlee-block-belt-logo.png', alt: '' }),
    h('h1', { text: title }), h('p', { text: sub }), ...kids,
    h('p', { class: 'muted' }, 'Signed in with Google as ', h('b', { text: S.email }), ' · ', h('a', { href: '/cdn-cgi/access/logout', text: 'switch account' })))));
}

function setupScreen() {
  const pw = h('input', { type: 'password', autocomplete: 'new-password', required: true });
  const pw2 = h('input', { type: 'password', autocomplete: 'new-password', required: true });
  const err = h('p', { class: 'err', role: 'alert' });
  const btn = h('button', { class: 'btn btn-red', type: 'submit', text: 'Create owner password' });
  const form = h('form', { class: 'fields', onsubmit: async (e) => {
    e.preventDefault(); err.textContent = '';
    if (pw.value !== pw2.value) { err.textContent = 'The two passwords do not match.'; return; }
    btn.disabled = true;
    try { await api('setup', { method: 'POST', body: { password: pw.value } }); toast('Owner password created'); boot(); }
    catch (x) { err.textContent = x.message; btn.disabled = false; }
  } },
  h('label', { class: 'f' }, 'Username', h('input', { type: 'text', value: 'admin', disabled: true })),
  h('label', { class: 'f' }, 'New owner password', h('span', { class: 'hint', text: 'At least 10 characters, using 3 of: upper-case, lower-case, numbers, symbols.' }), pw),
  h('label', { class: 'f' }, 'Type it again', pw2), err, btn);
  authCard('SET UP OWNER LOGIN', 'First time only: choose the owner password.', form);
  pw.focus();
}

function loginForm(onDone) {
  const user = h('input', { type: 'text', autocomplete: 'username', autocapitalize: 'none', spellcheck: false, required: true, value: 'admin' });
  const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const err = h('p', { class: 'err', role: 'alert' });
  const btn = h('button', { class: 'btn btn-red', type: 'submit', text: 'Sign in' });
  const form = h('form', { class: 'fields', onsubmit: async (e) => {
    e.preventDefault(); err.textContent = ''; btn.disabled = true;
    try { await api('login', { method: 'POST', body: { username: user.value, password: pw.value } }); pw.value = ''; onDone(); }
    catch (x) { err.textContent = x.message; btn.disabled = false; pw.select(); }
  } }, h('label', { class: 'f' }, 'Username', user), h('label', { class: 'f' }, 'Password', pw), err, btn);
  setTimeout(() => pw.focus(), 50);
  return form;
}
function loginScreen() { authCard('OWNER STUDIO', 'Sign in to edit the website.', loginForm(boot)); }

/* session expired while editing: sign in again in a dialog, keep unsaved work */
let reloginPromise = null;
function relogin() {
  if (reloginPromise) return reloginPromise;
  reloginPromise = new Promise((resolve) => {
    const dlg = h('dialog', {}, h('div', { class: 'dlg-head' }, h('h2', { text: 'Please sign in again' })),
      h('div', { class: 'dlg-body' }, h('p', { class: 'muted', text: 'You were signed out after a period without activity. Your unsaved changes are kept.' }),
        loginForm(() => { dlg.close(); dlg.remove(); reloginPromise = null; resolve(); })));
    dlg.addEventListener('cancel', (e) => e.preventDefault());
    document.body.append(dlg); dlg.showModal();
  });
  return reloginPromise;
}

/* ---------------------------------------------------------------- content */
async function loadContent() {
  const d = await api('content');
  S.content = d.content; S.source = d.source; S.publishedAt = d.publishedAt;
  S.saved = JSON.stringify(S.content);
  render();
}
const dirty = () => JSON.stringify(S.content) !== S.saved;
window.addEventListener('beforeunload', (e) => { if (S.content && dirty()) { e.preventDefault(); e.returnValue = ''; } });

function setStatus() {
  const el = document.getElementById('status'); if (!el) return;
  el.textContent = dirty() ? '● Unsaved changes' : (S.source === 'published' ? 'Live version' : S.source === 'draft' ? 'Draft saved' : 'Not published yet');
  el.className = 'status' + (dirty() ? ' dirty' : '');
}

/* ---------------------------------------------------------------- main screen */
function render() {
  const sec = SECTIONS.find((s) => s.key === S.section) || SECTIONS[0];
  const side = h('nav', { class: 'side', 'aria-label': 'Sections' }, SECTIONS.map((s) =>
    h('button', { type: 'button', 'aria-current': String(s.key === sec.key), onclick: () => { S.section = s.key; render(); window.scrollTo(0, 0); } }, h('span', { 'aria-hidden': 'true', text: s.icon }), s.label)));
  const pick = h('select', { 'aria-label': 'Section', onchange: (e) => { S.section = e.target.value; render(); window.scrollTo(0, 0); } },
    SECTIONS.map((s) => h('option', { value: s.key, selected: s.key === sec.key, text: `${s.icon}  ${s.label}` })));
  const menu = h('select', { class: 'btn btn-sm', 'aria-label': 'More', onchange: (e) => { const v = e.target.value; e.target.value = ''; ({ history: showHistory, media: () => showMedia(), password: showPassword, audit: showAudit, logout: doLogout })[v]?.(); } },
    h('option', { value: '', text: '☰ More' }), h('option', { value: 'history', text: 'Version history' }), h('option', { value: 'media', text: 'Photos & videos' }),
    h('option', { value: 'password', text: 'Change password' }), h('option', { value: 'audit', text: 'Activity log' }), h('option', { value: 'logout', text: 'Sign out' }));

  const main = h('main', { class: 'main', id: 'main' },
    S.source === 'default' ? h('div', { class: 'banner', text: 'This is the website\u2019s starting content. Press Publish once to make the Owner Studio the source of the live site.' }) : null,
    h('h1', { class: 'sec-title', text: sec.label }),
    h('p', { class: 'sec-sub', text: sec.single ? 'Edit, then press Save draft or Publish.' : `Up to ${sec.max} items. Tap an item to open it.` }),
    sec.single ? h('div', { class: 'card fields' }, fieldsFor(sec.fields, S.content[sec.key])) : listEditor(sec, S.content[sec.key].items, sec.max));

  app.replaceChildren(
    h('header', { class: 'top' },
      h('div', { class: 'brand' }, h('img', { src: '/assets/photos/anndlee-block-belt-logo.png', alt: '' }), h('span', { text: 'OWNER STUDIO' })),
      h('span', { id: 'status', class: 'status' }),
      h('a', { class: 'btn btn-sm', href: '/', target: '_blank', rel: 'noopener', text: 'View site ↗' }), menu),
    h('div', { class: 'mobile-nav' }, pick),
    h('div', { class: 'layout' }, side, main),
    h('div', { class: 'actions' },
      h('button', { class: 'btn', type: 'button', id: 'save-btn', onclick: saveDraft, text: 'Save draft' }),
      h('button', { class: 'btn btn-red', type: 'button', id: 'pub-btn', onclick: publish, text: 'Publish' })));
  setStatus();
}

/* ---------------------------------------------------------------- forms built from the schema */
function fieldsFor(fields, obj) { return fields.map((f) => field(f, obj)); }
function onEdit() { setStatus(); }

function field(f, obj) {
  const label = (el) => h('label', { class: 'f' }, f.label + (f.optional ? ' (optional)' : ''), f.hint ? h('span', { class: 'hint', text: f.hint }) : null, el);
  switch (f.type) {
    case 'textarea': return label(h('textarea', { value: obj[f.name] || '', maxLength: f.max, oninput: (e) => { obj[f.name] = e.target.value; onEdit(); } }));
    case 'bool': return h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!obj[f.name], onchange: (e) => { obj[f.name] = e.target.checked; onEdit(); } }), f.label);
    case 'select': return label(h('select', { onchange: (e) => { obj[f.name] = e.target.value; onEdit(); } }, f.options.map((o) => h('option', { value: o, selected: obj[f.name] === o, text: o }))));
    case 'image': case 'video': return mediaField(f, obj);
    case 'strings': return stringsField(f, obj);
    case 'list': return h('div', { class: 'f' }, h('span', { class: 'f', text: f.label }), listEditor(f, obj[f.name], f.max, f.min));
    default: return label(h('input', { type: f.type === 'url' ? 'url' : 'text', inputMode: f.type === 'url' ? 'url' : (/whatsapp|phone/.test(f.name) ? 'tel' : 'text'), value: obj[f.name] || '', maxLength: f.max, oninput: (e) => { obj[f.name] = e.target.value; onEdit(); } }));
  }
}

function blankItem(fields) {
  const o = {};
  for (const f of fields) o[f.name] = f.type === 'bool' ? false : f.type === 'select' ? f.options[0] : (f.type === 'strings' || f.type === 'list') ? [] : '';
  return o;
}

function listEditor(def, items, max = 50, min = 0) {
  const box = h('div', {});
  const draw = () => {
    box.replaceChildren(...items.map((it, i) => {
      const title = String(it[def.summary] || '').trim() || '(empty)';
      const body = h('div', { class: 'item-body' }, fieldsFor(def.fields, it));
      const wrap = h('div', { class: 'item closed' });
      const head = h('div', { class: 'item-head', onclick: (e) => { if (!e.target.closest('button')) wrap.classList.toggle('closed'); } },
        h('span', { class: 'n', text: String(i + 1) }), h('span', { class: 't', text: title }),
        h('button', { class: 'btn icon-btn btn-sm', type: 'button', title: 'Move up', 'aria-label': 'Move up', disabled: i === 0, onclick: () => { [items[i - 1], items[i]] = [items[i], items[i - 1]]; draw(); onEdit(); }, text: '↑' }),
        h('button', { class: 'btn icon-btn btn-sm', type: 'button', title: 'Move down', 'aria-label': 'Move down', disabled: i === items.length - 1, onclick: () => { [items[i + 1], items[i]] = [items[i], items[i + 1]]; draw(); onEdit(); }, text: '↓' }),
        h('button', { class: 'btn icon-btn btn-sm btn-danger', type: 'button', title: 'Delete', 'aria-label': 'Delete', onclick: () => {
          if (items.length <= min) { toast(`Keep at least ${min}.`, true); return; }
          if (confirm(`Delete "${title}"?`)) { items.splice(i, 1); draw(); onEdit(); }
        }, text: '✕' }));
      wrap.append(head, body);
      return wrap;
    }), h('div', { class: 'row' }, h('button', { class: 'btn btn-gold', type: 'button', disabled: items.length >= max, onclick: () => {
      items.push(blankItem(def.fields)); draw(); onEdit();
      const last = box.querySelectorAll('.item'); last[last.length - 1]?.classList.remove('closed'); last[last.length - 1]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, text: items.length >= max ? `Maximum ${max}` : '+ Add' })));
  };
  draw();
  return box;
}

function stringsField(f, obj) {
  if (!Array.isArray(obj[f.name])) obj[f.name] = [];
  const arr = obj[f.name];
  const box = h('div', { class: 'strings' });
  const draw = () => box.replaceChildren(h('span', { class: 'f', text: f.label }), ...arr.map((v, i) => h('div', { class: 'srow' },
    h('input', { type: 'text', value: v, maxLength: f.itemMax || 300, 'aria-label': `${f.label} ${i + 1}`, oninput: (e) => { arr[i] = e.target.value; onEdit(); } }),
    h('button', { class: 'btn icon-btn btn-sm btn-danger', type: 'button', 'aria-label': 'Remove', onclick: () => { arr.splice(i, 1); draw(); onEdit(); }, text: '✕' }))),
  h('button', { class: 'btn btn-sm', type: 'button', disabled: arr.length >= (f.max || 8), onclick: () => { arr.push(''); draw(); onEdit(); box.querySelector('.srow:last-of-type input')?.focus(); }, text: '+ Add line' }));
  draw();
  return box;
}

/* ---------------------------------------------------------------- photos & videos */
const isVideo = (f) => f.type === 'video';
function previewEl(url, video) {
  if (!url) return h('span', { text: video ? 'No video yet' : 'No photo yet' });
  const src = /^https:/.test(url) ? url : '/' + String(url).replace(/^\//, '');
  return video ? h('video', { src, muted: true, playsInline: true, controls: true, preload: 'metadata' }) : h('img', { src, alt: '', loading: 'lazy' });
}
function mediaField(f, obj) {
  const pv = h('div', { class: 'pv' }, previewEl(obj[f.name], isVideo(f)));
  const bar = h('i'); const prog = h('div', { class: 'progress', hidden: true }, bar);
  const file = h('input', { type: 'file', class: 'sr', accept: isVideo(f) ? 'video/mp4,video/webm,video/quicktime' : 'image/*' });
  const set = (url) => { obj[f.name] = url; pv.replaceChildren(previewEl(url, isVideo(f))); onEdit(); };
  file.addEventListener('change', async () => {
    const fl = file.files[0]; file.value = ''; if (!fl) return;
    prog.hidden = false; bar.style.width = '2%';
    try { set(await uploadFile(fl, isVideo(f), (p) => { bar.style.width = Math.max(2, Math.round(p * 100)) + '%'; })); toast('Uploaded. Press Publish to show it on the website.'); }
    catch (e) { toast(e.message, true); }
    finally { setTimeout(() => { prog.hidden = true; }, 600); }
  });
  return h('div', { class: 'f media' }, h('span', { text: f.label + (f.optional ? ' (optional)' : '') }), f.hint ? h('span', { class: 'hint', text: f.hint }) : null, pv, prog,
    h('div', { class: 'row' },
      h('button', { class: 'btn btn-sm btn-gold', type: 'button', onclick: () => file.click(), text: isVideo(f) ? 'Upload video' : 'Upload photo' }),
      h('button', { class: 'btn btn-sm', type: 'button', onclick: () => showMedia((url) => set(url), isVideo(f) ? 'video' : 'image'), text: 'Choose from library' }),
      f.optional ? h('button', { class: 'btn btn-sm btn-danger', type: 'button', onclick: () => set(''), text: 'Remove' }) : null), file);
}

/* Photos are resized and converted to WebP on the device before upload (faster uploads, faster site). */
async function shrinkPhoto(fl) {
  if (/gif|svg/.test(fl.type)) return fl;
  try {
    const bmp = await createImageBitmap(fl, { imageOrientation: 'from-image' });
    const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale), hgt = Math.round(bmp.height * scale);
    const c = document.createElement('canvas'); c.width = w; c.height = hgt;
    c.getContext('2d').drawImage(bmp, 0, 0, w, hgt);
    bmp.close && bmp.close();
    const blob = await new Promise((res) => c.toBlob(res, 'image/webp', 0.82));
    if (blob && blob.type === 'image/webp' && blob.size < fl.size) return new File([blob], fl.name.replace(/\.[^.]+$/, '') + '.webp', { type: 'image/webp' });
    if (blob && blob.type !== 'image/webp') { // old Safari can't make WebP: use JPEG
      const jpg = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
      if (jpg && jpg.size < fl.size) return new File([jpg], fl.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
    }
    return fl;
  } catch { throw new Error('This photo format can\u2019t be read here. Please use a JPG or PNG (on iPhone: Settings ▸ Camera ▸ Formats ▸ Most Compatible).'); }
}
async function uploadFile(fl, video, onProgress) {
  if (video && fl.size > 95 * 1024 * 1024) throw new Error('This video is over 95 MB. Please trim or compress it first.');
  if (video && fl.size > 30 * 1024 * 1024 && !confirm('This video is over 30 MB, so it will load slowly on phones. Upload anyway?')) throw new Error('Upload cancelled.');
  const body = video ? fl : await shrinkPhoto(fl);
  if (!video && body.size > 15 * 1024 * 1024) throw new Error('This photo is over 15 MB.');
  const send = () => new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/admin/api/upload');
    x.setRequestHeader('X-CMS', '1');
    x.setRequestHeader('X-File-Name', (fl.name || 'file').replace(/[^\w .()-]/g, '').slice(0, 120));
    x.setRequestHeader('Content-Type', body.type || 'application/octet-stream');
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch { /* */ } resolve({ status: x.status, d }); };
    x.onerror = () => reject(new Error('Upload failed. Check the internet connection and try again.'));
    x.send(body);
  });
  let r = await send();
  if (r.status === 401 && r.d.code === 'SESSION') { await relogin(); r = await send(); }
  if (r.status !== 200 || !r.d.ok) throw new Error(r.d.error || `Upload failed (${r.status}).`);
  onProgress(1);
  return r.d.url;
}

/* ---------------------------------------------------------------- save / publish */
async function saveDraft() {
  const b = document.getElementById('save-btn'); b.disabled = true;
  try {
    const r = await api('draft', { method: 'PUT', body: { content: S.content } });
    S.saved = JSON.stringify(S.content); S.source = 'draft'; setStatus();
    toast(r.warnings && r.warnings.length ? `Draft saved. ${r.warnings.length} thing(s) to fix before publishing.` : 'Draft saved');
  } catch (e) { toast(e.message, true); } finally { b.disabled = false; }
}
async function publish() {
  if (!confirm('Publish these changes to the live website now?')) return;
  const b = document.getElementById('pub-btn'); b.disabled = true; b.textContent = 'Publishing…';
  try {
    await api('publish', { method: 'POST', body: { content: S.content } });
    S.saved = JSON.stringify(S.content); S.source = 'published'; S.publishedAt = Date.now(); setStatus();
    toast('Published! The website shows it within about a minute.');
  } catch (e) {
    if (e.data && e.data.errors) showErrors(e.data.errors); else toast(e.message, true);
  } finally { b.disabled = false; b.textContent = 'Publish'; }
}

/* ---------------------------------------------------------------- dialogs */
function dialog(title, ...body) {
  const dlg = h('dialog', {}, h('div', { class: 'dlg-head' }, h('h2', { text: title }), h('button', { class: 'btn icon-btn', type: 'button', 'aria-label': 'Close', onclick: () => dlg.close(), text: '✕' })), h('div', { class: 'dlg-body' }, ...body));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg); dlg.showModal();
  return dlg;
}
function showErrors(list) { dialog('Please fix these before publishing', h('ul', { class: 'errs' }, list.slice(0, 40).map((e) => h('li', { text: e })))); }
const when = (ms) => new Date(ms).toLocaleString();

async function showHistory() {
  try {
    const d = await api('history');
    const dlg = dialog('Version history', h('p', { class: 'muted', text: 'Every publish is kept. Restoring loads that version into the editor; press Publish to make it live again.' }),
      d.items.length ? h('table', { class: 'log' }, d.items.map((v) => h('tr', {}, h('td', { text: `#${v.id}` }), h('td', { text: when(v.created_at) }), h('td', { text: v.email }),
        h('td', {}, h('button', { class: 'btn btn-sm', type: 'button', onclick: async () => {
          if (dirty() && !confirm('You have unsaved changes. Replace them with this version?')) return;
          const r = await api('restore', { method: 'POST', body: { id: v.id } }); S.content = r.content; S.saved = ''; S.source = 'draft'; dlg.close(); render(); toast(`Version #${v.id} loaded. Press Publish to make it live.`);
        }, text: 'Restore' }))))) : h('p', { class: 'muted', text: 'Nothing published yet.' }));
  } catch (e) { toast(e.message, true); }
}

async function showMedia(onPick, kind) {
  try {
    const d = await api('media');
    const items = d.items.filter((m) => !kind || m.type.startsWith(kind));
    const local = kind === 'video' ? [] : [...new Set(JSON.stringify(S.content).match(/\/?assets\/photos\/[A-Za-z0-9._-]+/g) || [])].map((u) => ({ url: u, type: 'image/local', name: u.split('/').pop() }));
    const dlg = dialog(onPick ? 'Choose a file' : 'Photos & videos',
      h('p', { class: 'muted', text: onPick ? 'Tap a file to use it.' : 'Files you uploaded. A file that is used on the website can\u2019t be deleted.' }),
      h('div', { class: 'grid' }, [...items, ...(onPick ? local : [])].map((m) => {
        const vid = m.type.startsWith('video');
        const thumb = previewEl(m.url, vid); if (vid) thumb.controls = false;
        return h('div', { class: 'tile' },
          onPick ? h('button', { class: 'pick', type: 'button', 'aria-label': `Use ${m.name || 'file'}`, onclick: () => { onPick(m.url); dlg.close(); } }, thumb) : h('div', { class: 'sq' }, thumb),
          h('div', { class: 'meta' }, h('span', { text: m.size ? `${Math.round(m.size / 1024)} KB` : (m.name || '') }),
            !onPick && m.key ? h('button', { class: 'btn btn-sm btn-danger', type: 'button', onclick: async () => {
              if (!confirm('Delete this file for good?')) return;
              try { await api('media?key=' + encodeURIComponent(m.key), { method: 'DELETE' }); dlg.close(); showMedia(); toast('Deleted'); } catch (e) { toast(e.message, true); }
            }, text: 'Delete' }) : null));
      })), items.length || local.length ? null : h('p', { class: 'muted', text: 'No uploads yet.' }));
  } catch (e) { toast(e.message, true); }
}

function showPassword() {
  const cur = h('input', { type: 'password', autocomplete: 'current-password' });
  const n1 = h('input', { type: 'password', autocomplete: 'new-password' });
  const n2 = h('input', { type: 'password', autocomplete: 'new-password' });
  const err = h('p', { class: 'err', role: 'alert' });
  const dlg = dialog('Change owner password', h('form', { class: 'fields', onsubmit: async (e) => {
    e.preventDefault(); err.textContent = '';
    if (n1.value !== n2.value) { err.textContent = 'The new passwords do not match.'; return; }
    try { await api('password', { method: 'POST', body: { current: cur.value, next: n1.value } }); dlg.close(); toast('Password changed. Other devices were signed out.'); }
    catch (x) { err.textContent = x.message; }
  } }, h('label', { class: 'f' }, 'Current password', cur), h('label', { class: 'f' }, 'New password', h('span', { class: 'hint', text: 'At least 10 characters, using 3 of: upper-case, lower-case, numbers, symbols.' }), n1),
  h('label', { class: 'f' }, 'New password again', n2), err, h('button', { class: 'btn btn-red', type: 'submit', text: 'Change password' })));
}

async function showAudit() {
  try {
    const d = await api('audit');
    dialog('Activity log', h('table', { class: 'log' }, d.items.map((a) => h('tr', {}, h('td', { text: when(a.at) }), h('td', { text: a.action }), h('td', { text: a.detail || '' }), h('td', { text: a.email || '' })))));
  } catch (e) { toast(e.message, true); }
}

async function doLogout() {
  if (dirty() && !confirm('You have unsaved changes. Sign out anyway?')) return;
  try { await api('logout', { method: 'POST' }); } catch { /* ignore */ }
  S.content = null; location.href = '/cdn-cgi/access/logout';
}
