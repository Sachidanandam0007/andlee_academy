# Anndlee Block Belt Academy — website + private Owner Studio

Same design and every element as the original page (3D torii-gate scene, lanterns, floating hero cards, reels, all 13 sections),
now fast, secure, and editable by the owner from a hidden, private **Owner Studio** at `/admin`.

**Start here:** `docs/DEPLOY-CLOUDFLARE.md` (go live) · `docs/CMS-GUIDE.md` (for the owner) · `docs/SECURITY.md` · `CHANGES.md`

## How it fits together
```
Visitors ──► Cloudflare network (300+ cities, the load balancer + DDoS shield)
               ├─ static website files (Pages)            free, unlimited
               └─ photos, videos, live content (R2)       media.yourdomain.in, cached
Owner ─────► /admin ─► Google sign-in (Cloudflare Access, allowed Gmail only)
                    └► owner password ─► Owner Studio ─► server code (Pages Functions)
                                                         ├─ D1: password hash, sessions, drafts, history, activity
                                                         └─ R2: uploads + published content file
```
No GitHub inside the CMS. Publishing writes one content file to R2; the website picks it up within about a minute.

## Folder map
| Path | What it is |
|---|---|
| `src/index.html`, `src/css`, `src/js` | The original page (same design), split into cached files |
| `src/admin/` | The Owner Studio screens (phone, tablet, desktop) |
| `src/assets/` | Photos, fonts, the academy theme |
| `content/default.json` | Starting content (the Owner Studio takes over after the first Publish) |
| `lib/schema.js` | One definition of all content: builds the CMS forms and checks every save |
| `lib/access.js`, `lib/cms.js` | Google sign-in check, password hashing, sessions, upload checks |
| `functions/admin/` | Owner Studio server code (runs only for /admin) |
| `migrations/` | Database tables |
| `wrangler.toml` | Cloudflare settings (domain, media domain, allowed Gmails, database) |
| `tools/build.mjs` · `verify.py` · `deploy.mjs` · `serve.mjs` | Build · checks · one-command deploy · local preview |
| `tests/` | Full local test of the Cloudflare stack: browser journey + attack tests |
| `loadtest/k6-10k.js` | 10,000-visitor load test for your preview address |

## Commands
```bash
npm install
npm run preview      # website only, http://127.0.0.1:8788
npm run dev:full     # website + Owner Studio + database + storage, all local
npm run deploy       # checks everything, then publishes to Cloudflare
```

## Where to keep this code safely (free)
The website's public files (HTML, CSS, JS) can always be seen by visitors in any browser; that's how websites work. What must stay private
is this project folder, and it holds **no passwords or secrets** (the owner password exists only as a hash in Cloudflare's database).

**Recommended: a private GitHub repository, used only as a backup with history, not connected to the CMS.**
- Free and private: only people you invite can see it. Turn on 2-factor on the GitHub account.
- You deploy from your computer with `npm run deploy`, so nothing on GitHub can publish the site.
- Create it at github.com ▸ New ▸ Private, then upload this folder (without `node_modules`, `dist`, `.wrangler`).

Free alternatives, equally private: **GitLab** (private projects) or **Bitbucket** (up to 5 users).
Without Git at all, keep a dated zip of this folder in **Google Drive** or **OneDrive**, so every change has a copy to go back to.

**Hosting** is Cloudflare's free plan (Pages + Functions + D1 + R2 + Access); see the table in `docs/DEPLOY-CLOUDFLARE.md`.
Free alternatives such as Netlify or Vercel would need a separate paid database and storage for the Owner Studio, so Cloudflare is the best fit at zero cost.
