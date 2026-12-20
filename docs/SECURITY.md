# Security review — 20 Dec 2026

**Result: safe to launch once docs/DEPLOY-CLOUDFLARE.md steps 5 and 8 are done.** No site is ever "completely secure";
have an experienced developer review again before adding payments, student logins or stored enquiries.

## How the Owner Studio is protected (defence in depth)
1. **Hidden:** no link to /admin anywhere; robots.txt and `noindex` keep it out of Google.
2. **Lock 1, Google sign-in (Cloudflare Access):** only the Gmail addresses in the Access policy reach /admin at all.
   Our own server code checks Cloudflare's signed token again (RS256 signature, audience, issuer, expiry, email
   allow-list), so a mistake in the Access settings still fails closed.
3. **Lock 2, owner password:** username + password. Stored as PBKDF2-SHA256 (100,000 rounds, unique salt) in D1, never
   in code. 5 wrong tries per device locks it for 15 minutes; 30 across all devices pauses login for everyone for 15 minutes.
   The counting is atomic, so parallel guessing is fully counted.
4. **Session:** random 256-bit token in a `__Host-` cookie (Secure, HttpOnly, SameSite=Strict); only its hash is stored.
   It's tied to the Gmail that signed in, expires after 2 hours idle and 12 hours total, and a password change signs out other devices.
5. **Every save is checked on the server** against `lib/schema.js`: lengths, formats, https-only links, and media only from
   your own storage. The browser can't bypass it.
6. **Uploads:** the real file type is read from the file's first bytes. Only JPG/PNG/WebP/GIF/AVIF photos and MP4/MOV/WebM
   videos are accepted; SVG, HTML, HEIC and disguised files are refused. Random file names; photos up to 15 MB, videos up to 95 MB
   (streamed, not held in memory).
7. **Publishing:** content is written as a JavaScript data file where `<` is escaped, so text can never become code; the
   page renders everything through its escaping function. Tested with script-injection attempts.
8. **Activity log** of every sign-in, failed attempt, save, publish, upload and delete.

## Results of the 20 checks
| # | Check | Result |
|---|---|---|
| 1 | Secret keys in public files | PASS. None; `tools/verify.py` scans every published file |
| 2 | Secrets in environment variables | PASS. The repository holds no secrets; the password lives only as a hash in D1 |
| 3 | Admin protected on the server | FIXED. The old browser-only "Owner Studio" (password hash readable in the page) is gone |
| 4 | Proven login service | PASS. Google sign-in via Cloudflare Access + server-side password |
| 5 | Users see only their own data | N/A. One owner role |
| 6 | Validate input | PASS. Server-side schema validation; magic-byte upload checks |
| 7 | XSS | PASS. Admin UI never inserts HTML; public page escapes all content; tested |
| 8 | Rate limits | PASS. Login lockout (per device + global) + Cloudflare WAF rule + Bot Fight Mode |
| 9 | API endpoints | PASS. Every endpoint needs lock 1; all but setup/login need lock 2 |
| 10 | CORS | PASS. No CORS headers; writes need the CMS header and same Origin |
| 11 | Security headers | PASS. Strict CSP (site: scripts only from your domain and the exact live content file; admin: self only, no framing), HSTS, nosniff, Referrer-Policy, Permissions-Policy, COOP |
| 12 | Debug off | PASS. DEV_MODE only works on localhost and the deploy script refuses to ship it |
| 13 | Dependencies | PASS. `npm audit`: 0 vulnerabilities in production packages |
| 14 | Unused packages | PASS |
| 15 | Exposed files | PASS. Only `dist/` is published |
| 16 | Database | PASS. D1 is private to the functions; all queries use bound parameters; drafts and versions never public |
| 17 | Password hashing | PASS. PBKDF2-SHA256 100k + salt (the strongest Cloudflare Workers allows; Argon2 isn't available there) |
| 18 | Secrets in history | PASS. No secrets in any file |
| 19 | User journeys | PASS. 64 automated checks (below) |
| 20 | Final verification | PASS. Website on 9 devices, Owner Studio on 5 devices |

## Tests that were run (local Cloudflare runtime via Wrangler 4.176)
- `tests/e2e-cms.cjs`, the browser journey: first-time setup, weak password refused, edit, draft, photo upload (4000×3000 JPG
  shrunk to 14 KB WebP on the device), video upload, publish, history, the live site shows changes, the contact links and
  phone update everywhere, script injection shown as text, sign-out, wrong-password lockout. 23 checks.
- `tests/security-api.mjs`, attacks: missing/expired/forged/wrong-audience/garbage tokens, unknown Gmail, session reuse
  under another Gmail, password-setup takeover, CSRF from another site, disguised HTML/SVG/HEIC/odd MP4 uploads, oversized
  requests, javascript: links, outside media, video in a photo field, empty required sections, broken JSON, path tricks,
  deleting in-use files, parallel password guessing. 41 checks.
- An **independent reviewer** read all the code without seeing these notes: no critical or high issues; 13 medium/low items
  were reported and **all were fixed and re-tested**.

## Not tested here (needs your real accounts)
The real Google sign-in through Cloudflare Access on your domain, and Safari/WebKit on a physical iPhone (tested with iPhone
screen sizes in Chromium). Check both once after deploying (docs/DEPLOY-CLOUDFLARE.md step 7).

## Owner password note
The first password was shared in a chat. It meets the rules (14 characters, 3 kinds of characters), but change it after
the first sign-in (More ▸ Change password) to one only the owner knows.
