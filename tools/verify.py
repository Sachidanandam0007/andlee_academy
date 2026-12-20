#!/usr/bin/env python3
"""
Checks a built site before it goes live.   python3 tools/verify.py dist
Exit code 1 on any FAIL, so GitHub Actions / Cloudflare stop a broken deploy.
"""
import json, os, re, sys
from html.parser import HTMLParser
from xml.etree import ElementTree

D = sys.argv[1] if len(sys.argv) > 1 else 'dist'
fails, warns = [], []
def fail(m): fails.append(m)
def warn(m): warns.append(m)
def read(p): return open(os.path.join(D, p), encoding='utf-8').read()

for f in ['index.html', '404.html', '_headers', 'robots.txt', 'sitemap.xml', 'llms.txt']:
    if not os.path.exists(os.path.join(D, f)): fail(f'missing {f}')
if fails: print('\n'.join('FAIL ' + f for f in fails)); sys.exit(1)

html = read('index.html')
if '{{' in html: fail('unfilled {{placeholder}} in index.html')

# ---- every local file the page and its JS/CSS refer to exists
class Refs(HTMLParser):
    def __init__(self): super().__init__(); self.refs = []; self.h1 = 0; self.title = ''; self._t = False
    def handle_starttag(self, tag, a):
        a = dict(a)
        if tag == 'h1': self.h1 += 1
        if tag == 'title': self._t = True
        for k in ('src', 'href', 'poster'):
            v = a.get(k)
            if v and not re.match(r'^(https?:|mailto:|tel:|#|data:|javascript:|\{)', v): self.refs.append(v)
    def handle_endtag(self, tag):
        if tag == 'title': self._t = False
    def handle_data(self, d):
        if self._t: self.title += d
p = Refs(); p.feed(html)
texts = [html] + [open(os.path.join(r, f), encoding='utf-8', errors='ignore').read()
                  for r, _, fs in os.walk(os.path.join(D, 'assets')) for f in fs if f.endswith(('.css', '.js'))]
refs = set(p.refs)
for t in texts:
    refs |= set(re.findall(r'''["'(](/?assets/[A-Za-z0-9_./-]+\.(?:webp|png|jpe?g|svg|woff2|css|js|m4a|mp4|webm))''', t))
for r in sorted(refs):
    path = r.split('?')[0].split('#')[0].lstrip('/')
    if path.startswith('assets/videos/'):
        if not os.path.exists(os.path.join(D, path)): warn(f'reel video not uploaded yet: {path}')
        continue
    if path and not os.path.exists(os.path.join(D, path)): fail(f'broken link: {r}')

# ---- SEO basics
title = p.title.strip()
if not title or len(title) > 65: fail(f'title missing or longer than 65 chars ({len(title)})')
m = re.search(r'<meta name="description" content="([^"]*)"', html)
desc = (m.group(1) if m else '').replace('&amp;', '&')
if not desc or len(desc) > 160: fail(f'meta description missing or longer than 160 chars ({len(desc)})')
if p.h1 != 1: fail(f'expected exactly one <h1>, found {p.h1}')
canon = re.search(r'<link rel="canonical" href="([^"]+)"', html)
if not canon or not canon.group(1).startswith('https://'): fail('canonical missing or not https')
site = canon.group(1).rstrip('/') if canon else ''
for prop in ('og:url', 'og:image', 'twitter:image'):
    mm = re.search(r'<meta (?:property|name)="%s" content="([^"]+)"' % prop, html)
    if not mm or not mm.group(1).startswith('https://'): fail(f'{prop} must be an absolute https URL')
for block in re.findall(r'<script type="application/ld\+json">(.*?)</script>', html, re.S):
    try: json.loads(block)
    except Exception as e: fail(f'JSON-LD does not parse: {e}')
try:
    sm = ElementTree.fromstring(read('sitemap.xml'))
    locs = [e.text for e in sm.iter('{http://www.sitemaps.org/schemas/sitemap/0.9}loc')]
    if site and site + '/' not in locs: fail('sitemap does not list the canonical home page')
except ElementTree.ParseError as e: fail(f'sitemap.xml is not valid XML: {e}')
robots = read('robots.txt')
for bot in ['Googlebot', 'Bingbot', 'GPTBot', 'OAI-SearchBot', 'ClaudeBot', 'Claude-SearchBot', 'PerplexityBot']:
    if f'User-agent: {bot}' not in robots: fail(f'robots.txt does not mention {bot}')
if f'Sitemap: {site}/sitemap.xml' not in robots: fail('robots.txt sitemap line does not match the canonical domain')

# ---- security
hdr = read('_headers')
csp = re.search(r'Content-Security-Policy: (.+)', hdr)
if not csp: fail('no Content-Security-Policy in _headers')
else:
    script_src = re.search(r"script-src ([^;]+)", csp.group(1)).group(1)
    if "'unsafe-inline'" in script_src or "'unsafe-eval'" in script_src: fail('script-src allows inline/eval code')
    for need in ["object-src 'none'", "base-uri 'self'", "frame-ancestors 'self'"]:
        if need not in csp.group(1): fail(f'CSP missing {need}')
for h in ['Strict-Transport-Security', 'X-Content-Type-Options: nosniff', 'Referrer-Policy', 'Permissions-Policy']:
    if h not in hdr: fail(f'_headers missing {h}')
if re.search(r'<script(?![^>]*\bsrc=)(?![^>]*application/ld\+json)[^>]*>', html): fail('inline <script> found (blocked by the CSP)')
if re.search(r'\son[a-z]+\s*=\s*"', html): fail('inline event handler (onclick=...) found')
secret_patterns = {
    'password hash / default admin': r'DEFAULT_PW_HASH|cms_pass|DEFAULT_ID\s*=',
    'Google API key': r'AIza[0-9A-Za-z_-]{30,}', 'private key': r'-----BEGIN (RSA |EC )?PRIVATE KEY',
    'Cloudflare API token': r'\b[A-Za-z0-9_-]{40}\b(?=.*cloudflare)',
    'D1/R2 binding secrets': r'client_secret|ADMIN_PASSWORD',
    'GitHub token': r'gh[pousr]_[A-Za-z0-9]{30,}', 'Supabase service key': r'service_role',
}
for r, _, fs in os.walk(D):
    for f in fs:
        fp = os.path.join(r, f)
        if f.startswith('.') or f.endswith(('.env', '.bak', '.sql', '.log', '.zip')): fail(f'file should not be public: {os.path.relpath(fp, D)}')
        if os.path.getsize(fp) > 25 * 1024 * 1024: fail(f'over 25 MB (Cloudflare limit): {os.path.relpath(fp, D)}')
        if f.endswith(('.html', '.js', '.css', '.txt', '.json', '.xml')):
            t = open(fp, encoding='utf-8', errors='ignore').read()
            for name, pat in secret_patterns.items():
                if re.search(pat, t): fail(f'{name} found in {os.path.relpath(fp, D)}')
ext = set(re.findall(r'(?:src|href)="(https?://[^/"]+)', html))
allowed = {site, 'https://www.google.com', 'https://maps.google.com', 'https://wa.me', 'https://www.instagram.com', 'https://www.youtube.com', 'https://forgeyourimpression.com'}
for o in sorted(ext - allowed):
    if not re.match(r'^https://media\.[a-z0-9.-]+$', o): warn(f'page links to an outside site: {o}')

# ---- Owner Studio + server routes
for f in ['admin/index.html', 'admin/admin.js', 'admin/admin.css', 'admin/schema.js', 'admin/default-content.json', '_routes.json']:
    if not os.path.exists(os.path.join(D, f)): fail(f'missing {f}')
try:
    routes = json.load(open(os.path.join(D, '_routes.json')))
    if routes.get('include') != ['/admin/*']: fail('_routes.json must send only /admin/* to server code (public pages stay free static files)')
except Exception as e: fail(f'_routes.json unreadable: {e}')
if '/admin/*' not in hdr or "frame-ancestors 'none'" not in hdr.split('/admin/*', 1)[1].split('\n\n')[0]: fail('/admin/* must have its own strict CSP with frame-ancestors none')
if 'Disallow: /admin/' not in robots: fail('robots.txt must keep /admin/ out of search engines')
if re.search(r'href="/admin', html): fail('the public page must not link to /admin (it is hidden)')

# ---- weight
size = os.path.getsize(os.path.join(D, 'index.html'))
if size > 200 * 1024: fail(f'index.html is {size // 1024} KB; keep it under 200 KB (no embedded base64 media)')
if re.search(r'data:(image|audio|video|font)/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{2000,}', ''.join(texts)): fail('large base64 media embedded in HTML/CSS/JS')

for w in warns: print('WARN', w)
for f in fails: print('FAIL', f)
print(('OK' if not fails else f'{len(fails)} problem(s)') + f' · index.html {size // 1024} KB · {len(refs)} local references checked')
sys.exit(1 if fails else 0)
