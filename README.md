# Anndlee Block Belt Academy — website

Same design and elements as the original page (3D torii-gate scene, lanterns, hero cards, reels, all 13 sections).
What changed is underneath: it loads about 14x lighter, the owner edits text, photos and videos at **/admin**, and it has proper security.
See **CHANGES.md** for the full list.

## Folder map

| Path | What it is |
|---|---|
| `src/index.html` | The page markup (same as the original, minus the embedded files) |
| `src/css/main.css` | All styles (same as the original) |
| `src/js/` | `boot.js`, `site.js` (sections, modals, booking form), `three.min.js` + `scene.js` (3D scene) |
| `src/assets/photos/` | Photos and logos (same file names as before) |
| `src/assets/videos/` | **Put the 5 reel videos here** (see below) |
| `src/assets/fonts/`, `src/assets/audio/` | Self-hosted fonts and the academy theme |
| `content/*.json` | All website text, one file per section (edited through /admin) |
| `functions/api/` | The /admin login (GitHub sign-in with an allow-list), runs on Cloudflare |
| `tools/cms-config.mjs` | The /admin editor forms (fields for each section) |
| `tools/build.mjs` | Builds `dist/` (reads content, optimises photos, adds /admin, security headers, sitemap, llms.txt) |
| `tests/` | Tests for the login (`node --test tests/*.test.mjs`) |
| `tools/verify.py` | Blocks a deploy if links, SEO, security headers or secrets are wrong |
| `tools/serve.mjs` | Local preview that behaves like Cloudflare Pages |
| `loadtest/k6-10k.js` | 10,000-visitor load test for your Cloudflare preview URL |
| `docs/` | Deploy guide, CMS guide, security checklist |

## Run it on your computer

Needs Node.js 20+ and Python 3.

```bash
npm install
npm run check        # build + verify
npm run preview      # open http://127.0.0.1:8788
```

## Go live

Follow **docs/DEPLOY-CLOUDFLARE.md** (GitHub → Cloudflare Pages → your domain → /admin editor). About 30 minutes, once.
Give the academy **docs/CMS-GUIDE.md**.

## Before launch: add the reel videos

The original page plays 5 reels, but the video files weren't in the file you sent. Upload them in **/admin ▸ Reels**, or put them here with these exact names
(MP4, H.264, **max 25 MB each**, which is Cloudflare's limit):

```
src/assets/videos/reel-01-nsn-palayam-kickboxing.mp4
src/assets/videos/reel-02-iska-2026.mp4
src/assets/videos/reel-03-world-hanmadang.mp4
src/assets/videos/reel-04-korea-welcome.mp4
src/assets/videos/reel-05-academy-promo.mp4
```

To shrink a video: `ffmpeg -i input.mp4 -vf "scale=-2:1280" -c:v libx264 -crf 28 -preset veryfast -c:a aac -b:a 96k -movflags +faststart reel-01-nsn-palayam-kickboxing.mp4`
