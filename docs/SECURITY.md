# Security check (website-security-20), 20 Dec 2026

**Result: safe to launch once the Cloudflare settings in DEPLOY-CLOUDFLARE.md step 5 are on.**
PASS 18 · FIXED (were problems in the original) 6 of those · N/A 2 · NOT CHECKED: the live GitHub sign-in on your domain (needs your OAuth App; the code is tested with a simulated GitHub)

What kind of site this is: a static site (no database, no visitor logins). Content is edited at /admin, saved to GitHub, and built into static files. The only server code is the two-file /admin login on Cloudflare.
The free-trial and enquiry forms open WhatsApp with the details filled in; nothing is stored on the website.

| # | Check | Result |
|---|---|---|
| 1 | Secret keys in public files | **PASS.** None. `tools/verify.py` scans every published file for passwords, API keys, tokens and the deploy hook on every build |
| 2 | Secrets in environment variables | **PASS.** `GITHUB_CLIENT_SECRET` is a Cloudflare Secret, read only by the login function; nothing secret is in the repository; `.env` is git-ignored |
| 3 | Admin pages protected on the server | **FIXED.** The original's hidden "Owner Studio" (Ctrl+Alt+O+P) checked its password in the visitor's browser with the hash in the page. Removed. The new /admin page holds no data or secrets; saving needs a GitHub token that only the server-side login hands out, to allow-listed users who also have write access to the repository |
| 4 | Proven login service | **PASS.** GitHub OAuth with 2-factor; state cookie (`__Host-`, Secure, HttpOnly, SameSite) blocks forged logins; token goes only to your own origin; refused users' tokens are revoked. Tested in `tests/cms-login.test.mjs` (8 tests) |
| 5 | Users see only their own data | N/A. No user accounts |
| 6 | Validate input | **PASS.** Editor fields have patterns (phone, domain, ids); the build cleans and length-limits every value; uploads are limited (photos 15 MB, videos 25 MB) and photos are re-encoded by sharp |
| 7 | XSS | **PASS.** Tested with `<script>` and `onerror=` payloads in the content: shown as plain text, nothing ran. Content is JSON-encoded and rendered through the page's existing `esc()`; the login page escapes everything and uses a nonce CSP |
| 8 | Rate limits | **PASS (host).** Cloudflare WAF rate-limit rule + Bot Fight Mode; optional rule limiting /admin and /api to India (DEPLOY step 5). GitHub rate-limits its own login |
| 9 | API endpoints | **PASS.** Only /api/auth and /api/callback; both validate input, never cache (`no-store`), and are hidden from search |
| 10 | CORS | **PASS.** No CORS headers are sent, so other sites can't call the login endpoints from a browser |
| 11 | Security headers | **FIXED.** Strict CSP (`script-src 'self'`, no inline or eval scripts, `object-src 'none'`, `frame-ancestors 'self'`), HSTS, nosniff, Referrer-Policy, Permissions-Policy, COOP. The original needed `'unsafe-inline'` for scripts and allowed Google sign-in and a third-party Supabase bucket. HSTS starts without `preload` on purpose |
| 12 | Debug mode off | **PASS.** No source maps, no debug logs |
| 13 | Dependencies up to date | **PASS.** sharp 0.35.6 (build only) and Sveltia CMS 5.14.0 (admin only). `npm audit`: no high or critical issues; 1 moderate in a CSS parser used inside the editor's SVG optimiser (admin-only). GitHub Actions re-audits on every push |
| 14 | Unused packages | **PASS.** Two dependencies, both used |
| 15 | Exposed files | **PASS.** Only `dist/` is published; verify.py fails on dot-files, backups, logs, .env, zips |
| 16 | Database security | N/A. No database. Content lives in the private GitHub repository with full history (backup and undo) |
| 17 | Password hashing | **FIXED.** The browser-side SHA-256 password and default `admin` login are gone; there are no passwords of ours anywhere |
| 18 | Secrets in Git history | **PASS.** New repository; no secrets were ever committed |
| 19 | Full audit of user journeys | **PASS.** Page load, booking modal → WhatsApp, maps, gallery lightbox, reels, /admin load (no CSP errors), login (forged, refused and allowed users), photo upload → optimised WebP, edited text → page, FAQ data and llms.txt |
| 20 | Final verification | **PASS.** Desktop and iPhone 13 rendering compared against the original: same 13 sections and counts; no console errors except the 5 reel videos still to be added |

Also fixed: fonts and the Tamil font were loaded from third-party servers (a Supabase bucket owned by the page-builder tool, and Google Fonts). They're now self-hosted, so the site no longer depends on someone else's storage.

Not part of this website (if added later, review again): online payments, student logins, storing enquiries in a database.
A review by an experienced developer is recommended before adding any of those.

/admin security policy: the editor loads its fonts and some code from pinned CDN paths (unpkg.com/@sveltia/, cdn.jsdelivr.net/fontsource/). These are allowed **only on /admin**; the public website allows scripts from your own domain only.
