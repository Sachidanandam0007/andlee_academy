#!/usr/bin/env node
/*
 * Anndlee Block Belt Academy — build for Cloudflare Pages.
 *   npm run build      -> ./dist
 *
 * Design and page code stay exactly as in src/. The build only:
 *   1. reads content/*.json (edited by the owner in /admin, which commits to GitHub);
 *   2. resizes big uploaded photos to WebP so the page stays fast;
 *   3. writes dist/ with cache-busted CSS/JS, the /admin CMS, _headers (security + caching),
 *      sitemap, robots, llms.txt and JSON-LD.
 */
import { readFile, writeFile, mkdir, rm, cp, readdir, stat, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { cmsConfig } from './cms-config.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, process.env.OUT_DIR || 'dist');
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_FILE_BYTES = 25 * 1024 * 1024; // Cloudflare Pages limit per file
const report = { images: { converted: 0, failed: [] }, warnings: [] };
const warn = (m) => { report.warnings.push(m); console.warn('WARN', m); };

/* ---------------------------------------------------------------- helpers */
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = (v, max = 1500) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, max);
const hash = (buf, n = 10) => createHash('sha256').update(buf).digest('hex').slice(0, n);
const truthy = (v) => v === true || /^(y|yes|true|1)$/i.test(String(v ?? '').trim());
const exists = (p) => access(p).then(() => true, () => false);
const norm = (h) => String(h).toLowerCase().replace(/[^a-z0-9]/g, '');
function httpsUrl(u) {
  try { const x = new URL(clean(u, 800)); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; }
}

async function fetchRetry(url, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 15000);
    try {
      const r = await fetch(url, { signal: ac.signal, redirect: 'follow', headers: { 'user-agent': 'anndlee-site-build/1.0' } });
      clearTimeout(t);
      if (r.status >= 500 || r.status === 429) throw new Error('HTTP ' + r.status);
      return r;
    } catch (e) { clearTimeout(t); last = e; await new Promise((res) => setTimeout(res, 700 * 2 ** i)); }
  }
  throw last;
}

function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}

/* ---------------------------------------------------------------- content (edited in /admin) */
const SECTIONS = ['settings', 'hero', 'achievements', 'programmes', 'levels', 'team', 'reels', 'cards', 'why', 'strengths', 'gallery', 'reviews', 'faqs', 'branches'];
async function loadContent() {
  const raw = {};
  for (const k of SECTIONS) {
    const file = path.join(ROOT, 'content', k + '.json');
    try { raw[k] = JSON.parse(await readFile(file, 'utf8')); }
    catch (e) { throw new Error(`content/${k}.json could not be read (${e.message}). Undo the last CMS change in GitHub or fix the file.`); }
  }
  const list = (k, req) => {
    const items = Array.isArray(raw[k]?.items) ? raw[k].items : [];
    const ok = items.filter((o) => o && typeof o === 'object' && req.every((f) => clean(o[f]) !== '' || Array.isArray(o[f])));
    if (ok.length < items.length) warn(`${k}: ${items.length - ok.length} item(s) skipped because a required field is empty (${req.join(', ')})`);
    return ok;
  };
  const h = raw.hero || {};
  const c = {
    settings: {
      ...raw.settings,
      hero_wing_badge: h.wing_badge, hero_sub: h.sub, hero_age_line: h.age_line, hero_cta_text: h.cta_text,
      rating_value: h.rating_value, review_count: h.review_count, reviews_url: h.reviews_url,
    },
    hero_cards: (Array.isArray(h.cards) ? h.cards : []).filter((x) => x && x.img).slice(0, 3),
    achievements: list('achievements', ['val', 'txt']), programmes: list('programmes', ['title', 'intro']), levels: list('levels', ['lvl', 'desc']),
    team: list('team', ['name', 'role']), reels: list('reels', ['title', 'src']).slice(0, 5), cards: list('cards', ['title', 'img']),
    why: list('why', ['heading', 'desc']), strengths: list('strengths', ['title', 'desc']), gallery: list('gallery', ['img', 'cap']),
    reviews: list('reviews', ['text', 'author']), faqs: list('faqs', ['q', 'a']), branches: list('branches', ['name', 'address']),
  };
  for (const k of ['programmes', 'team', 'branches', 'faqs']) if (!c[k].length) throw new Error(`content/${k}.json has no complete items; the site would be empty there`);
  return c;
}

/* ---------------------------------------------------------------- media */
const media = new Map();
function driveDirect(u) {
  const m = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([A-Za-z0-9_-]{10,})/);
  return m ? `https://drive.google.com/uc?export=download&id=${m[1]}` : u;
}
/** Returns a path the page code accepts ('assets/...') or '' if unusable. */
async function img(ref, fallback = '') {
  const r = clean(ref, 800);
  if (!r) return fallback;
  if (media.has(r)) return media.get(r);
  let out = '';
  const local = r.replace(/^\//, '');
  if (/^assets\/photos\/[A-Za-z0-9._ ()-]+\.(webp|png|jpe?g|svg|gif|avif|heic)$/i.test(local)) {
    const file = path.join(SRC, local);
    if (!(await exists(file))) warn(`Image "${r}" not found in src/${local}`);
    else if (/\.(svg|png)$/i.test(local) || (await stat(file)).size <= 400 * 1024 && /\.webp$/i.test(local)) out = local;
    else {
      // big or non-WebP upload: make a resized WebP copy so the page stays fast
      try {
        const buf = await readFile(file);
        const name = `assets/photos/opt-${hash(buf)}.webp`;
        await sharp(buf, { limitInputPixels: 60e6 }).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toFile(path.join(DIST, name));
        report.images.converted++; out = name;
      } catch (e) { warn(`Image "${r}" is not a valid image (${e.message})`); }
    }
  } else if (httpsUrl(r)) {
    try {
      const res = await fetchRetry(driveDirect(httpsUrl(r)));
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > MAX_IMAGE_BYTES) throw new Error('larger than 15 MB');
      const name = `assets/photos/cms-${hash(buf)}.webp`;
      await sharp(buf, { limitInputPixels: 60e6 }).rotate().resize({ width: 1400, height: 1400, fit: 'inside', withoutEnlargement: true }).webp({ quality: 78 }).toFile(path.join(DIST, name));
      report.images.converted++; out = name;
    } catch (e) { report.images.failed.push(`${r}: ${e.message}`); warn(`Image "${r}" skipped (${e.message}). If it is a Google Drive file, set sharing to "Anyone with the link".`); }
  } else warn(`Image "${r}" skipped: use assets/photos/<file> or an https:// link`);
  out = out || fallback;
  media.set(r, out);
  return out;
}
async function video(ref) {
  const r = clean(ref, 800);
  const local = r.replace(/^\//, '');
  if (/^assets\/videos\/[A-Za-z0-9._ ()-]+\.(mp4|webm|mov)$/i.test(local)) {
    const p = path.join(SRC, local);
    if (!(await exists(p))) warn(`Reel video missing: put the file at src/${local} (max 25 MB), or the reel shows a black box`);
    else if ((await stat(p)).size > MAX_FILE_BYTES) warn(`Reel video src/${local} is over 25 MB; Cloudflare Pages will reject it. Compress it first.`);
    return local;
  }
  if (httpsUrl(r) && /\.(mp4|webm)(\?|$)/i.test(r)) return httpsUrl(r);
  warn(`Reel "${r}" skipped: use assets/videos/<file>.mp4 or a direct https link to an .mp4`);
  return '';
}

/* ---------------------------------------------------------------- content -> page state */
async function toPageState(c) {
  const s = c.settings;
  const wa = String(s.whatsapp || '').replace(/\D/g, '');
  const programmes = [];
  for (const [i, p] of c.programmes.entries()) programmes.push({
    id: clean(p.id || p.title).toLowerCase().replace(/[^a-z0-9]+/g, '-'), num: clean(p.num) || String(i + 1).padStart(2, '0'),
    title: clean(p.title), subtitle: clean(p.subtitle), tamil: clean(p.tamil), img: await img(p.img, 'assets/photos/hero-belt-grading.webp'),
    vaultKey: '', isKB: truthy(p.isKB), intro: clean(p.intro), training: clean(p.training), benefits: clean(p.benefits), events: clean(p.events),
  });
  const team = [];
  for (const t of c.team) team.push({
    name: clean(t.name), role: clean(t.role), isMaster: truthy(t.isMaster), avatar: await img(t.avatar, 'assets/photos/anndlee-block-belt-logo.png'), vaultKey: '',
    creds: (Array.isArray(t.creds) ? t.creds : clean(t.creds, 2000).split(/\s*\|\s*/)).map((x) => clean(x)).filter(Boolean).slice(0, 8),
  });
  const reels = [];
  for (const [i, r] of c.reels.entries()) { const src = await video(r.src); if (src) reels.push({ id: 'r' + (i + 1), title: clean(r.title), sub: clean(r.sub), tag: clean(r.tag), src, vaultKey: '' }); }
  const cards = []; for (const k of c.cards) cards.push({ title: clean(k.title), sub: clean(k.sub), img: await img(k.img, 'assets/photos/hero-belt-grading.webp'), vaultKey: '' });
  const wdt7 = []; for (const [i, w] of c.why.entries()) wdt7.push({ icon: String(i + 1).padStart(2, '0'), label: clean(w.label) || String(i + 1).padStart(2, '0'), heading: clean(w.heading), desc: clean(w.desc), img: await img(w.img, 'assets/photos/hero-belt-grading.webp'), vaultKey: '' });
  const gallery = []; for (const g of c.gallery) { const u = await img(g.img); if (u) gallery.push({ img: u, vaultKey: '', cat: clean(g.cat) || 'Academy Events', cap: clean(g.cap) }); }
  const heroCards = []; for (const h of c.hero_cards) heroCards.push({ img: await img(h.img, 'assets/photos/hero-belt-grading.webp'), vaultKey: '', title: clean(h.title), tag: clean(h.tag) });
  const reviewsUrl = httpsUrl(s.reviews_url);
  const strengths = c.strengths.map((k) => ({ title: clean(k.title), desc: clean(k.desc), linkText: clean(k.linkText) || 'Learn more ↗', url: /^#[a-z0-9-]+$/i.test(clean(k.url)) ? clean(k.url) : (httpsUrl(k.url) || reviewsUrl || '#') }));
  const branches = c.branches.map((b) => {
    const q = clean(b.map_query || b.address, 300);
    return { id: clean(b.id || b.name).toLowerCase().replace(/[^a-z0-9]+/g, '-'), badge: clean(b.badge), name: clean(b.name), address: clean(b.address), phone: clean(b.phone || s.phone), progs: clean(b.progs),
      mapUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`, embedUrl: `https://maps.google.com/maps?q=${encodeURIComponent(q)}&output=embed`, selectVal: clean(b.name) };
  });
  return {
    settings: { whatsapp: wa },
    updatedAt: 0,
    logos: { main: await img(s.logo_main, 'assets/photos/anndlee-block-belt-logo.png'), kb: await img(s.logo_kb, 'assets/photos/anndlee-kickboxing-logo.jpg'), mainVaultKey: '', kbVaultKey: '' },
    personalPhoto: { img: await img(s.personal_photo, 'assets/photos/hero-kid-kick.webp'), vaultKey: '' },
    hero: { wingBadge: clean(s.hero_wing_badge), sub: clean(s.hero_sub), ageLine: clean(s.hero_age_line), ctaText: clean(s.hero_cta_text) || 'BOOK YOUR FREE TRIAL →',
      ratingValue: clean(s.rating_value), reviewCount: clean(s.review_count), reviewsUrl, cards: heroCards },
    programmes, team, reels, cards, wdt7, strengthCards: strengths, gallery,
    reviews: c.reviews.map((r) => ({ stars: '★'.repeat(Math.max(1, Math.min(5, (clean(r.stars).match(/★/g) || []).length || parseInt(r.stars, 10) || 5))), text: clean(r.text), author: clean(r.author), meta: clean(r.meta) })),
    faqs: c.faqs.map((f) => ({ q: clean(f.q), a: clean(f.a, 2000) })),
    achievements: c.achievements.map((a) => ({ val: clean(a.val), txt: clean(a.txt) })),
    levels: c.levels.map((l) => ({ lvl: clean(l.lvl), desc: clean(l.desc) })),
    branches,
  };
}

/* ---------------------------------------------------------------- SEO files */
function jsonld(c, st, site) {
  const s = c.settings; const tel = '+' + String(s.phone).replace(/\D/g, '');
  const sameAs = [s.instagram, s.youtube, s.facebook].map(httpsUrl).filter(Boolean);
  const addr = (b) => {
    const pc = (b.address.match(/\b(6\d{5})\b/) || [])[1] || '';
    return { '@type': 'PostalAddress', streetAddress: b.address.replace(/^.*?—\s*/, '').replace(/,?\s*Tamil Nadu.*$/, ''), addressLocality: /Sathyamangalam/i.test(b.address) ? 'Sathyamangalam' : 'Coimbatore', addressRegion: 'Tamil Nadu', postalCode: pc, addressCountry: 'IN' };
  };
  const hq = st.branches[0];
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', '@id': `${site}/#website`, url: `${site}/`, name: clean(s.name), inLanguage: 'en-IN' },
      {
        '@type': ['SportsActivityLocation', 'LocalBusiness'], '@id': `${site}/#academy`, name: clean(s.name), alternateName: clean(s.kb_name), url: `${site}/`,
        telephone: tel, image: `${site}/${st.hero.cards[0]?.img || 'assets/photos/hero-belt-grading.webp'}`, logo: `${site}/${st.logos.main}`,
        description: clean(s.about_text), founder: { '@type': 'Person', name: 'Master Anndlee Anand Kumar', jobTitle: 'Founder & Head Coach, 3rd Dan Black Belt' },
        address: hq ? addr(hq) : undefined, areaServed: ['Coimbatore', 'Sathyamangalam'], sameAs,
        department: st.branches.slice(1).map((b) => ({ '@type': 'SportsActivityLocation', name: `${clean(s.name)} — ${b.name}`, telephone: '+' + b.phone.replace(/\D/g, ''), address: addr(b), hasMap: b.mapUrl })),
        hasOfferCatalog: { '@type': 'OfferCatalog', name: 'Martial arts & sports programmes', itemListElement: st.programmes.map((p) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: p.title, description: p.intro } })) },
      },
      { '@type': 'FAQPage', '@id': `${site}/#faq`, mainEntity: st.faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
    ],
  };
}
function llms(c, st, site) {
  const s = c.settings; const L = [];
  L.push(`# ${s.name} & ${s.kb_name}`, '', `> ${st.hero.sub}`, `> ${st.hero.ageLine}`, '');
  L.push(`- Website: ${site}/`, `- Phone & WhatsApp: ${s.phone} (https://wa.me/${st.settings.whatsapp})`);
  for (const [n, u] of [['Instagram', s.instagram], ['YouTube', s.youtube], ['Facebook', s.facebook]]) if (httpsUrl(u)) L.push(`- ${n}: ${httpsUrl(u)}`);
  L.push(`- Google rating: ${st.hero.ratingValue} from ${st.hero.reviewCount} reviews (${st.hero.reviewsUrl})`, '', '## About', clean(s.about_text), '', `Affiliations: ${clean(s.affiliations)}`, '');
  L.push('## Programmes (one unified fee; train in one or several)'); st.programmes.forEach((p, i) => L.push(`${i + 1}. ${p.title}${p.tamil ? ' — ' + p.tamil : ''}: ${p.intro}`));
  L.push('', '## Achievements'); st.achievements.forEach((a) => L.push(`- ${a.val}: ${a.txt}`));
  L.push('', '## Coaches'); st.team.forEach((t) => L.push(`- ${t.name}, ${t.role}: ${t.creds.join('; ')}`));
  L.push('', '## Branches'); st.branches.forEach((b, i) => L.push(`${i + 1}. ${b.name}${b.badge ? ' (' + b.badge + ')' : ''}: ${b.address} (${b.mapUrl})`));
  L.push('', '## FAQ'); st.faqs.forEach((f) => L.push(`- Q: ${f.q}`, `  A: ${f.a}`));
  L.push('', '## Book a free trial', `WhatsApp: https://wa.me/${st.settings.whatsapp}`, '');
  return L.join('\n');
}

/* ---------------------------------------------------------------- build */
async function main() {
  const t0 = Date.now();
  await rm(DIST, { recursive: true, force: true });
  for (const d of ['photos', 'css', 'js']) await mkdir(path.join(DIST, 'assets', d), { recursive: true });
  await cp(path.join(SRC, 'assets'), path.join(DIST, 'assets'), { recursive: true });

  const content = await loadContent();
  const s = content.settings;
  const site = (httpsUrl(s.site_url) || 'https://example.com').replace(/\/$/, '');
  const st = await toPageState(content);

  const files = {};
  async function emit(srcRel, outBase, transform = (x) => x) {
    const body = transform(await readFile(path.join(SRC, srcRel), 'utf8'));
    const name = `assets/${outBase}.${hash(body)}${path.extname(srcRel)}`;
    await writeFile(path.join(DIST, name), body);
    return '/' + name;
  }
  files.css = await emit('css/main.css', 'css/main', (x) => x.replace(/\/\*[\s\S]*?\*\//g, ''));
  files.boot_js = await emit('js/boot.js', 'js/boot');
  files.site_js = await emit('js/site.js', 'js/site');
  files.three_js = await emit('js/three.min.js', 'js/three');
  files.scene_js = await emit('js/scene.js', 'js/scene');
  const contentJs = 'window.ANNDLEE_CONTENT=' + JSON.stringify(st).replace(/</g, '\\u003c') + ';';
  const cName = `assets/js/content.${hash(contentJs)}.js`;
  await writeFile(path.join(DIST, cName), contentJs);
  files.content_js = '/' + cName;

  let html = await readFile(path.join(SRC, 'index.html'), 'utf8');
  html = html.replace(/\{\{(\w+)\}\}/g, (m, k) => {
    if (k === 'jsonld') return JSON.stringify(jsonld(content, st, site)).replace(/</g, '\\u003c');
    if (!(k in files)) throw new Error('Unknown placeholder ' + m);
    return files[k];
  });
  // one source of truth for the domain and the social image
  html = html.replaceAll('https://anddlee.netlify.app', site)
    .replace(/(<meta (?:property|name)="(?:og:image|twitter:image)" content=")(?!https?:)\/?([^"]+)"/g, `$1${site}/$2"`);
  // optional Microsoft Clarity (set clarity_id in the sheet)
  const clarity = /^[a-z0-9]{6,16}$/i.test(s.clarity_id || '') ? s.clarity_id : '';
  if (clarity) {
    const cj = `(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","${clarity}");`;
    const n = `assets/js/clarity.${hash(cj)}.js`; await writeFile(path.join(DIST, n), cj);
    html = html.replace('</head>', `<script src="/${n}" async></script>\n</head>`);
  }
  // first hero photos start downloading immediately
  const preloads = st.hero.cards.slice(0, 3).map((c) => `<link rel="preload" as="image" href="/${c.img}">`).join('\n');
  html = html.replace('<link rel="stylesheet"', `${preloads}\n<link rel="stylesheet"`);
  await writeFile(path.join(DIST, 'index.html'), html);

  // ---- /admin: Sveltia CMS (self-hosted, no CDN), config generated from settings
  const cmsDist = path.join(ROOT, 'node_modules', '@sveltia', 'cms', 'dist');
  await mkdir(path.join(DIST, 'admin'), { recursive: true });
  await cp(cmsDist, path.join(DIST, 'admin'), { recursive: true, filter: (f) => !f.endsWith('.map') && !f.endsWith('.mjs') });
  const repo = (process.env.CMS_REPO || s.cms_repo || '').trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) warn('CMS_REPO is not set (e.g. yourname/anndlee-website). /admin will not be able to save until it is.');
  await writeFile(path.join(DIST, 'admin', 'config.json'), JSON.stringify(cmsConfig({ repo: repo || 'OWNER/anndlee-website', branch: process.env.CMS_BRANCH || 'main', site }), null, 2));
  await writeFile(path.join(DIST, 'admin', 'index.html'), `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Anndlee Website Editor</title>
<link rel="icon" href="/assets/photos/anndlee-block-belt-logo.png">
<link rel="cms-config-url" href="/admin/config.json" type="application/json">
</head>
<body>
<script src="/admin/sveltia-cms.js"></script>
</body>
</html>
`);

  // 404 page in the same style (no SPA fallback on Cloudflare Pages)
  await writeFile(path.join(DIST, '404.html'), `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Page not found | ${esc(s.name)}</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#05070a;color:#f3f5f2;font:16px/1.6 system-ui,sans-serif;text-align:center;padding:24px}a{display:inline-block;margin-top:18px;background:#e0231c;color:#fff;padding:14px 26px;border-radius:999px;text-decoration:none;font-weight:700;letter-spacing:.08em}h1{font-size:2.4rem;margin:0 0 8px;letter-spacing:.04em}</style></head><body><main><h1>PAGE NOT FOUND</h1><p>This page has moved or never existed.</p><a href="/">BACK TO THE ACADEMY</a></main></body></html>`);

  const today = new Date().toISOString().slice(0, 10);
  const bots = ['Googlebot', 'Bingbot', 'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'PerplexityBot', 'Google-Extended'];
  await writeFile(path.join(DIST, 'robots.txt'), ['User-agent: *', 'Allow: /', 'Disallow: /admin/', 'Disallow: /api/', '', ...bots.flatMap((b) => [`User-agent: ${b}`, 'Allow: /', 'Disallow: /admin/', 'Disallow: /api/', '']), `Sitemap: ${site}/sitemap.xml`, ''].join('\n'));
  const imgs = [...new Set([...st.hero.cards.map((c) => c.img), ...st.gallery.map((g) => g.img)])];
  await writeFile(path.join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n  <url>\n    <loc>${esc(site)}/</loc>\n    <lastmod>${today}</lastmod>\n${imgs.map((i) => `    <image:image><image:loc>${esc(site + '/' + i)}</image:loc></image:image>`).join('\n')}\n  </url>\n</urlset>\n`);
  await writeFile(path.join(DIST, 'llms.txt'), llms(content, st, site));

  // Cloudflare Pages: security + caching headers
  const csp = [
    "default-src 'self'", `script-src 'self'${clarity ? ' https://www.clarity.ms https://*.clarity.ms' : ''}`,
    "style-src 'self' 'unsafe-inline'", `img-src 'self' data: blob:${clarity ? ' https://*.clarity.ms https://c.bing.com' : ''}`, "font-src 'self'",
    `connect-src 'self'${clarity ? ' https://*.clarity.ms https://c.bing.com' : ''}`, "media-src 'self' blob: https:", "worker-src 'self' blob:",
    'frame-src https://maps.google.com https://www.google.com', "object-src 'none'", "base-uri 'self'", "form-action 'self' https://wa.me",
    "frame-ancestors 'self'", "manifest-src 'self'", 'upgrade-insecure-requests',
  ].join('; ');
  await writeFile(path.join(DIST, '_headers'), `/*
  Strict-Transport-Security: max-age=31536000
  X-Content-Type-Options: nosniff
  X-Frame-Options: SAMEORIGIN
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()
  Cross-Origin-Opener-Policy: same-origin
  Content-Security-Policy: ${csp}

https://:project.pages.dev/*
  X-Robots-Tag: noindex

/admin/*
  ! Content-Security-Policy
  ! X-Frame-Options
  Content-Security-Policy: default-src 'self'; script-src 'self' https://unpkg.com/@sveltia/ https://unpkg.com/@sindresorhus/; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://avatars.githubusercontent.com https://*.githubusercontent.com; font-src 'self' data: https://cdn.jsdelivr.net/fontsource/; connect-src 'self' data: blob: https://api.github.com https://*.githubusercontent.com https://unpkg.com/@sveltia/ https://www.githubstatus.com; media-src 'self' blob: data:; worker-src 'self' blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
  X-Frame-Options: DENY
  X-Robots-Tag: noindex, nofollow
  Cache-Control: no-cache

/assets/css/*
  Cache-Control: public, max-age=31536000, immutable
/assets/js/*
  Cache-Control: public, max-age=31536000, immutable
/assets/fonts/*
  Cache-Control: public, max-age=31536000, immutable
/assets/photos/*
  Cache-Control: public, max-age=604800, stale-while-revalidate=86400
/assets/videos/*
  Cache-Control: public, max-age=604800, stale-while-revalidate=86400
/assets/audio/*
  Cache-Control: public, max-age=2592000

/
  Cache-Control: public, max-age=0, must-revalidate
/index.html
  Cache-Control: public, max-age=0, must-revalidate
`);
  await writeFile(path.join(DIST, '_redirects'), '/index.html / 301\n');

  // size guard for Cloudflare Pages
  for (const f of await walk(DIST)) if ((await stat(f)).size > MAX_FILE_BYTES) throw new Error(`${path.relative(DIST, f)} is over 25 MB; Cloudflare Pages will reject it`);

  await writeFile(path.join(ROOT, 'build-report.json'), JSON.stringify(report, null, 2));
  console.log(`Built dist/ in ${((Date.now() - t0) / 1000).toFixed(1)}s for ${site}`);
  if (report.warnings.length) console.log(`${report.warnings.length} warning(s) — see build-report.json`);
}
async function walk(d) {
  const out = [];
  for (const e of await readdir(d, { withFileTypes: true })) { const p = path.join(d, e.name); out.push(...(e.isDirectory() ? await walk(p) : [p])); }
  return out;
}
main().catch((e) => { console.error('BUILD FAILED:', e.message); process.exit(1); });
