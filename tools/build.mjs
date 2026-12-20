#!/usr/bin/env node
/*
 * Anndlee Block Belt Academy — build for Cloudflare Pages.      npm run build  ->  ./dist
 *
 * The design and page code in src/ are used as they are. The build:
 *   1. validates content/default.json with lib/schema.js and bakes it in as the starting content
 *      (also what Google and AI crawlers read first);
 *   2. adds a small <script> that loads the LIVE content the owner publishes from the Owner Studio
 *      (stored in Cloudflare R2 at MEDIA_URL/content/live.js); if it can't load, the baked-in content shows;
 *   3. writes the Owner Studio (/admin), cache-busted CSS/JS, security headers, _routes.json,
 *      sitemap, robots.txt and llms.txt.
 * Settings come from wrangler.toml [vars] (MEDIA_URL), or the MEDIA_URL environment variable.
 */
import { readFile, writeFile, mkdir, rm, cp, readdir, stat, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { validateContent, toPageState, pageStateScript } from '../lib/schema.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, process.env.OUT_DIR || 'dist');
const MAX_FILE_BYTES = 25 * 1024 * 1024; // Cloudflare Pages limit per file
const report = { images: { converted: 0 }, warnings: [] };
const warn = (m) => { report.warnings.push(m); console.warn('WARN', m); };
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hash = (buf, n = 10) => createHash('sha256').update(buf).digest('hex').slice(0, n);
const exists = (p) => access(p).then(() => true, () => false);
const httpsUrl = (u) => { try { const x = new URL(String(u || '')); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; } };

/* ---------------- settings from wrangler.toml (simple [vars] reader) */
async function wranglerVars() {
  const t = await readFile(path.join(ROOT, 'wrangler.toml'), 'utf8').catch(() => '');
  const block = (t.split(/^\[vars\]\s*$/m)[1] || '').split(/^\[/m)[0];
  const vars = {};
  for (const m of block.matchAll(/^\s*([A-Z_]+)\s*=\s*"([^"]*)"/gm)) vars[m[1]] = m[2];
  return vars;
}

/* ---------------- photos: big or non-WebP photos get a resized WebP copy */
const media = new Map();
async function img(ref) {
  const r = String(ref || '').trim();
  if (!r) return '';
  if (/^https:\/\//.test(r)) return r; // uploaded through the Owner Studio (already optimised)
  if (media.has(r)) return media.get(r);
  const local = r.replace(/^\//, '');
  let out = '';
  if (/^assets\/photos\/[A-Za-z0-9._ ()-]+\.(webp|png|jpe?g|svg|gif|avif)$/i.test(local)) {
    const file = path.join(SRC, local);
    if (!(await exists(file))) warn(`Image "${r}" not found in src/${local}`);
    else if (/\.(svg|png)$/i.test(local) || ((await stat(file)).size <= 400 * 1024 && /\.webp$/i.test(local))) out = local;
    else {
      const buf = await readFile(file);
      const name = `assets/photos/opt-${hash(buf)}.webp`;
      await sharp(buf, { limitInputPixels: 60e6 }).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toFile(path.join(DIST, name));
      report.images.converted++; out = name;
    }
  } else warn(`Image "${r}" skipped`);
  media.set(r, out);
  return out;
}

/* ---------------- SEO files built from the same content */
function jsonld(c, st, site) {
  const s = c.settings; const tel = '+' + String(s.phone).replace(/\D/g, '');
  const sameAs = [s.instagram, s.youtube, s.facebook].map(httpsUrl).filter(Boolean);
  const abs = (u) => (/^https:/.test(u) ? u : `${site}/${String(u).replace(/^\//, '')}`);
  const addr = (b) => ({ '@type': 'PostalAddress', streetAddress: b.address.replace(/^.*?—\s*/, '').replace(/,?\s*Tamil Nadu.*$/, ''), addressLocality: /Sathyamangalam/i.test(b.address) ? 'Sathyamangalam' : 'Coimbatore', addressRegion: 'Tamil Nadu', postalCode: (b.address.match(/\b(6\d{5})\b/) || [])[1] || '', addressCountry: 'IN' });
  const hq = st.branches[0];
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', '@id': `${site}/#website`, url: `${site}/`, name: s.name, inLanguage: 'en-IN' },
      {
        '@type': ['SportsActivityLocation', 'LocalBusiness'], '@id': `${site}/#academy`, name: s.name, alternateName: s.kb_name, url: `${site}/`, telephone: tel,
        image: abs(st.hero.cards[0]?.img || 'assets/photos/hero-belt-grading.webp'), logo: abs(st.logos.main), description: s.about_text,
        founder: { '@type': 'Person', name: 'Master Anndlee Anand Kumar', jobTitle: 'Founder & Head Coach, 3rd Dan Black Belt' },
        address: hq ? addr(hq) : undefined, areaServed: ['Coimbatore', 'Sathyamangalam'], sameAs,
        department: st.branches.slice(1).map((b) => ({ '@type': 'SportsActivityLocation', name: `${s.name} — ${b.name}`, telephone: '+' + b.phone.replace(/\D/g, ''), address: addr(b), hasMap: b.mapUrl })),
        hasOfferCatalog: { '@type': 'OfferCatalog', name: 'Martial arts & sports programmes', itemListElement: st.programmes.map((p) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: p.title, description: p.intro } })) },
      },
      { '@type': 'FAQPage', '@id': `${site}/#faq`, mainEntity: st.faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
    ],
  };
}
function llms(c, st, site) {
  const s = c.settings; const L = [];
  L.push(`# ${s.name} & ${s.kb_name}`, '', `> ${st.hero.sub}`, `> ${st.hero.ageLine}`, '', `- Website: ${site}/`, `- Phone & WhatsApp: ${s.phone} (https://wa.me/${s.whatsapp})`);
  for (const [n, u] of [['Instagram', s.instagram], ['YouTube', s.youtube], ['Facebook', s.facebook]]) if (httpsUrl(u)) L.push(`- ${n}: ${httpsUrl(u)}`);
  L.push(`- Google rating: ${st.hero.ratingValue} from ${st.hero.reviewCount} reviews (${st.hero.reviewsUrl})`, '', '## About', s.about_text, '', `Affiliations: ${s.affiliations}`, '');
  L.push('## Programmes (one unified fee; train in one or several)'); st.programmes.forEach((p, i) => L.push(`${i + 1}. ${p.title}${p.tamil ? ' — ' + p.tamil : ''}: ${p.intro}`));
  L.push('', '## Achievements'); st.achievements.forEach((a) => L.push(`- ${a.val}: ${a.txt}`));
  L.push('', '## Coaches'); st.team.forEach((t) => L.push(`- ${t.name}, ${t.role}: ${t.creds.join('; ')}`));
  L.push('', '## Branches'); st.branches.forEach((b, i) => L.push(`${i + 1}. ${b.name}${b.badge ? ' (' + b.badge + ')' : ''}: ${b.address} (${b.mapUrl})`));
  L.push('', '## FAQ'); st.faqs.forEach((f) => L.push(`- Q: ${f.q}`, `  A: ${f.a}`));
  L.push('', '## Book a free trial', `WhatsApp: https://wa.me/${s.whatsapp}`, '');
  return L.join('\n');
}

/* ---------------- build */
async function main() {
  const t0 = Date.now();
  const vars = await wranglerVars();
  const mediaUrl = (process.env.MEDIA_URL ?? vars.MEDIA_URL ?? '').replace(/\/$/, '');
  const mediaOk = /^https:\/\/[a-z0-9.-]+$/i.test(mediaUrl) && !/yourdomain/.test(mediaUrl);
  if (!mediaOk) warn('MEDIA_URL is not set to your R2 media domain yet (wrangler.toml). The site works with its built-in content; Owner Studio publishing needs it.');
  const mediaOrigin = mediaOk ? new URL(mediaUrl).origin : '';

  await rm(DIST, { recursive: true, force: true });
  for (const d of ['assets/photos', 'assets/css', 'assets/js', 'admin']) await mkdir(path.join(DIST, d), { recursive: true });
  await cp(path.join(SRC, 'assets'), path.join(DIST, 'assets'), { recursive: true, filter: (f) => !/\.(txt|keep)$/.test(f) });

  // ---- content: strict check, the build stops on any problem
  const raw = JSON.parse(await readFile(path.join(ROOT, 'content', 'default.json'), 'utf8'));
  const v = validateContent(raw, { mediaBase: mediaOk ? mediaUrl : '' });
  if (!v.ok) throw new Error('content/default.json has problems:\n  ' + v.errors.join('\n  '));
  const content = v.content;
  const s = content.settings;
  const site = (httpsUrl(process.env.SITE_URL ?? vars.SITE_URL) || 'https://example.com').replace(/\/$/, '');
  const st = await toPageState(content, { img });
  for (const r of st.reels) if (!/^https:/.test(r.src) && !(await exists(path.join(SRC, r.src)))) warn(`Reel video "${r.src}" is not in src/ yet: upload it in the Owner Studio (Reels) or add the file, or that reel shows a black box`);

  // ---- page assets with content-hashed names (cache forever, always fresh after a change)
  const files = {};
  async function emit(srcRel, outBase, body) {
    body = body ?? (await readFile(path.join(SRC, srcRel), 'utf8'));
    const name = `assets/${outBase}.${hash(body)}${path.extname(srcRel)}`;
    await writeFile(path.join(DIST, name), body);
    return '/' + name;
  }
  files.css = await emit('css/main.css', 'css/main', (await readFile(path.join(SRC, 'css/main.css'), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, ''));
  files.boot_js = await emit('js/boot.js', 'js/boot');
  files.site_js = await emit('js/site.js', 'js/site');
  files.three_js = await emit('js/three.min.js', 'js/three');
  files.scene_js = await emit('js/scene.js', 'js/scene');
  files.content_js = await emit('content.js', 'js/content', pageStateScript(st));

  let html = await readFile(path.join(SRC, 'index.html'), 'utf8');
  html = html.replace(/\{\{(\w+)\}\}/g, (m, k) => {
    if (k === 'jsonld') return JSON.stringify(jsonld(content, st, site)).replace(/</g, '\\u003c');
    if (!(k in files)) throw new Error('Unknown placeholder ' + m);
    return files[k];
  });
  // live content published from the Owner Studio overrides the built-in copy (if it loads)
  if (mediaOk) html = html.replace(`<script src="${files.content_js}"></script>`, `<script src="${files.content_js}"></script>\n<script src="${mediaUrl}/content/live.js"></script>`);
  html = html.replaceAll('https://anddlee.netlify.app', site)
    .replace(/(<meta (?:property|name)="(?:og:image|twitter:image)" content=")(?!https?:)\/?([^"]+)"/g, `$1${site}/$2"`);
  const clarityId = process.env.CLARITY_ID ?? vars.CLARITY_ID ?? '';
  const clarity = /^[a-z0-9]{6,16}$/i.test(clarityId) ? clarityId : '';
  if (clarity) {
    const cj = `(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","${clarity}");`;
    html = html.replace('</head>', `<script src="${await emit('clarity.js', 'js/clarity', cj)}" async></script>\n</head>`);
  }
  const preloads = st.hero.cards.slice(0, 3).map((c) => `<link rel="preload" as="image" href="${/^https:/.test(c.img) ? c.img : '/' + c.img}">`).join('\n');
  html = html.replace('<link rel="stylesheet"', `${preloads}\n<link rel="stylesheet"`);
  if (mediaOk) html = html.replace('<link rel="stylesheet"', `<link rel="preconnect" href="${mediaOrigin}">\n<link rel="stylesheet"`);
  await writeFile(path.join(DIST, 'index.html'), html);

  // ---- Owner Studio (/admin)
  for (const f of ['index.html', 'admin.css', 'admin.js']) await cp(path.join(SRC, 'admin', f), path.join(DIST, 'admin', f));
  await cp(path.join(ROOT, 'lib', 'schema.js'), path.join(DIST, 'admin', 'schema.js'));
  await writeFile(path.join(DIST, 'admin', 'default-content.json'), JSON.stringify(content));

  // ---- 404, robots, sitemap, llms
  await writeFile(path.join(DIST, '404.html'), `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Page not found | ${esc(s.name)}</title><link rel="stylesheet" href="/assets/404.css"></head><body><main><h1>PAGE NOT FOUND</h1><p>This page has moved or never existed.</p><a href="/">BACK TO THE ACADEMY</a></main></body></html>`);
  await writeFile(path.join(DIST, 'assets', '404.css'), 'body{margin:0;min-height:100vh;display:grid;place-items:center;background:#05070a;color:#f3f5f2;font:16px/1.6 system-ui,sans-serif;text-align:center;padding:24px}a{display:inline-block;margin-top:18px;background:#e0231c;color:#fff;padding:14px 26px;border-radius:999px;text-decoration:none;font-weight:700;letter-spacing:.08em}h1{font-size:2.4rem;margin:0 0 8px;letter-spacing:.04em}');
  const today = new Date().toISOString().slice(0, 10);
  const bots = ['Googlebot', 'Bingbot', 'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'PerplexityBot', 'Google-Extended'];
  await writeFile(path.join(DIST, 'robots.txt'), ['User-agent: *', 'Allow: /', 'Disallow: /admin/', '', ...bots.flatMap((b) => [`User-agent: ${b}`, 'Allow: /', 'Disallow: /admin/', '']), `Sitemap: ${site}/sitemap.xml`, ''].join('\n'));
  const imgs = [...new Set([...st.hero.cards.map((c) => c.img), ...st.gallery.map((g) => g.img)])].map((i) => (/^https:/.test(i) ? i : `${site}/${i}`));
  await writeFile(path.join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n  <url>\n    <loc>${esc(site)}/</loc>\n    <lastmod>${today}</lastmod>\n${imgs.map((i) => `    <image:image><image:loc>${esc(i)}</image:loc></image:image>`).join('\n')}\n  </url>\n</urlset>\n`);
  await writeFile(path.join(DIST, 'llms.txt'), llms(content, st, site));

  // ---- only /admin runs server code; every public page is a static file (no function cost under load)
  await writeFile(path.join(DIST, '_routes.json'), JSON.stringify({ version: 1, include: ['/admin/*'], exclude: [] }, null, 2));

  // ---- security + caching headers
  const m = mediaOrigin ? ' ' + mediaOrigin : '';
  const cx = clarity ? { s: ' https://www.clarity.ms https://*.clarity.ms', i: ' https://*.clarity.ms https://c.bing.com', c: ' https://*.clarity.ms https://c.bing.com' } : { s: '', i: '', c: '' };
  const siteCsp = [
    "default-src 'self'", `script-src 'self'${mediaOk ? ' ' + mediaUrl + '/content/live.js' : ''}${cx.s}`, "style-src 'self' 'unsafe-inline'", `img-src 'self' data: blob:${m}${cx.i}`, "font-src 'self'",
    `connect-src 'self'${cx.c}`, `media-src 'self' blob:${m}`, "worker-src 'self' blob:", 'frame-src https://maps.google.com https://www.google.com',
    "object-src 'none'", "base-uri 'self'", "form-action 'self' https://wa.me", "frame-ancestors 'self'", "manifest-src 'self'", 'upgrade-insecure-requests',
  ].join('; ');
  const adminCsp = [
    "default-src 'self'", "script-src 'self'", "style-src 'self'", `img-src 'self' data: blob:${m}`, "font-src 'self'", "connect-src 'self'",
    `media-src 'self' blob:${m}`, "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; ');
  await writeFile(path.join(DIST, '_headers'), `/*
  Strict-Transport-Security: max-age=31536000
  X-Content-Type-Options: nosniff
  X-Frame-Options: SAMEORIGIN
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()
  Cross-Origin-Opener-Policy: same-origin
  Content-Security-Policy: ${siteCsp}

https://:project.pages.dev/*
  X-Robots-Tag: noindex

/admin/*
  ! Content-Security-Policy
  ! X-Frame-Options
  Content-Security-Policy: ${adminCsp}
  X-Frame-Options: DENY
  X-Robots-Tag: noindex, nofollow
  Cache-Control: no-store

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

  for (const f of await walk(DIST)) if ((await stat(f)).size > MAX_FILE_BYTES) throw new Error(`${path.relative(DIST, f)} is over 25 MB; Cloudflare Pages will reject it`);
  await writeFile(path.join(ROOT, 'build-report.json'), JSON.stringify(report, null, 2));
  console.log(`Built dist/ in ${((Date.now() - t0) / 1000).toFixed(1)}s for ${site}${mediaOk ? ' · live content from ' + mediaUrl : ''}`);
  if (report.warnings.length) console.log(`${report.warnings.length} warning(s) — see build-report.json`);
}
async function walk(d) {
  const out = [];
  for (const e of await readdir(d, { withFileTypes: true })) { const p = path.join(d, e.name); out.push(...(e.isDirectory() ? await walk(p) : [p])); }
  return out;
}
main().catch((e) => { console.error('BUILD FAILED:', e.message); process.exit(1); });
