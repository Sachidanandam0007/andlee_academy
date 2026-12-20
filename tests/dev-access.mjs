// Local testing only: a stand-in for Cloudflare Access. Serves public keys and signs test login tokens.
//   node tests/dev-access.mjs serve            -> key server on http://127.0.0.1:8899/certs
//   node tests/dev-access.mjs token <email> [aud] [expSecondsFromNow]
import { generateKeyPairSync, createSign, createPublicKey } from 'node:crypto';
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import http from 'node:http';
const KEYFILE = new URL('./.dev-access-key.pem', import.meta.url);
if (!existsSync(KEYFILE)) writeFileSync(KEYFILE, generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }));
const priv = readFileSync(KEYFILE, 'utf8');
const jwk = createPublicKey(priv).export({ format: 'jwk' });
const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
export function token(email, aud = 'test-aud', exp = 3600, iss = 'https://devteam.cloudflareaccess.com', kid = 'devkey') {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', kid, typ: 'JWT' }), body = b64({ email, aud: [aud], iss, iat: now, nbf: now - 5, exp: now + exp, sub: 'x' });
  const sig = createSign('RSA-SHA256').update(head + '.' + body).sign(priv).toString('base64url');
  return `${head}.${body}.${sig}`;
}
const [cmd, ...a] = process.argv.slice(2);
if (cmd === 'serve') http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ keys: [{ ...jwk, kid: 'devkey', alg: 'RS256', use: 'sig' }] })); }).listen(8899, '127.0.0.1', () => console.log('dev access keys on 8899'));
if (cmd === 'token') console.log(token(a[0], a[1] || 'test-aud', a[2] ? +a[2] : 3600));
