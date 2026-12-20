#!/usr/bin/env node
/*
 * Local preview server that behaves like Cloudflare Pages for this site:
 * applies dist/_headers and dist/_redirects, serves 404.html, gzip/brotli, ETags.
 *   node tools/serve.mjs [port]      (default 8788)
 * For testing only. In production Cloudflare serves the files.
 */
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', process.env.OUT_DIR || 'dist');
const PORT = +(process.argv[2] || process.env.PORT || 8788);
const TYPES = { '.mp4': 'video/mp4', '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.m4a': 'audio/mp4' };
const COMPRESS = /^(text\/|application\/(json|xml|manifest))/;

function parseRules(text) {
  const rules = []; let cur = null;
  for (const line of text.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) { cur = { pattern: line.trim(), headers: [] }; rules.push(cur); }
    else if (cur && line.trim().startsWith('!')) cur.headers.push([line.trim().slice(1).trim(), null]);
    else if (cur) { const i = line.indexOf(':'); cur.headers.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]); }
  }
  return rules.map((r) => ({ ...r, re: new RegExp('^' + r.pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$') }));
}
const headerRules = parseRules(await readFile(path.join(ROOT, '_headers'), 'utf8').catch(() => ''));
const redirects = (await readFile(path.join(ROOT, '_redirects'), 'utf8').catch(() => '')).split('\n').map((l) => l.trim().split(/\s+/)).filter((p) => p.length >= 2 && !p[0].startsWith('#'));
const cache = new Map();

async function load(file) {
  if (cache.has(file)) return cache.get(file);
  const buf = await readFile(file);
  const type = TYPES[path.extname(file)] || 'application/octet-stream';
  const entry = { buf, type, etag: '"' + createHash('sha1').update(buf).digest('base64url').slice(0, 20) + '"' };
  if (COMPRESS.test(type)) { entry.br = zlib.brotliCompressSync(buf); entry.gz = zlib.gzipSync(buf); }
  cache.set(file, entry);
  return entry;
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    let p = decodeURIComponent(url.pathname);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { allow: 'GET, HEAD' }); return res.end(); }
    const red = redirects.find(([from]) => from === p);
    if (red) { res.writeHead(+(red[2] || 301), { location: red[1] }); return res.end(); }
    let file = path.normalize(path.join(ROOT, p.endsWith('/') ? p + 'index.html' : p));
    if (!file.startsWith(ROOT) || /(^|\/)\.|\/_headers$|\/_redirects$/.test(p)) file = '';
    let status = 200;
    if (!file || !(await stat(file).then((s) => s.isFile()).catch(() => false))) {
      const asHtml = file && (await stat(file + '.html').then((s) => s.isFile()).catch(() => false));
      if (asHtml) file += '.html'; else { file = path.join(ROOT, '404.html'); status = 404; }
    }
    const e = await load(file);
    const headers = { 'content-type': e.type, etag: e.etag, vary: 'accept-encoding' };
    for (const r of headerRules) if (r.re.test(p) || (p === '/' && r.pattern === '/')) for (const [k, v] of r.headers) { if (v === null) delete headers[k.toLowerCase()]; else headers[k.toLowerCase()] = v; }
    if (status === 200 && req.headers['if-none-match'] === e.etag) { res.writeHead(304, headers); return res.end(); }
    const ae = req.headers['accept-encoding'] || '';
    let body = e.buf;
    if (e.br && /\bbr\b/.test(ae)) { body = e.br; headers['content-encoding'] = 'br'; }
    else if (e.gz && /gzip/.test(ae)) { body = e.gz; headers['content-encoding'] = 'gzip'; }
    headers['content-length'] = body.length;
    res.writeHead(status, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch (err) {
    res.writeHead(500, { 'content-type': 'text/plain' }); res.end('Server error');
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Preview: http://127.0.0.1:${PORT}`));
