# Anndlee Block Belt Academy — Security, Operations & DevOps Runbook

## 1. Architecture & High Availability
- **Primary Hosting / CDN**: Netlify Global Anycast Edge (`netlify.toml` + `_headers`) with automated TLS 1.3 and HTTP->HTTPS 301 force redirect.
- **Self-Hosted / Multi-Origin Failover**: `nginx-loadbalancer-ssl.conf` defines a multi-node `least_conn` upstream pool with passive health checks (`max_fails=3 fail_timeout=15s`), backup origin fallback, keepalive connection pooling, rate limiting (`30 req/s`, burst `60`), and Gzip compression.
- **Liveness / Synthetic Probe Endpoint**: `/health.json` (zero-cache `no-store` JSON response monitored every 60s).

## 2. Security Controls (SecOps)
- **Strict Content Security Policy (CSP)**: Enforced both via `<meta http-equiv="Content-Security-Policy">` and HTTP response headers in `_headers` and `netlify.toml`. Restricts `object-src 'none'`, `base-uri 'self'`, `form-action 'self' https://wa.me`, and limits external iframes strictly to verified Google Maps embeds.
- **Transport Security**: HSTS enabled (`max-age=63072000; includeSubDomains; preload`), `upgrade-insecure-requests`, TLS 1.2/1.3 cipher suite enforcement, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin`.
- **Owner CMS Hardening (`Ctrl + Alt + O + P`)**:
  - Salted 1,000-round SHA-256 verification (WebCrypto API) with default credentials configurable live under **Security** tab (`admin` / rotate immediately on first launch!).
  - 5-attempt failed login brute-force lockout (5-minute cooldown).
  - 15-minute idle session auto-lock.
  - Prototype-pollution safe JSON deserialization (`sanitizePlainObj`), URL protocol validation (`safeUrl`), and full HTML escaping (`esc`) on all CMS-rendered outputs.
  - Local IndexedDB vault (`anndlee_media_vault_v4`) holds up to 5 HD reels (max 100 MB/video) + custom high-res photography strictly inside browser storage.

## 3. SEO & GEO Maintainability
- Canonical URL, Geo meta (`IN-TN`, Coimbatore coordinates), OpenGraph, Twitter Card, Schema.org `@graph` (`SportsActivityLocation` + `MartialArtsSchool` + `LocalBusiness` with all 4 branches + 7 offerings + `FAQPage` synced 1:1 with Section 14), `robots.txt`, `sitemap.xml`, and `llms.txt`.

## 4. Operations & Verification Checklist
1. Rotate default Owner CMS password immediately via `Ctrl + Alt + O + P` -> **Security** tab.
2. Back up customized CMS edits periodically via **Export JSON**.
3. Run `verify_anndlee.py` after any source modification to validate JS syntax (`node --check -`), JSON-LD/XML validity, asset existence, and removed-content regression gates.
