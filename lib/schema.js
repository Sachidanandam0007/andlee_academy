/**
 * One definition of the website content, shared by:
 *   - the build (tools/build.mjs)           -> default content baked into the site
 *   - the CMS screen (src/admin/admin.js)   -> builds every form from this
 *   - the CMS server (functions/admin/api)  -> validates every save and publish
 * so the three can never disagree.
 *
 * Field types: text, textarea, url, image, video, bool, select, list (fields), strings (list of text)
 */
export const GALLERY_CATEGORIES = ['Championships', 'International Competitions', 'State & National Competitions', 'Belt Grading', 'Training', 'Academy Events'];

const T = (name, label, o = {}) => ({ name, label, type: 'text', max: 200, ...o });
const A = (name, label, o = {}) => ({ name, label, type: 'textarea', max: 1500, ...o });
const U = (name, label, o = {}) => ({ name, label, type: 'url', max: 500, ...o });
const IMG = (name, label, o = {}) => ({ name, label, type: 'image', ...o });
const VID = (name, label, o = {}) => ({ name, label, type: 'video', ...o });
const B = (name, label, o = {}) => ({ name, label, type: 'bool', ...o });
const opt = { optional: true };

export const SECTIONS = [
  { key: 'settings', label: 'Academy details', icon: '⚙', single: true, fields: [
    T('name', 'Academy name', { hint: 'Used by Google and AI search; updates there after the next deploy' }), T('kb_name', 'Kickboxing wing name'), T('phone', 'Phone shown on the site', { max: 30 }),
    T('whatsapp', 'WhatsApp number', { hint: 'Digits only with country code, e.g. 919500208272', pattern: '^[0-9]{10,15}$', max: 15 }),
    U('instagram', 'Instagram link', opt), U('youtube', 'YouTube link', opt), U('facebook', 'Facebook link', opt),
    A('about_text', 'About the academy', { hint: 'Used by Google and AI search; updates there after the next deploy' }), T('affiliations', 'Affiliations (comma separated)', { max: 400 }),
    IMG('logo_main', 'Main logo'), IMG('logo_kb', 'Kickboxing logo'), IMG('personal_photo', 'Home-training section photo'),
  ] },
  { key: 'hero', label: 'Top of page', icon: '★', single: true, fields: [
    T('wing_badge', 'Small badge above the headline'), A('sub', 'Intro text', { max: 400 }), T('age_line', 'Age line (gold text)', { max: 300 }),
    T('cta_text', 'Button text', { max: 60 }), T('rating_value', 'Google rating', { hint: 'Must match your real Google profile', max: 5, pattern: '^[0-5](\\.[0-9])?$' }),
    T('review_count', 'Number of Google reviews', { max: 10 }), U('reviews_url', 'Google reviews link'),
    { name: 'cards', label: 'Floating photo cards', type: 'list', min: 1, max: 3, summary: 'title', fields: [IMG('img', 'Photo'), T('title', 'Title', { max: 60 }), T('tag', 'Small tag', { max: 40 })] },
  ] },
  { key: 'achievements', label: 'Achievement counters', icon: '🏆', max: 12, summary: 'val', fields: [T('val', 'Big number or word', { max: 30 }), T('txt', 'Text under it', { max: 200 })] },
  { key: 'reels', label: 'Reels (videos)', icon: '▶', max: 5, summary: 'title', fields: [
    T('title', 'Title', { max: 80 }), T('sub', 'Subtitle', { ...opt, max: 120 }), T('tag', 'Small tag', { ...opt, max: 40 }),
    VID('src', 'Video (MP4)', { hint: 'MP4 or WebM. Keep under 30 MB so it plays fast on phones (hard limit 95 MB).' }),
  ] },
  { key: 'cards', label: 'Achiever photo cards', icon: '▣', max: 8, summary: 'title', fields: [T('title', 'Title', { max: 80 }), T('sub', 'Subtitle', { ...opt, max: 120 }), IMG('img', 'Photo')] },
  { key: 'programmes', label: 'Six sports', icon: '🥋', max: 10, summary: 'title', fields: [
    T('id', 'Short id', { hint: 'lowercase, e.g. kickboxing', pattern: '^[a-z0-9-]+$', max: 40 }), T('num', 'Number', { max: 4 }),
    T('title', 'Title', { max: 80 }), T('subtitle', 'Subtitle', { ...opt, max: 120 }), T('tamil', 'Tamil line', { ...opt, max: 300 }),
    IMG('img', 'Photo'), B('isKB', 'Show the kickboxing logo on this card'),
    A('intro', 'Intro', { max: 600 }), A('training', 'Training', { ...opt, max: 600 }), A('benefits', 'Benefits', { ...opt, max: 600 }), A('events', 'Competitions', { ...opt, max: 600 }),
  ] },
  { key: 'levels', label: 'Five levels', icon: '⇡', max: 8, summary: 'lvl', fields: [T('lvl', 'Level name', { max: 80 }), A('desc', 'Description', { max: 400 })] },
  { key: 'team', label: 'Coaches', icon: '👤', max: 20, summary: 'name', fields: [
    T('name', 'Name', { max: 80 }), T('role', 'Role / belt', { max: 160 }), B('isMaster', 'Head coach (big card)'), IMG('avatar', 'Photo'),
    { name: 'creds', label: 'Achievements', type: 'strings', max: 8, itemMax: 300 },
  ] },
  { key: 'gallery', label: 'Gallery', icon: '🖼', max: 80, summary: 'cap', fields: [IMG('img', 'Photo'), { name: 'cat', label: 'Category', type: 'select', options: GALLERY_CATEGORIES }, T('cap', 'Caption', { max: 120 })] },
  { key: 'why', label: 'Why choose us', icon: '✓', max: 10, summary: 'heading', fields: [T('label', 'Small label', { max: 40 }), T('heading', 'Heading', { max: 80 }), A('desc', 'Text', { max: 400 }), IMG('img', 'Photo')] },
  { key: 'strengths', label: 'Strength cards', icon: '◆', max: 8, summary: 'title', fields: [T('title', 'Title', { max: 60 }), A('desc', 'Text', { max: 300 }), T('linkText', 'Link text', { max: 40 }), T('url', 'Link', { hint: 'A section like #faq, or a full https:// link', max: 500, pattern: '^(#[a-z0-9-]+|https://.+)$' })] },
  { key: 'reviews', label: 'Reviews', icon: '❝', max: 12, summary: 'author', fields: [
    { name: 'stars', label: 'Stars', type: 'select', options: ['★★★★★', '★★★★', '★★★'] },
    A('text', 'Review text', { hint: 'Real Google reviews only, with the name shown on Google', max: 800 }), T('author', 'Name', { max: 80 }), T('meta', 'Detail', { ...opt, max: 80 }),
  ] },
  { key: 'faqs', label: 'FAQ', icon: '?', max: 20, summary: 'q', fields: [T('q', 'Question', { max: 200 }), A('a', 'Answer', { max: 1500 })] },
  { key: 'branches', label: 'Branches', icon: '⌖', max: 10, summary: 'name', fields: [
    T('id', 'Short id', { pattern: '^[a-z0-9-]+$', max: 40 }), T('badge', 'Badge', { max: 80 }), T('name', 'Branch name', { max: 80 }),
    A('address', 'Full address', { max: 300 }), T('phone', 'Phone', { max: 30 }), T('progs', 'Programmes here', { max: 200 }),
    T('map_query', 'Google Maps search text', { max: 300, hint: 'What you would type in Google Maps to find this branch' }),
    U('map_url', 'Google Maps link (Directions button)', { ...opt, hint: 'In Google Maps: open the branch ▸ Share ▸ Copy link', pattern: '^https://(maps\\.app\\.goo\\.gl|goo\\.gl/maps|(www\\.)?google\\.(com|co\\.in)/maps)/[^\\s<>"\']*$' }),
    U('embed_url', 'Google Maps embed link (exact pin on the page)', { ...opt, hint: 'Google Maps ▸ Share ▸ Embed a map ▸ copy only the link inside src="…"', pattern: '^https://www\\.google\\.com/maps/embed\\?pb=[A-Za-z0-9!%._*~-]+$' }),
  ] },
];
export const REQUIRED_NONEMPTY = ['programmes', 'team', 'branches', 'faqs'];

/* ------------------------------------------------------------ validation */
const CTRL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
export function cleanText(v, max) { return String(v ?? '').replace(CTRL, '').trim().slice(0, max); }

function mediaOk(v, kind, mediaBase) {
  if (!v) return false;
  const img = 'webp|png|jpe?g|gif|avif', vid = 'mp4|webm|mov';
  if (kind === 'image' && new RegExp(`^/?assets/photos/[A-Za-z0-9._ ()-]+\\.(${img}|svg)$`, 'i').test(v) && !v.includes('..')) return true;
  if (kind === 'video' && new RegExp(`^/?assets/videos/[A-Za-z0-9._ ()-]+\\.(${vid})$`, 'i').test(v) && !v.includes('..')) return true;
  if (mediaBase && v.startsWith(mediaBase + '/')) return new RegExp(`^uploads/\\d{4}/\\d{2}/[A-Za-z0-9]+\\.(${kind === 'image' ? img : vid})$`).test(v.slice(mediaBase.length + 1));
  return false;
}

/** Validates and cleans content. Returns { ok, content, errors[] }. Never trusts the input shape. */
export function validateContent(input, { mediaBase = '' } = {}) {
  const errors = [];
  const out = {};
  const base = String(mediaBase || '').replace(/\/$/, '');
  const src = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const cleanField = (f, v, where) => {
    switch (f.type) {
      case 'bool': return v === true || v === 'true';
      case 'select': { const s = cleanText(v, 100); if (!f.options.includes(s)) { errors.push(`${where}: choose one of the options`); return f.options[0]; } return s; }
      case 'strings': return (Array.isArray(v) ? v : []).map((x) => cleanText(x, f.itemMax || 300)).filter(Boolean).slice(0, f.max || 20);
      case 'image': case 'video': {
        const s = cleanText(v, 600);
        if (!s) { if (!f.optional) errors.push(`${where}: please add a ${f.type === 'image' ? 'photo' : 'video'}`); return ''; }
        if (!mediaOk(s, f.type, base)) { errors.push(`${where}: this ${f.type === 'image' ? 'photo' : 'video'} link is not allowed; upload it instead`); return ''; }
        return s;
      }
      case 'list': {
        const arr = (Array.isArray(v) ? v : []).slice(0, f.max || 50).map((it, i) => cleanObj(f.fields, it, `${where} #${i + 1}`));
        if (f.min && arr.length < f.min) errors.push(`${where}: needs at least ${f.min}`);
        return arr;
      }
      default: {
        const s = cleanText(v, f.max || 500);
        if (!s && !f.optional) errors.push(`${where}: cannot be empty`);
        if (s && f.type === 'url' && !/^https:\/\/[^\s<>"']+$/.test(s)) errors.push(`${where}: must start with https://`);
        if (s && f.pattern && !new RegExp(f.pattern).test(s)) errors.push(`${where}: ${f.hint || 'wrong format'}`);
        return s;
      }
    }
  };
  const cleanObj = (fields, obj, where) => {
    const o = obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
    const r = {};
    for (const f of fields) r[f.name] = cleanField(f, o[f.name], `${where} › ${f.label}`);
    return r;
  };
  for (const s of SECTIONS) {
    if (s.single) out[s.key] = cleanObj(s.fields, src[s.key], s.label);
    else {
      const items = Array.isArray(src[s.key]?.items) ? src[s.key].items : [];
      if (items.length > s.max) errors.push(`${s.label}: maximum ${s.max} items`);
      out[s.key] = { items: items.slice(0, s.max).map((it, i) => cleanObj(s.fields, it, `${s.label} #${i + 1}`)) };
      if (REQUIRED_NONEMPTY.includes(s.key) && !out[s.key].items.length) errors.push(`${s.label}: add at least one`);
    }
  }
  return { ok: errors.length === 0, content: out, errors };
}

/* ------------------------------------------------------------ content -> what the page code expects */
const rel = (v) => (v && !/^https?:/.test(v) ? String(v).replace(/^\//, '') : v || '');
const slugId = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Converts validated content into the page's own state shape (DEFAULTS + counters + branches). */
export function toPageState(c, { img = rel } = {}) {
  const s = c.settings, h = c.hero;
  const pick = async (v, fb) => (await img(v)) || rel(fb);
  return (async () => {
    const programmes = [];
    for (const [i, p] of c.programmes.items.entries()) programmes.push({ id: p.id || slugId(p.title), num: p.num || String(i + 1).padStart(2, '0'), title: p.title, subtitle: p.subtitle, tamil: p.tamil, img: await pick(p.img, '/assets/photos/hero-belt-grading.webp'), vaultKey: '', isKB: !!p.isKB, intro: p.intro, training: p.training, benefits: p.benefits, events: p.events });
    const team = [];
    for (const t of c.team.items) team.push({ name: t.name, role: t.role, isMaster: !!t.isMaster, avatar: await pick(t.avatar, '/assets/photos/anndlee-block-belt-logo.png'), vaultKey: '', creds: t.creds });
    const reels = [];
    for (const [i, r] of c.reels.items.entries()) if (r.src) reels.push({ id: 'r' + (i + 1), title: r.title, sub: r.sub, tag: r.tag, src: rel(r.src), vaultKey: '' });
    const cards = []; for (const k of c.cards.items) cards.push({ title: k.title, sub: k.sub, img: await pick(k.img, '/assets/photos/hero-belt-grading.webp'), vaultKey: '' });
    const wdt7 = []; for (const [i, w] of c.why.items.entries()) wdt7.push({ icon: String(i + 1).padStart(2, '0'), label: w.label || String(i + 1).padStart(2, '0'), heading: w.heading, desc: w.desc, img: await pick(w.img, '/assets/photos/hero-belt-grading.webp'), vaultKey: '' });
    const gallery = []; for (const g of c.gallery.items) { const u = await img(g.img); if (u) gallery.push({ img: u, vaultKey: '', cat: g.cat, cap: g.cap }); }
    const heroCards = []; for (const k of h.cards) heroCards.push({ img: await pick(k.img, '/assets/photos/hero-belt-grading.webp'), vaultKey: '', title: k.title, tag: k.tag });
    return {
      settings: { whatsapp: s.whatsapp, phone: s.phone, instagram: s.instagram, youtube: s.youtube, facebook: s.facebook },
      updatedAt: 0,
      logos: { main: await pick(s.logo_main, '/assets/photos/anndlee-block-belt-logo.png'), kb: await pick(s.logo_kb, '/assets/photos/anndlee-kickboxing-logo.jpg'), mainVaultKey: '', kbVaultKey: '' },
      personalPhoto: { img: await pick(s.personal_photo, '/assets/photos/hero-kid-kick.webp'), vaultKey: '' },
      hero: { wingBadge: h.wing_badge, sub: h.sub, ageLine: h.age_line, ctaText: h.cta_text || 'BOOK YOUR FREE TRIAL →', ratingValue: h.rating_value, reviewCount: h.review_count, reviewsUrl: h.reviews_url, cards: heroCards },
      programmes, team, reels, cards, wdt7,
      strengthCards: c.strengths.items.map((k) => ({ title: k.title, desc: k.desc, linkText: k.linkText || 'Learn more ↗', url: k.url })),
      gallery,
      reviews: c.reviews.items.map((r) => ({ stars: r.stars, text: r.text, author: r.author, meta: r.meta })),
      faqs: c.faqs.items.map((f) => ({ q: f.q, a: f.a })),
      achievements: c.achievements.items.map((a) => ({ val: a.val, txt: a.txt })),
      levels: c.levels.items.map((l) => ({ lvl: l.lvl, desc: l.desc })),
      branches: c.branches.items.map((b) => {
        const q = b.map_query || b.address;
        return { id: b.id || slugId(b.name), badge: b.badge, name: b.name, address: b.address, phone: b.phone || s.phone, progs: b.progs,
          mapUrl: b.map_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`,
          embedUrl: b.embed_url || `https://maps.google.com/maps?q=${encodeURIComponent(q)}&output=embed`, selectVal: b.name };
      }),
    };
  })();
}

/** The JavaScript file the live site loads. `<` is escaped so content can never close the script. */
export function pageStateScript(state) {
  return 'window.ANNDLEE_CONTENT=' + JSON.stringify(state).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029') + ';';
}
