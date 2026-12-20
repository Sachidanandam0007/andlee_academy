#!/usr/bin/env python3
"""
One-time step (already run): splits the original 12.9 MB single-file index.html
into normal files WITHOUT changing the design.

  python3 tools/extract-original.py path/to/original-index.html

What it does
  * every base64 photo / font / music file embedded in the HTML  -> real files in src/assets/
  * the 5 inline <script> blocks                                 -> src/js/*.js (same order)
  * the 2 inline <style> blocks                                  -> src/css/main.css
  * fonts loaded from a third-party Supabase bucket              -> downloaded into src/assets/fonts/
  * the browser-only "Owner Studio" (Ctrl+Alt+O+P, password hash in the page) is removed;
    content now comes from content/*.json (edited at /admin) through the same mergeState() path the page already had
Everything else (markup, classes, animations, 3D scene) is kept byte-for-byte.
"""
import base64, hashlib, json, os, re, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'src')
src_html = sys.argv[1]
h = open(src_html, encoding='utf-8').read()

def w(rel, data, mode='w'):
    p = os.path.join(SRC, rel); os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, mode, **({} if 'b' in mode else {'encoding': 'utf-8'})) as f: f.write(data)

# ---------------------------------------------------------------- photos
bank = json.loads(re.search(r'var PHOTO_BANK = (\{.*?\});', h, re.S).group(1))
by_hash = {}
for path, uri in bank.items():
    data = base64.b64decode(uri.split(',', 1)[1])
    w(path, data, 'wb')                      # keeps the original file names the code already uses
    by_hash[hashlib.sha256(data).hexdigest()] = '/' + path
print('photos from PHOTO_BANK:', len(bank))

extra = 0
def repl_img(m):
    global extra
    mime, b64 = m.group(1), m.group(2)
    data = base64.b64decode(b64)
    k = hashlib.sha256(data).hexdigest()
    if k not in by_hash:
        ext = {'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/svg+xml': 'svg', 'image/gif': 'gif'}.get(mime, 'bin')
        rel = f'assets/photos/inline-{k[:10]}.{ext}'
        w(rel, data, 'wb'); by_hash[k] = '/' + rel; extra += 1
    return by_hash[k]
h = re.sub(r'var PHOTO_BANK = \{.*?\};', 'var PHOTO_BANK = {};', h, count=1, flags=re.S)
h = re.sub(r'data:(image/[a-z+.-]+);base64,([A-Za-z0-9+/=]{200,})', repl_img, h)
print('extra inline images saved:', extra)

# ---------------------------------------------------------------- music
m = re.search(r'data:audio/mp4;base64,([A-Za-z0-9+/=]+)', h)
if m:
    w('assets/audio/academy-theme.m4a', base64.b64decode(m.group(1)), 'wb')
    h = h.replace(m.group(0), '/assets/audio/academy-theme.m4a')
    h = h.replace('<audio id="bgm" loop preload="auto"', '<audio id="bgm" loop preload="none"')   # 2.4 MB only downloads when it plays

# ---------------------------------------------------------------- fonts (self-host)
for url in sorted(set(re.findall(r'https://ublctyddhtbgaersvxxb\.supabase\.co/storage/v1/object/public/[^)\'" ]+\.woff2', h))):
    name = 'assets/fonts/' + url.rsplit('/', 1)[1][:16] + '.woff2'
    if not os.path.exists(os.path.join(SRC, name)):
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        w(name, urllib.request.urlopen(req, timeout=30).read(), 'wb')
    h = h.replace(url, '/' + name)
print('fonts self-hosted')

# ---------------------------------------------------------------- styles
styles = re.findall(r'<style[^>]*>(.*?)</style>', h, re.S)
w('css/main.css', '\n'.join(styles))
first = True
def repl_style(m):
    global first
    if first: first = False; return '<link rel="stylesheet" href="{{css}}">'
    return ''
h = re.sub(r'<style[^>]*>.*?</style>', repl_style, h, flags=re.S)

# ---------------------------------------------------------------- scripts
names = iter(['boot.js', None, 'site.js', 'three.min.js', 'scene.js'])
def repl_script(m):
    attrs, body = m.group(1), m.group(2)
    if 'ld+json' in attrs: next(names); return '<script type="application/ld+json">{{jsonld}}</script>'
    n = next(names)
    w('js/' + n, body)
    if n == 'site.js':
        return '<script src="{{content_js}}"></script>\n<script src="{{site_js}}"></script>'
    return '<script src="{{%s}}"></script>' % n.replace('.min', '').replace('.js', '_js')
h = re.sub(r'<script([^>]*)>(.*?)</script>', repl_script, h, flags=re.S)

# ---------------------------------------------------------------- remove the browser-only owner studio
def cut_element(html, marker):
    i = html.find(marker)
    if i < 0: return html
    start = html.rfind('<', 0, i)
    tag = re.match(r'<(\w+)', html[start:]).group(1)
    depth, j = 0, start
    for t in re.finditer(r'<(/?)%s\b[^>]*>' % tag, html[start:]):
        depth += -1 if t.group(1) else 1
        if depth == 0:
            j = start + t.end(); break
    return html[:start] + html[j:]
h = cut_element(h, 'id="cms-drawer"')
h = cut_element(h, 'id="cms-open-footer-btn"')

# ---------------------------------------------------------------- head: security tags now come from HTTP headers
h = re.sub(r'<meta http-equiv="(Content-Security-Policy|X-[^"]+|Referrer-Policy|Permissions-Policy)"[^>]*>\s*', '', h)
open(os.path.join(SRC, 'index.html'), 'w', encoding='utf-8').write(h)
print('index.html', len(h) // 1024, 'KB')
