# What changed from the original index.html

**Design: nothing.** Same markup, classes, styles, 3D torii-gate scene, lanterns, hero cards, reels, booking modal and all 13 sections.
Tested side by side on desktop and iPhone: every section sits at the same position, to the pixel.

## Speed
| | Original | Now |
|---|---|---|
| index.html | 12.9 MB (photos, music and code embedded as text) | 44 KB |
| Downloaded on first visit (desktop) | 12.6 MB | 0.87 MB |
| Downloaded on first visit (phone) | 12.6 MB | 0.79 MB |
| Repeat visits | everything again | only the HTML (everything else cached for a year) |

- Photos, fonts, music and scripts are separate files with long cache times; CSS/JS names change when their content changes, so updates always show.
- The 2.4 MB academy theme now downloads on the visitor's first tap (when browsers allow sound anyway), not on page load. Playback behaves the same.
- Logos resized (452 KB → 48 KB PNG, 115 KB → 36 KB JPG).
- Fonts (including the Tamil font) are served from your own domain, with no Google Fonts or third-party Supabase bucket.
- Hero photos preload; Cloudflare serves everything from the city nearest the visitor, with Brotli compression.

## Content management (CMS)
- **Removed:** the hidden "Owner Studio" (Ctrl+Alt+O+P). Its edits were saved only in the owner's own browser (visitors never saw them),
  its default login was `admin`, and its password hash was readable by anyone in the page source.
- **Added:** a real editor at **/admin** (Sveltia CMS). The owner signs in with GitHub (2-factor), edits text, uploads photos
  (auto-resized to WebP) and reel videos (max 25 MB), and presses Save. The change is committed to GitHub and Cloudflare
  publishes it in about 1–2 minutes. Every change is kept in history and can be undone.
- Login runs on the server (Cloudflare Pages Functions): one-time state cookie against forged logins, username allow-list,
  the token is only handed to the editor on your own domain, and refused users' tokens are revoked. 8 automated tests cover this.

## Errors fixed
- Page could scroll a few pixels sideways on desktop.
- Title (102 characters) and meta description (240+) were too long and got cut off in Google; now 55 and 148.
- `og:image` / `twitter:image` were relative links (social previews broke); now absolute.
- Sitemap listed `llms.txt` and `health.json` as pages; now lists the real page and its photos.
- Missing reel videos are flagged at build time (the 5 MP4s weren't in the file; see README).
- Structured data now comes from the same content as the page, so it can't drift; removed the self-published star rating that Google ignores for local businesses.

## Security
- Strict Content-Security-Policy: scripts only from your own domain, no inline or eval code (the original allowed inline scripts and Google sign-in).
- HSTS, nosniff, frame protection, Referrer-Policy, Permissions-Policy, Cross-Origin-Opener-Policy via Cloudflare `_headers`.
- `.pages.dev` preview addresses are hidden from Google.
- Every build is checked by `tools/verify.py` (broken links, SEO, headers, leaked secrets, file sizes) and GitHub Actions; a failed check stops the deploy.
- Image library updated to sharp 0.35.6 (0.33 had high-severity libvips bugs). `npm audit`: no high or critical issues.

## Removed files (did nothing on Cloudflare)
`nginx-loadbalancer-ssl.conf` (pointed at made-up internal servers), `SECURITY_OPS_RUNBOOK.md`, `health.json`, `netlify.toml`.
Load balancing and DDoS protection come from Cloudflare's network; see docs/DEPLOY-CLOUDFLARE.md.

## Not changed (owner's decision)
The 3 cards in "Trusted by parents" are summary highlights shown with 5 stars, not quotes from real reviewers.
Consider replacing them with real Google reviews (name + text) in **/admin ▸ Reviews**.
