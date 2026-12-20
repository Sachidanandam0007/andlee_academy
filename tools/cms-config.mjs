/*
 * Sveltia CMS configuration for /admin. Each website section is one form ("singleton")
 * that edits one file in content/. Photos upload to src/assets/photos, videos to src/assets/videos.
 * Saving in the CMS commits to GitHub; Cloudflare Pages then rebuilds the site (about 1-2 minutes).
 */
const t = (name, label, extra = {}) => ({ name, label, widget: 'string', ...extra });
const txt = (name, label, extra = {}) => ({ name, label, widget: 'text', ...extra });
const photo = (name, label, extra = {}) => ({ name, label, widget: 'image', choose_url: false, ...extra });
const yes = (name, label, hint) => ({ name, label, widget: 'boolean', default: false, required: false, ...(hint ? { hint } : {}) });
const list = (label, fields, extra = {}) => ({ name: 'items', label, widget: 'list', fields, ...extra });
const opt = { required: false };

const GALLERY_CATS = ['Championships', 'International Competitions', 'State & National Competitions', 'Belt Grading', 'Training', 'Academy Events'];

export function cmsConfig({ repo, branch = 'main', site }) {
  return {
    backend: {
      name: 'github',
      repo,
      branch,
      base_url: site,                 // our own login function on Cloudflare (functions/api/auth.js)
      auth_endpoint: 'api/auth',
      auth_methods: ['oauth'],        // no pasting personal tokens: only the allow-listed GitHub login
      commit_messages: {
        create: 'CMS: create {{collection}} "{{slug}}"',
        update: 'CMS: update {{collection}} "{{slug}}"',
        delete: 'CMS: delete {{collection}} "{{slug}}"',
        uploadMedia: 'CMS: upload "{{path}}"',
        deleteMedia: 'CMS: delete "{{path}}"',
      },
    },
    app_title: 'Anndlee Website Editor',
    site_url: site,
    display_url: site,
    logo: { src: '/assets/photos/anndlee-block-belt-logo.png' },
    media_folder: 'src/assets/photos',
    public_folder: '/assets/photos',
    media_libraries: {
      default: {
        config: {
          max_file_size: 15 * 1024 * 1024,
          slugify_filename: true,
          // phone photos are converted to WebP and resized in the browser before upload
          transformations: { raster_image: { format: 'webp', quality: 82, width: 2000, height: 2000 } },
        },
      },
    },
    slug: { encoding: 'ascii', clean_accents: true },
    singletons: [
      {
        name: 'settings', label: 'Academy details', file: 'content/settings.json', format: 'json',
        fields: [
          t('site_url', 'Website address', { hint: 'Your domain with https:// and no slash at the end, e.g. https://anndleeacademy.in', pattern: ['^https://[^/]+$', 'Start with https:// and do not end with /'] }),
          t('name', 'Academy name'), t('kb_name', 'Kickboxing wing name'),
          t('phone', 'Phone (shown on the site)'),
          t('whatsapp', 'WhatsApp number', { hint: 'Digits only with country code, e.g. 919500208272', pattern: ['^[0-9]{10,15}$', 'Digits only, with country code'] }),
          t('instagram', 'Instagram link', opt), t('youtube', 'YouTube link', opt), t('facebook', 'Facebook link', opt),
          txt('about_text', 'About the academy (used by Google and AI search)'),
          t('affiliations', 'Affiliations (comma separated)'),
          photo('logo_main', 'Main logo'), photo('logo_kb', 'Kickboxing logo'),
          photo('personal_photo', 'Home-training section photo'),
          t('clarity_id', 'Microsoft Clarity ID (optional, free visitor heatmaps)', { required: false, pattern: ['^[a-z0-9]{0,16}$', 'Letters and numbers only'] }),
        ],
      },
      {
        name: 'hero', label: 'Top of page', file: 'content/hero.json', format: 'json',
        fields: [
          t('wing_badge', 'Small badge above the headline'), txt('sub', 'Intro text'), t('age_line', 'Age line (gold text)'),
          t('cta_text', 'Button text'), t('rating_value', 'Google rating', { hint: 'Must match the real Google profile, e.g. 4.8' }),
          t('review_count', 'Number of Google reviews', { hint: 'e.g. 190+' }), t('reviews_url', 'Google reviews link'),
          { name: 'cards', label: 'Floating photo cards (3)', widget: 'list', min: 1, max: 3, fields: [photo('img', 'Photo'), t('title', 'Title'), t('tag', 'Small tag')] },
        ],
      },
      { name: 'achievements', label: 'Achievement counters', file: 'content/achievements.json', format: 'json',
        fields: [list('Counters', [t('val', 'Big number or word', { hint: 'e.g. 60+' }), t('txt', 'Text under it')], { summary: '{{fields.val}} — {{fields.txt}}' })] },
      {
        name: 'reels', label: 'Reels (videos)', file: 'content/reels.json', format: 'json',
        fields: [list('Reels', [
          t('title', 'Title'), t('sub', 'Subtitle', opt), t('tag', 'Small tag', opt),
          { name: 'src', label: 'Video (MP4, max 25 MB)', hint: 'Short clips load faster. Up to 5 reels.', widget: 'file', choose_url: false, accept: 'video/mp4,video/webm', media_folder: '/src/assets/videos', public_folder: '/assets/videos',
            media_libraries: { default: { config: { max_file_size: 25 * 1024 * 1024 } } } },
        ], { max: 5, summary: '{{fields.title}}' })],
      },
      { name: 'cards', label: 'Achiever photo cards', file: 'content/cards.json', format: 'json',
        fields: [list('Cards', [t('title', 'Title'), t('sub', 'Subtitle', opt), photo('img', 'Photo')], { summary: '{{fields.title}}' })] },
      {
        name: 'programmes', label: 'Six sports', file: 'content/programmes.json', format: 'json',
        fields: [list('Programmes', [
          t('id', 'Short id (no spaces)', { hint: 'e.g. kickboxing', pattern: ['^[a-z0-9-]+$', 'Lowercase letters, numbers and dashes'] }),
          t('num', 'Number', { hint: '01, 02 …' }), t('title', 'Title'), t('subtitle', 'Subtitle', opt), t('tamil', 'Tamil line', opt),
          photo('img', 'Photo'), yes('isKB', 'Show kickboxing logo on this card'),
          txt('intro', 'Intro'), txt('training', 'Training', opt), txt('benefits', 'Benefits', opt), txt('events', 'Competitions', opt),
        ], { summary: '{{fields.num}} {{fields.title}}' })],
      },
      { name: 'levels', label: 'Five levels', file: 'content/levels.json', format: 'json',
        fields: [list('Levels', [t('lvl', 'Level name'), txt('desc', 'Description')], { summary: '{{fields.lvl}}' })] },
      {
        name: 'team', label: 'Coaches', file: 'content/team.json', format: 'json',
        fields: [list('Coaches', [
          t('name', 'Name'), t('role', 'Role / belt'), yes('isMaster', 'Head coach (big card)'), photo('avatar', 'Photo'),
          { name: 'creds', label: 'Achievements', widget: 'list', field: t('cred', 'Achievement') },
        ], { summary: '{{fields.name}}' })],
      },
      {
        name: 'gallery', label: 'Gallery', file: 'content/gallery.json', format: 'json',
        fields: [list('Photos', [photo('img', 'Photo'), { name: 'cat', label: 'Category', widget: 'select', options: GALLERY_CATS }, t('cap', 'Caption')], { summary: '{{fields.cap}}' })],
      },
      { name: 'why', label: 'Why choose us', file: 'content/why.json', format: 'json',
        fields: [list('Highlights', [t('label', 'Small label'), t('heading', 'Heading'), txt('desc', 'Text'), photo('img', 'Photo')], { summary: '{{fields.heading}}' })] },
      { name: 'strengths', label: 'Strength cards', file: 'content/strengths.json', format: 'json',
        fields: [list('Cards', [t('title', 'Title'), txt('desc', 'Text'), t('linkText', 'Link text'), t('url', 'Link', { hint: 'A section like #faq, or a full https:// link' })], { summary: '{{fields.title}}' })] },
      {
        name: 'reviews', label: 'Reviews', file: 'content/reviews.json', format: 'json',
        fields: [list('Reviews', [{ name: 'stars', label: 'Stars', widget: 'select', options: ['★★★★★', '★★★★', '★★★'], default: '★★★★★' }, txt('text', 'Review text', { hint: 'Paste a real Google review only, with the name as shown on Google' }), t('author', 'Name'), t('meta', 'Detail (e.g. Parent · NGGO Colony)', opt)], { summary: '{{fields.author}}' })],
      },
      { name: 'faqs', label: 'FAQ', file: 'content/faqs.json', format: 'json',
        fields: [list('Questions', [t('q', 'Question', { hint: 'FAQs also appear in Google results' }), txt('a', 'Answer')], { summary: '{{fields.q}}' })] },
      {
        name: 'branches', label: 'Branches', file: 'content/branches.json', format: 'json',
        fields: [list('Branches', [
          t('id', 'Short id', { pattern: ['^[a-z0-9-]+$', 'Lowercase letters, numbers and dashes'] }), t('badge', 'Badge'), t('name', 'Branch name'),
          txt('address', 'Full address'), t('phone', 'Phone'), t('progs', 'Programmes here'), t('map_query', 'Google Maps search text', { hint: 'What you would type into Google Maps to find this branch' }),
        ], { summary: '{{fields.name}}' })],
      },
    ],
  };
}
