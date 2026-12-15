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

async function open() {
  const b = await browser();
  const ctx = await b.newContext(Object.assign({}, devices['iPhone 13']));
  await ctx.addInitScript(() => { try { localStorage.setItem('sof-edit-token', 'tok'); } catch (e) { /* ignore */ } });
  const page = await ctx.newPage();
  await mockGitHub(page, {
    'test/services.html': read('test/services.html'), 'test/info.html': read('test/info.html'),
    'test/design/services.css': HEADER, 'test/design/site.css': HEADER, 'test/design/site.json': '{"v":1}\n',
  });
  await page.goto(srv.url + '/edit/#test/services');
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  const fr = page.frames().find((f) => f.url().endsWith('/test/services'));
  await fr.waitForFunction(() => window.SOFframe && document.querySelector('[data-b=process]'));
  return { ctx, page, fr };
}
/* a frame-side element's rect in top-level screen px */
const screenRect = (page, sel) => page.evaluate((q) => {
  const f = document.querySelector('#fr').getBoundingClientRect(), z = SOFshell.zoom, w = document.querySelector('#fr').contentWindow;
  const r = w.document.querySelector(q).getBoundingClientRect();
  return { l: f.left + r.left * z, t: f.top + r.top * z, r: f.left + r.right * z, b: f.top + r.bottom * z };
}, sel);
/* the screen centre of a frame element (scrolled into view in its bar), after checking that the frame's own hit test at that spot finds it (nothing clips or covers it) */
const tapPoint = (page, q) => page.evaluate((sel) => {
  const f = document.querySelector('#fr').getBoundingClientRect(), z = SOFshell.zoom, w = document.querySelector('#fr').contentWindow;
  const e = w.document.querySelector(sel);
  e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); // the bar scrolls sideways when it is wider than the board
  const r = e.getBoundingClientRect(), cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
  const hit = w.document.elementFromPoint(cx, cy);
  return { x: f.left + cx * z, y: f.top + cy * z, hit: !!hit && (hit === e || e.contains(hit)) };
}, q);
/* on-screen height of a frame element, in screen px */
const screenH = (fr, q) => fr.$eval(q, (e) => e.getBoundingClientRect().height * parent.SOFshell.zoom);
const shellRect = (page, q) => page.$eval(q, (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; });
async function select(s, id) { // the Block panel slides up in the sheet a moment after a block is selected
  await s.fr.evaluate((i) => SOFframe.select([i]), id);
  await s.page.waitForFunction(() => document.querySelector('#insp').classList.contains('open') && !document.querySelector('#ib').inert);
  await s.page.waitForTimeout(450);
}
/* a real tap at the centre of a shell element, after scrolling it into the sheet's view and checking nothing covers it */
async function tapShell(s, q) {
  await s.page.$eval(q, (e) => e.scrollIntoView({ block: 'center' }));
  const r = await s.page.locator(q).boundingBox();
  const hit = await s.page.evaluate(([x, y, q]) => { const e = document.elementFromPoint(x, y); return !!(e && e.closest(q)); }, [r.x + r.width / 2, r.y + r.height / 2, q]);
  assert.ok(hit, q + ' is covered at its centre');
  await s.page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  return r;
}

test('phone: selecting a block opens the Block sheet, with no floating bar, and the block stays clear above it', async () => {
  const s = await open();
  await select(s, 'process');
  assert.strictEqual(await s.fr.$('#sof-tb'), null, 'no floating bar');
  const sheet = await shellRect(s.page, '#insp'), zm = await shellRect(s.page, '.zm'), blk = await screenRect(s.page, '[data-b=process]');
  assert.ok(sheet.l >= 0 && sheet.r <= 390 && sheet.b <= 844 + 1, 'sheet inside the viewport ' + JSON.stringify(sheet));
  assert.ok(blk.b <= sheet.t + 1, 'block hidden under the sheet ' + JSON.stringify([blk, sheet]));
  assert.ok(zm.t >= 0);
  await s.ctx.close();
});

test('phone: the + sits above the sheet, not under it, and a tap on it is not taken by the sheet', async () => {
  const s = await open();
  await select(s, 'process');
  await s.fr.waitForSelector('#sof-ad');
  const ad = await screenRect(s.page, '#sof-ad'), sheet = await shellRect(s.page, '#insp');
  assert.ok(ad.b <= sheet.t + 0.5, '+ under the sheet ' + JSON.stringify([ad, sheet]));
  await s.ctx.close();
});

test('phone: every Block panel item is on screen in the sheet, and Delete works with a real tap', async () => {
  const s = await open();
  await select(s, 'process');
  const items = await s.page.$$eval('#ib [data-a]', (bs) => bs.filter((b) => !b.closest('[hidden]')).map((b) => b.textContent.trim() || b.getAttribute('aria-label')));
  assert.ok(items.includes('Delete') && items.includes('Duplicate'), items.join());
  const n = await s.page.$$eval('#ib [data-a]', (bs) => bs.length);
  for (let i = 0; i < n; i++) {
    const r = await s.page.evaluate((k) => {
      const b = document.querySelectorAll('#ib [data-a]')[k]; if (b.closest('[hidden]')) return null;
      b.scrollIntoView({ block: 'nearest' }); const q = b.getBoundingClientRect(), sh = document.querySelector('#insp').getBoundingClientRect();
      return { l: q.left, r: q.right, t: q.top, b: q.bottom, h: q.height, st: sh.top, sb: sh.bottom };
    }, i);
    if (!r) continue;
    assert.ok(r.l >= 0 && r.r <= 390 && r.t >= r.st && r.b <= r.sb + 0.5 && r.h >= 39.5, 'item ' + i + ' off the sheet or short ' + JSON.stringify(r));
  }
  assert.ok(await s.page.$eval('#ib', (e) => getComputedStyle(e).overflowY === 'auto'), 'the panel scrolls inside the sheet');
  await tapShell(s, '#ib [data-a=del]');
  await s.fr.waitForFunction(() => !document.querySelector('body>main#info [data-b=process]'));
  await s.ctx.close();
});

test('phone: Bold takes a real tap in the sheet, and the site\'s own .ph class does not touch the frame\'s controls', async () => {
  const s = await open();
  await select(s, 'process');
  await tapShell(s, '#ib [data-a=b]');
  await s.page.waitForFunction(() => document.querySelector('#ib [data-a=b]').getAttribute('aria-pressed') === 'true');
  assert.ok(/700|bold/.test(await s.fr.$eval('[data-b=process]', (e) => getComputedStyle(e).fontWeight)), 'block not bold');
  await s.fr.evaluate(() => SOFframe.select(['process']));
  await s.fr.waitForSelector('#sof-ad');
  assert.strictEqual(await s.fr.$eval('#sof-ad', (e) => e.classList.contains('ph')), false);
  await s.ctx.close();
});

test('phone: the + menu is full height and an item takes a real tap', async () => {
  const s = await open();
  await select(s, 'process');
  await s.fr.waitForSelector('#sof-ad');
  const ad = await tapPoint(s.page, '#sof-ad');
  assert.ok(ad.hit, '+ is not what a tap at its centre hits');
  await s.page.mouse.click(ad.x, ad.y);
  await s.fr.waitForSelector('#sof-am button');
  await s.page.waitForTimeout(100);
  assert.ok(await screenH(s.fr, '#sof-am') >= 40 * 4, 'menu height ' + await screenH(s.fr, '#sof-am'));
  const h = await tapPoint(s.page, '#sof-am [data-k=heading]');
  assert.ok(h.hit, 'Heading is not what a tap at its centre hits');
  await s.page.mouse.click(h.x, h.y);
  await s.fr.waitForFunction(() => { const n = document.querySelector('[data-b=process]').nextElementSibling; return n && n.tagName === 'H1'; });
  await s.ctx.close();
});

test('phone: the Typing sheet controls are 40px and take real taps (no floating bar)', async () => {
  const s = await open();
  await select(s, 'process');
  await tapShell(s, '#ib [data-a=edit]');
  await s.page.waitForSelector('#ib [data-a=done]');
  await s.page.waitForTimeout(450);
  assert.strictEqual(await s.fr.$('#sof-tb'), null, 'no floating text bar');
  assert.strictEqual(await s.page.textContent('#kick'), 'Typing');
  const hs = await s.page.$$eval('#ib button, #ib input, #ib textarea, #grab', (bs) => bs.filter((e) => e.offsetParent).map((e) => ({ a: e.getAttribute('data-a') || e.id || e.tagName, field: /^(INPUT|TEXTAREA)$/.test(e.tagName), h: e.getBoundingClientRect().height, w: e.getBoundingClientRect().width })));
  assert.ok(hs.length >= 10, 'controls ' + JSON.stringify(hs));
  // every control is 40px tall; buttons 40px wide too (a field is as wide as its row)
  hs.forEach((b) => assert.ok(b.h >= 40 - 0.01 && (b.field || b.w >= 40 - 0.5), b.a + ' too small ' + b.w + 'x' + b.h));
  await tapShell(s, '#ib [data-a=done]');
  await s.fr.waitForFunction(() => !SOFframe.editing());
  await s.ctx.close();
});

test('phone: the Typing sheet docks above the on-screen keyboard (a smaller visual viewport)', async () => {
  /* Playwright cannot open the iOS keyboard; stand in a visual viewport whose height we set, as the keyboard would */
  const b = await browser();
  const ctx = await b.newContext(Object.assign({}, devices['iPhone 13']));
  await ctx.addInitScript(() => {
    try { localStorage.setItem('sof-edit-token', 'tok'); } catch (e) { /* ignore */ }
    if (window !== window.top) return;
    const vv = new EventTarget(); vv.offsetTop = 0; vv.offsetLeft = 0; vv.width = innerWidth; vv.height = innerHeight; vv.scale = 1;
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => vv });
    window.fakeKeyboard = (h) => { vv.height = innerHeight - h; vv.dispatchEvent(new Event('resize')); };
  });
  const page = await ctx.newPage();
  await mockGitHub(page, {
    'test/services.html': read('test/services.html'), 'test/info.html': read('test/info.html'),
    'test/design/services.css': HEADER, 'test/design/site.css': HEADER, 'test/design/site.json': '{"v":1}\n',
  });
  await page.goto(srv.url + '/edit/#test/services');
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  const fr = page.frames().find((f) => f.url().endsWith('/test/services'));
  await fr.waitForFunction(() => window.SOFframe && document.querySelector('[data-b=process]'));
  const s = { ctx, page, fr };
  await select(s, 'process');
  await tapShell(s, '#ib [data-a=edit]');
  await page.waitForSelector('#ib [data-a=done]');
  await page.waitForTimeout(450);
  const before = await shellRect(page, '#insp');
  const kbTop = await page.evaluate(() => innerHeight) - 336; // an iPhone 13 keyboard is about 336 px tall
  assert.ok(before.b > kbTop, 'the test needs the sheet to start under where the keyboard goes ' + JSON.stringify(before));
  await page.evaluate(() => window.fakeKeyboard(336));
  await page.waitForFunction((k) => document.querySelector('#insp').getBoundingClientRect().bottom <= k + 0.5, kbTop, { timeout: 3000 });
  await page.waitForTimeout(450);
  assert.ok(await fr.evaluate(() => !!SOFframe.editing()), 'still typing');
  const done = await shellRect(page, '#ib [data-a=done]');
  assert.ok(done.b <= kbTop && done.t >= 0, 'Done is above the keyboard ' + JSON.stringify(done));
  const sheetTop0 = (await shellRect(page, '#insp')).t;
  const vb = await page.evaluate(() => document.querySelector('#fr').getBoundingClientRect().top + SOFshell.visible().b * SOFshell.zoom);
  assert.ok(vb <= sheetTop0 + 1, 'visible() stops above the sheet and keyboard: ' + vb + ' ' + sheetTop0);
  const vh = await page.evaluate(() => { const v = SOFshell.visible(); return (v.b - v.t) * SOFshell.zoom; });
  assert.ok(vh >= 40, 'room is left to see the text being typed: ' + vh);
  const blk = await page.evaluate(() => { const f = document.querySelector('#fr').getBoundingClientRect(), r = document.querySelector('#fr').contentWindow.document.querySelector('[data-b=process]').getBoundingClientRect(); return { b: f.top + r.bottom * SOFshell.zoom, t: f.top + r.top * SOFshell.zoom }; });
  const sheetTop = (await shellRect(page, '#insp')).t;
  assert.ok(blk.b <= sheetTop + 1 && blk.t >= 0, 'the text being typed is not under the sheet ' + JSON.stringify(blk));
  await page.evaluate(() => window.fakeKeyboard(0));
  await page.waitForFunction((k) => document.querySelector('#insp').getBoundingClientRect().bottom > k + 20, kbTop, { timeout: 3000 });
  await ctx.close();
});
