#!/usr/bin/env node
/*
 * One-command deploy to Cloudflare Pages (no Git needed):   npm run deploy
 *   1. checks wrangler.toml has real values (no placeholders left)
 *   2. builds and verifies the site (stops on any problem)
 *   3. applies database changes (D1 migrations)
 *   4. if the live content file does not exist yet in R2, creates it from the built-in content
 *      (so visitors never load a missing file before the owner's first Publish)
 *   5. uploads the site + Owner Studio to Cloudflare Pages
 * Needs: `npx wrangler login` once on this computer.
 */
import { readFile } from 'node:fs/promises';
import { execSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (cmd, opts = {}) => { console.log('\n› ' + cmd); return execSync(cmd, { cwd: ROOT, stdio: opts.capture ? 'pipe' : 'inherit', encoding: 'utf8' }); };
const toml = await readFile(path.join(ROOT, 'wrangler.toml'), 'utf8');
const val = (k) => (toml.match(new RegExp(`^\\s*${k}\\s*=\\s*"([^"]*)"`, 'm')) || [])[1] || '';

const problems = [];
if (/paste-the-database-id-here/.test(toml)) problems.push('database_id: run `npx wrangler d1 create anndlee-cms` and paste the id into wrangler.toml');
if (!/^https:\/\/media\.[a-z0-9.-]+$/.test(val('MEDIA_URL')) || /yourdomain/.test(val('MEDIA_URL'))) problems.push('MEDIA_URL: set it to your R2 custom domain, e.g. https://media.yourdomain.in');
if (!/^https:\/\/[a-z0-9.-]+$/.test(val('SITE_URL')) || /netlify|yourdomain|example/.test(val('SITE_URL'))) problems.push('SITE_URL: set it to your domain, e.g. https://yourdomain.in');
if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(val('ACCESS_TEAM_DOMAIN')) || /yourteam/.test(val('ACCESS_TEAM_DOMAIN'))) problems.push('ACCESS_TEAM_DOMAIN: your Zero Trust team domain, e.g. anndlee.cloudflareaccess.com');
if (!/^[a-f0-9]{32,}$/.test(val('ACCESS_AUD'))) problems.push('ACCESS_AUD: the Application Audience (AUD) tag of the Access application');
if (!/@/.test(val('OWNER_EMAILS'))) problems.push('OWNER_EMAILS: at least one Gmail address');
if (/^\s*DEV_MODE\s*=/m.test(toml)) problems.push('DEV_MODE must not be set in wrangler.toml (it is for local testing only)');
if (problems.length) { console.error('\nNot deploying. Fix these in wrangler.toml first:\n  - ' + problems.join('\n  - ')); process.exit(1); }

run('node tools/build.mjs');
run('python3 tools/verify.py dist');
run('npx wrangler d1 migrations apply anndlee-cms --remote');

let hasLive = true;
try { run('npx wrangler r2 object get anndlee-media/content/live.js --remote --pipe', { capture: true }); } catch { hasLive = false; }
if (!hasLive) {
  const f = readdirSync(path.join(ROOT, 'dist/assets/js')).find((n) => /^content\.[a-f0-9]+\.js$/.test(n));
  run(`npx wrangler r2 object put anndlee-media/content/live.js --remote --file "dist/assets/js/${f}" --content-type "text/javascript; charset=utf-8" --cache-control "public, max-age=60, stale-while-revalidate=300"`);
}
run('npx wrangler pages deploy dist --project-name anndlee-website --branch main --commit-dirty=true');
console.log(`\nDone. Website: ${val('SITE_URL')}   Owner Studio: ${val('SITE_URL')}/admin`);
