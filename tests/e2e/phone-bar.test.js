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
async function select(s, id) {
  await s.fr.evaluate((i) => SOFframe.select([i]), id);
  await s.fr.waitForSelector('#sof-tb [data-a=more]');
  await s.page.waitForTimeout(250);
}

test('phone: block bar is one row docked above the zoom pill and clear of the block', async () => {
  const s = await open();
  await select(s, 'process');
  const tb = await screenRect(s.page, '#sof-tb'), zm = await shellRect(s.page, '.zm'), blk = await screenRect(s.page, '[data-b=process]');
  assert.ok(tb.b - tb.t <= 60, 'bar height ' + (tb.b - tb.t));
  assert.ok(tb.b <= zm.t, 'bar bottom ' + tb.b + ' under zoom pill top ' + zm.t);
  assert.ok(tb.l >= 7 && tb.r <= 390 - 7, 'bar inside the viewport ' + JSON.stringify(tb));
  assert.ok(blk.b <= tb.t + 1, 'block hidden under the bar ' + JSON.stringify([blk, tb]));
  assert.strictEqual(await s.fr.$eval('#sof-tb', (e) => getComputedStyle(e).flexWrap), 'nowrap');
  assert.ok(await screenH(s.fr, '#sof-tb') >= 40, 'bar collapsed');
  const hs = await s.fr.$$eval('#sof-tb > button', (bs) => bs.map((b) => b.getBoundingClientRect().height * parent.SOFshell.zoom));
  assert.ok(hs.every((h) => h >= 39.5), 'buttons shorter than 40px ' + hs);
  await s.ctx.close();
});

test('phone: no + is drawn while the menu sheet is open, so it cannot steal taps from the sheet', async () => {
  const s = await open();
  await select(s, 'process');
  await s.fr.waitForSelector('#sof-ad');
  await s.fr.evaluate(() => document.querySelector('#sof-tb [data-a=more]').click());
  await s.fr.waitForSelector('#sof-mn button');
  assert.strictEqual(await s.fr.$$eval('#sof-ad', (e) => e.length), 0);
  await s.ctx.close();
});

test('phone: the menu is a sheet above the bar, every item on screen, and Delete works with a real tap', async () => {
  const s = await open();
  await select(s, 'process');
  await s.fr.evaluate(() => document.querySelector('#sof-tb [data-a=more]').click());
  await s.fr.waitForSelector('#sof-mn button');
  const zm = await shellRect(s.page, '.zm'), tb = await screenRect(s.page, '#sof-tb'), mn = await screenRect(s.page, '#sof-mn');
  assert.ok(mn.b <= tb.t + 0.5, 'menu not above the bar');
  assert.ok(Math.abs(mn.l - tb.l) < 1 && Math.abs(mn.r - tb.r) < 1, 'menu is not the bar width');
  const items = await s.fr.$$eval('#sof-mn button', (bs) => bs.map((b) => b.textContent));
  assert.ok(items.includes('Delete') && items.includes('Duplicate'), items.join());
  for (let i = 0; i < items.length; i++) {
    await s.fr.evaluate((n) => document.querySelectorAll('#sof-mn button')[n].scrollIntoView({ block: 'nearest' }), i);
    const r = await s.page.evaluate((n) => {
      const f = document.querySelector('#fr').getBoundingClientRect(), z = SOFshell.zoom, w = document.querySelector('#fr').contentWindow;
      const b = w.document.querySelectorAll('#sof-mn button')[n].getBoundingClientRect();
      return { l: f.left + b.left * z, t: f.top + b.top * z, r: f.left + b.right * z, b: f.top + b.bottom * z };
    }, i);
    assert.ok(r.l >= 0 && r.r <= 390 && r.t >= 0 && r.b <= 844, items[i] + ' off screen ' + JSON.stringify(r));
    assert.ok(r.b <= zm.t && r.b - r.t >= 43.5, items[i] + ' under the zoom pill or too short ' + JSON.stringify(r));
  }
  assert.ok(await s.fr.$eval('#sof-mn', (e) => getComputedStyle(e).overflowY === 'auto'));
  const del = await s.page.evaluate(() => {
    const f = document.querySelector('#fr').getBoundingClientRect(), z = SOFshell.zoom, w = document.querySelector('#fr').contentWindow;
    const b = [...w.document.querySelectorAll('#sof-mn button')].find((x) => x.textContent === 'Delete');
    b.scrollIntoView({ block: 'nearest' });
    const r = b.getBoundingClientRect();
    return { x: f.left + (r.left + r.right) / 2 * z, y: f.top + (r.top + r.bottom) / 2 * z };
  });
  await s.page.mouse.click(del.x, del.y);
  await s.fr.waitForFunction(() => !document.querySelector('[data-b=process]'));
  await s.ctx.close();
});

test('phone: the block bar is full height, its buttons take real taps, and the site\'s own .ph class does not touch it', async () => {
  const s = await open();
  await select(s, 'process');
  assert.ok(await screenH(s.fr, '#sof-tb') >= 40, 'bar height ' + await screenH(s.fr, '#sof-tb'));
  assert.strictEqual(await s.fr.$eval('#sof-tb', (e) => e.classList.contains('ph')), false);
  const b = await tapPoint(s.page, '#sof-tb [data-a=b]');
  assert.ok(b.hit, 'Bold is not what a tap at its centre hits');
  await s.page.mouse.click(b.x, b.y);
  await s.fr.waitForFunction(() => document.querySelector('#sof-tb [data-a=b]').getAttribute('aria-pressed') === 'true');
  assert.ok(/700|bold/.test(await s.fr.$eval('[data-b=process]', (e) => getComputedStyle(e).fontWeight)), 'block not bold');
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

test('phone: the typing bar is full height and its buttons take real taps', async () => {
  const s = await open();
  await select(s, 'process');
  const ty = await tapPoint(s.page, '#sof-tb [data-a=edit]');
  assert.ok(ty.hit, 'Type is not what a tap at its centre hits');
  await s.page.mouse.click(ty.x, ty.y);
  await s.fr.waitForSelector('#sof-tb [data-a=done]');
  await s.page.waitForTimeout(150);
  assert.ok(await screenH(s.fr, '#sof-tb') >= 40, 'typing bar height ' + await screenH(s.fr, '#sof-tb'));
  const done = await tapPoint(s.page, '#sof-tb [data-a=done]');
  assert.ok(done.hit, 'Done is not what a tap at its centre hits');
  await s.page.mouse.click(done.x, done.y);
  await s.fr.waitForFunction(() => !document.querySelector('#sof-tb [data-a=done]'));
  await s.ctx.close();
});

test('phone: the typing bar docks above the on-screen keyboard (a smaller visual viewport)', async () => {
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
  const ty = await tapPoint(page, '#sof-tb [data-a=edit]');
  await page.mouse.click(ty.x, ty.y);
  await fr.waitForSelector('#sof-tb [data-a=done]');
  const before = await screenRect(page, '#sof-tb');
  const kbTop = await page.evaluate(() => innerHeight) - 336; // an iPhone 13 keyboard is about 336 px tall
  assert.ok(before.b > kbTop, 'the test needs the bar to start under where the keyboard goes ' + JSON.stringify(before));
  await page.evaluate(() => window.fakeKeyboard(336));
  await fr.waitForFunction((k) => {
    const f = parent.document.querySelector('#fr').getBoundingClientRect(), r = document.querySelector('#sof-tb').getBoundingClientRect();
    return f.top + r.bottom * parent.SOFshell.zoom <= k;
  }, kbTop, { timeout: 3000 });
  assert.ok(await fr.$('#sof-tb [data-a=done]'), 'still typing');
  const vb = await page.evaluate(() => document.querySelector('#fr').getBoundingClientRect().top + SOFshell.visible().b * SOFshell.zoom);
  assert.ok(Math.abs(vb - (kbTop - 4)) < 1, 'visible() stops at the keyboard: ' + vb);
  await page.evaluate(() => window.fakeKeyboard(0));
  await fr.waitForFunction((k) => {
    const f = parent.document.querySelector('#fr').getBoundingClientRect(), r = document.querySelector('#sof-tb').getBoundingClientRect();
    return f.top + r.bottom * parent.SOFshell.zoom > k;
  }, kbTop, { timeout: 3000 });
  await ctx.close();
});
