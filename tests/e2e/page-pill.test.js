'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { devices } = require('playwright');
const { serve, browser, mockGitHub, SITE } = require('../helpers.js');

let srv;
test.before(async () => { srv = await serve(SITE); });
test.after(async () => { await srv.close(); });
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8');
const HEADER = '/* written by the soundOFF editor */\n';

async function open(opts) {
  const b = await browser();
  const ctx = await b.newContext(opts);
  await ctx.addInitScript(() => { try { localStorage.setItem('sof-edit-token', 'tok'); } catch (e) { /* ignore */ } });
  const page = await ctx.newPage();
  await mockGitHub(page, {
    'test/services.html': read('test/services.html'), 'test/flyers.html': read('test/flyers.html'),
    'test/design/services.css': HEADER, 'test/design/flyers.css': HEADER, 'test/design/site.css': HEADER, 'test/design/site.json': '{"v":1}\n',
  }, { testOnly: true });
  await page.goto(srv.url + '/edit/#test/services');
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  return { ctx, page };
}

test('the pill names the page; picking Flyers from the card switches to it', async () => {
  const { ctx, page } = await open({ viewport: { width: 1600, height: 1100 } });
  assert.match((await page.textContent('#pgBtn')).trim(), /^Services\s*▾$/);
  await page.click('#pgBtn');
  assert.ok(await page.isVisible('#pgCard'));
  assert.strictEqual(await page.getAttribute('#pgCard a[aria-current=page]', 'href'), '#test/services');
  assert.strictEqual(await page.locator('#pgCard a[aria-current=page]').count(), 1);
  await page.click('#pgCard a[href="#test/flyers"]');
  await page.waitForFunction(() => location.hash === '#test/flyers' && SOFshell.page === 'test/flyers' && SOFshell.ready, null, { timeout: 8000 });
  assert.match((await page.textContent('#pgBtn')).trim(), /^Flyers\s*▾$/);
  assert.ok(await page.isHidden('#pgCard'), 'the card closes after picking');
  await ctx.close();
});

test('phone: the page card is a bottom sheet listing French pages, and the page button fits the screen', async () => {
  const { ctx, page } = await open(Object.assign({}, devices['iPhone 13']));
  await page.click('#pgBtn');
  const card = await page.locator('#pgCard').boundingBox();
  assert.ok(card.y + card.height >= page.viewportSize().height - 80, 'sits at the bottom');
  assert.ok(card.width >= 390 - 20, 'full width');
  assert.ok(await page.locator('#pgCard a', { hasText: 'Services · FR' }).count() === 1);
  await page.click('#pgCard a[href="#test/fr/services"]');
  await page.waitForFunction(() => SOFshell.page === 'test/fr/services' && SOFshell.ready, null, { timeout: 8000 });
  assert.match((await page.textContent('#pgBtn')).trim(), /^Services · FR\s*▾$/);
  const r = await page.evaluate(() => ({ pill: document.querySelector('#pgBtn').getBoundingClientRect().right, sw: document.documentElement.scrollWidth, h: document.querySelector('#pgBtn').getBoundingClientRect().height }));
  assert.ok(r.pill <= 390, 'pill right edge ' + r.pill);
  assert.ok(r.sw <= 390, 'no horizontal overflow ' + r.sw);
  assert.ok(r.h >= 40);
  await ctx.close();
});
