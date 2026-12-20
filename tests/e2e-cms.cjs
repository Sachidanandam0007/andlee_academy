// End-to-end test of the Owner Studio on a local Cloudflare stack (tests/run-dev.sh must be running).
//   NODE_PATH=$(npm root -g) node tests/e2e-cms.cjs <fixtures-dir> <screenshots-dir>
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const path = require('path');
const BASE = 'http://127.0.0.1:8788';
const FX = process.argv[2], OUT = process.argv[3];
const token = (email) => execSync(`node ${path.join(__dirname, 'dev-access.mjs')} token ${email}`).toString().trim();
const results = [];
const check = (name, cond, extra = '') => { results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  (' + extra + ')' : ''}`); };
const OWNER = 'owner1@example.test';
const PASSWORD = process.env.TEST_PW; // owner password for the test run, passed in by the shell

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, extraHTTPHeaders: { 'Cf-Access-Jwt-Assertion': token(OWNER) } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  // expected in this local test only: the deliberate weak-password 400, the fake media domain, and the default reel files not added yet
  page.on('requestfailed', (r) => { if (!r.url().startsWith('https://media.anndlee-test.in/') && !/\/assets\/videos\/reel-0/.test(r.url())) errors.push('failed: ' + r.url()); });
  page.on('response', (r) => { if (r.status() >= 400 && !/\/assets\/videos\/reel-0|\/admin\/api\/(setup|login)$|\/cdn-cgi\/access\/logout/.test(r.url())) errors.push(`HTTP ${r.status()} ${r.url()}`); });
  page.on('dialog', (d) => d.accept());

  // ---------- first-time setup
  await page.goto(BASE + '/admin/');
  await page.getByText('SET UP OWNER LOGIN').waitFor();
  check('setup screen shown on first visit', true);
  await page.locator('input[type=password]').nth(0).fill('weakpass');
  await page.locator('input[type=password]').nth(1).fill('weakpass');
  await page.getByRole('button', { name: 'Create owner password' }).click();
  await page.waitForTimeout(400);
  check('weak password refused', /at least 10|upper-case/i.test(await page.locator('.err').textContent()));
  await page.locator('input[type=password]').nth(0).fill(PASSWORD);
  await page.locator('input[type=password]').nth(1).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create owner password' }).click();
  await page.getByText('OWNER STUDIO').first().waitFor();
  await page.waitForSelector('#pub-btn');
  check('owner password created, editor opens', true);
  await page.screenshot({ path: `${OUT}/cms-desktop.png` });

  // ---------- edit FAQ
  await page.locator('.side button', { hasText: 'FAQ' }).click();
  await page.locator('.item-head').first().click();
  const ans = page.locator('.item-body textarea').first();
  await ans.fill('E2E TEST: answer edited in the Owner Studio <script>alert(9)</script>');
  check('unsaved-changes indicator', /Unsaved/.test(await page.locator('#status').textContent()));
  await page.locator('#save-btn').click();
  await page.waitForTimeout(800);
  check('draft saved', /Draft saved/.test(await page.locator('#status').textContent()));

  // ---------- contact details change everywhere on the site
  await page.locator('.side button', { hasText: 'Academy details' }).click();
  await page.locator('label.f', { hasText: 'Instagram link' }).locator('input').fill('https://www.instagram.com/e2e_test_account/');
  await page.locator('label.f', { hasText: 'Phone shown on the site' }).locator('input').fill('+91 90000 11111');

  // ---------- gallery photo upload (resized on the device)
  await page.locator('.side button', { hasText: 'Gallery' }).click();
  await page.getByRole('button', { name: '+ Add' }).click();
  const item = page.locator('.item').last();
  await item.locator('input[type=text]').first().fill('E2E new gallery photo');
  await item.locator('input[type=file]').setInputFiles(path.join(FX, 'phone-photo.jpg'));
  await item.locator('.pv img').waitFor({ timeout: 15000 });
  const src = await item.locator('.pv img').getAttribute('src');
  check('photo uploaded to media storage', src.startsWith('https://media.anndlee-test.in/uploads/'), src);
  const dbq = (sql) => JSON.parse(execSync(`npx wrangler d1 execute anndlee-cms --local --json --command "${sql}" 2>/dev/null`, { cwd: path.join(__dirname, '..') }).toString())[0].results;
  const photoRow = dbq("select size, type from media where name = 'phone-photo.jpg'")[0] || {};
  check('photo shrunk + converted on device before upload', photoRow.type === 'image/webp' && photoRow.size < 245457 / 4, `${photoRow.size} bytes WebP stored, from a 245 KB 4000x3000 JPG`);

  // ---------- reel video upload
  await page.locator('.side button', { hasText: 'Reels' }).click();
  await page.locator('.item-head').first().click();
  await page.locator('.item').first().locator('input[type=file]').setInputFiles(path.join(FX, 'reel.mp4'));
  await page.waitForFunction(() => /\/uploads\/.*\.mp4$/.test(document.querySelector('.item .pv video')?.getAttribute('src') || ''), null, { timeout: 20000 });
  const vsrc = await page.locator('.item').first().locator('.pv video').getAttribute('src');
  const vrow = dbq("select type, key from media where name = 'reel.mp4'")[0] || {};
  check('reel video uploaded and shown', vrow.type === 'video/mp4' && vsrc.endsWith(vrow.key), vsrc);

  // ---------- publish
  await page.locator('#pub-btn').click();
  await page.waitForTimeout(1500);
  check('published', /Live version/.test(await page.locator('#status').textContent()));
  const live = execSync('npx wrangler r2 object get anndlee-media/content/live.js --local --pipe 2>/dev/null', { cwd: path.join(__dirname, '..') }).toString();
  check('live content file written to R2', live.startsWith('window.ANNDLEE_CONTENT=') && live.includes('E2E TEST'));
  check('live content cannot break out of <script>', !live.includes('<script>') && live.includes('\\u003cscript>'));

  // ---------- history + restore
  await page.locator('select[aria-label=More]').selectOption('history');
  await page.locator('dialog table.log tr').first().waitFor();
  check('version history lists the publish', (await page.locator('dialog table.log tr').count()) >= 1);
  await page.keyboard.press('Escape');

  // ---------- the public site shows the published content (R2 served via route interception)
  const site = await browser.newPage({ viewport: { width: 1366, height: 860 } });
  const siteErrors = [];
  site.on('pageerror', (e) => siteErrors.push(e.message));
  site.on('console', (m) => { if (m.type() === 'error' && !/reel-0|404/.test(m.text())) siteErrors.push(m.text().slice(0, 160)); });
  await site.route('https://media.anndlee-test.in/**', async (route) => {
    const key = new URL(route.request().url()).pathname.slice(1);
    try {
      const body = execSync(`npx wrangler r2 object get "anndlee-media/${key}" --local --pipe 2>/dev/null`, { cwd: path.join(__dirname, '..') });
      const type = key.endsWith('.js') ? 'text/javascript' : key.endsWith('.mp4') ? 'video/mp4' : key.endsWith('.webp') ? 'image/webp' : 'application/octet-stream';
      await route.fulfill({ status: 200, body, headers: { 'content-type': type, 'access-control-allow-origin': '*' } });
    } catch { await route.fulfill({ status: 404, body: '' }); }
  });
  let alerted = false; site.on('dialog', (d) => { alerted = true; d.dismiss(); });
  await site.goto(BASE + '/', { waitUntil: 'load' });
  await site.waitForTimeout(2500);
  const faqText = await site.locator('#faq').innerText();
  check('website shows the published FAQ answer', faqText.includes('E2E TEST: answer edited'));
  check('typed <script> shown as text, never run', !alerted && faqText.includes('<script>alert(9)</script>'));
  check('website gallery shows the uploaded photo', (await site.locator('#gallery img[src^="https://media.anndlee-test.in/uploads/"]').count()) >= 1);
  check('Instagram link updated everywhere', (await site.locator('a[href*="instagram.com"]').evaluateAll((as) => as.every((a) => a.href === 'https://www.instagram.com/e2e_test_account/'))));
  check('phone number updated in call buttons', (await site.locator('a[href^="tel:"]').evaluateAll((as) => as.every((a) => a.href === 'tel:+919000011111'))));
  const strengthLinks = await site.locator('#why-train a[href^="#"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  check('strength-card links go to their sections (not all to the top)', strengthLinks.length > 0 && strengthLinks.some((h) => h !== '#hero'), strengthLinks.join(' '));
  check('no errors on the public site', siteErrors.length === 0, siteErrors.join(' | '));
  await site.close();

  // ---------- sign out, then wrong passwords are rate limited
  await page.locator('select[aria-label=More]').selectOption('logout').catch(() => {});
  await page.waitForTimeout(800);
  const ctx2 = await browser.newContext({ extraHTTPHeaders: { 'Cf-Access-Jwt-Assertion': token(OWNER) } });
  const p2 = await ctx2.newPage();
  await p2.goto(BASE + '/admin/');
  await p2.getByText('Sign in to edit the website.').waitFor();
  check('login screen after sign out', true);
  for (let i = 0; i < 5; i++) {
    await p2.locator('input[type=password]').fill('Wrong-Password1');
    await p2.getByRole('button', { name: 'Sign in' }).click();
    await p2.waitForTimeout(500);
  }
  check('5 wrong passwords -> blocked for 15 minutes', /Too many wrong attempts/.test(await p2.locator('.err').textContent()));
  await ctx2.close();

  check('no errors in the Owner Studio', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(results.join('\n'));
  process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
})().catch((e) => { console.log(results.join('\n')); console.error('TEST CRASHED:', e.message); process.exit(1); });
