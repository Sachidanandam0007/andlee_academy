# What changed from the original index.html

**Design: the original**, with the same markup, styles, 3D scene, animations and all 13 sections, **plus the updates you asked for** (below).

## Design updates requested (20 Dec 2026)
- Hero headline "Train hard. Fight smart. Transform lives." in **Times New Roman** (Tinos, the same letter shapes, on phones without it).
- Age line: "Training for ages 4+ — children, teenagers, adults and seniors, including boys, girls, women and men."
- **New AnndLee Kick-Boxing Academy logo** everywhere the kick-boxing logo appears (hero badge, sport cards, footer), shown whole with its belt.
- Header "ANNDLEE · BLOCK BELT ACADEMY · COIMBATORE" is bigger.
- Official affiliations: CDAKA, ISKA India, **ISKA TN**, CODISTA, TNTA (TNSKA and WAKO India removed everywhere they were listed as affiliations;
  coaches' own WAKO championship titles are kept, as they are achievements).
- Proven experience: "**3 International Bronze** … World Hanmadang Taekwondo Championships, **South Korea**."
- Free-trial form, personal training: location type now also has **At Academy**.
- Branches: Directions buttons open the exact Google Maps links you gave; each branch also accepts an exact map embed in the Owner Studio.

## Speed
| | Original | Now |
|---|---|---|
| index.html | 12.9 MB (photos, music, code embedded as text) | 44 KB |
| First visit, desktop | 12.6 MB | about 0.9 MB |
| First visit, phone | 12.6 MB | about 0.8 MB |
| Repeat visit | everything again | only the page (the rest is cached) |
- Music (2.4 MB) loads on the visitor's first tap instead of on page load; it behaves the same.
- Logos 452 KB → 48 KB; fonts, including Tamil, are hosted on your own domain.
- Owner uploads are resized on the phone before upload (a 4000×3000 photo becomes about 14–200 KB).

## Owner Studio (CMS)
- **Removed:** the old hidden panel (Ctrl+Alt+O+P). Its edits stayed in the owner's own browser (visitors never saw them),
  its default login was `admin`, and its password hash was readable in the page source.
- **Added:** a real private Owner Studio at `/admin`, behind Google sign-in (allowed Gmail only) **and** the owner password.
  It edits every section, uploads photos and videos, and offers draft, publish, version history with restore, a media library,
  password change and an activity log. It works on phones, tablets and computers. No GitHub involved.
- **Hidden entrances:** Ctrl+Alt+O+P on a computer, or hold the footer logo for 3 seconds on a phone.
- Phone, WhatsApp and social links across the page follow the published Academy details.

## Fixed
- Page could scroll a few pixels sideways.
- Title (102 characters) and description (240+) were too long for Google; now 55 and 148.
- Social share images used relative links (broken previews); now absolute.
- "Strength card" links all jumped to the top of the page; now they go to their sections.
- Sitemap listed non-pages; now the real page and its photos.
- Structured data built from the same content as the page; removed the self-published star rating Google ignores.
- Missing reel videos are reported at build time (upload them in the Owner Studio ▸ Reels).

## Security
See docs/SECURITY.md. Strict security headers, two locks on /admin, server-side validation, safe uploads, rate-limited
login, audit log, 64 automated checks, and an independent code review (all findings fixed).

## Removed
`nginx-loadbalancer-ssl.conf` (pointed at made-up servers), `SECURITY_OPS_RUNBOOK.md`, `health.json`, `netlify.toml`.
Cloudflare's network is the load balancer.

## Owner's decision
The 3 cards in "Trusted by parents" are written highlights shown with stars, not real reviews.
Replace them with real Google reviews in Owner Studio ▸ Reviews.
