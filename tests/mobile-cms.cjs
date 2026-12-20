// Owner Studio on phones and tablets (tests/run-dev.sh running). TEST_PW=... NODE_PATH=$(npm root -g) node tests/mobile-cms.cjs <screenshots-dir>
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const path = require('path');
const BASE = 'http://127.0.0.1:8788', OUT = process.argv[2];
const token = () => execSync(`node ${path.join(__dirname, 'dev-access.mjs')} token owner1@example.test`).toString().trim();
(async () => {
  const b = await chromium.launch();
  const first = await b.newContext({ extraHTTPHeaders: { 'Cf-Access-Jwt-Assertion': token() } });
  await (await first.newPage()).request.post(BASE + '/admin/api/setup', { headers: { 'X-CMS': '1', Origin: BASE, 'Content-Type': 'application/json' }, data: { password: process.env.TEST_PW } });
  await first.close();
  for (const [name, opt] of [['iPhone SE', devices['iPhone SE']], ['Pixel 7', devices['Pixel 7']], ['iPad Mini', devices['iPad Mini']], ['iPad Pro landscape', devices['iPad Pro 11 landscape']], ['Laptop', { viewport: { width: 1280, height: 720 } }]]) {
    const ctx = await b.newContext({ ...opt, extraHTTPHeaders: { 'Cf-Access-Jwt-Assertion': token() } });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(BASE + '/admin/');
    await p.locator('input[type=password]').fill(process.env.TEST_PW);
    await p.getByRole('button', { name: 'Sign in' }).click();
    await p.waitForSelector('#pub-btn');
    const mobileNav = await p.locator('.mobile-nav select').isVisible();
    if (mobileNav) await p.locator('.mobile-nav select').selectOption('gallery'); else await p.locator('.side button', { hasText: 'Gallery' }).click();
    await p.locator('.item-head').first().click();
    await p.waitForTimeout(400);
    const r = await p.evaluate(() => {
      const tiny = [...document.querySelectorAll('button,select,input,a')].filter((e) => { const x = e.getBoundingClientRect(); return x.width > 0 && x.height > 0 && x.height < 34 && e.type !== 'checkbox'; }).length;
      const pub = document.getElementById('pub-btn').getBoundingClientRect();
      return { sideways: document.documentElement.scrollWidth - innerWidth, tinyTargets: tiny, publishVisible: pub.bottom <= innerHeight && pub.top >= 0, fontPx: parseFloat(getComputedStyle(document.querySelector('input,textarea')).fontSize) };
    });
    await p.screenshot({ path: `${OUT}/cms-${name.replace(/\W+/g, '_')}.png` });
    console.log(`${name.padEnd(19)} sideways=${r.sideways}px  publish-button-visible=${r.publishVisible}  input-font=${r.fontPx}px (16+ stops iPhone zoom)  small-tap-targets=${r.tinyTargets}  ${mobileNav ? 'phone menu' : 'side menu'}  errors=${errs.length}`);
    await ctx.close();
  }
  await b.close();
})();
