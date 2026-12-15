'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { devices } = require('playwright');
const { serve, browser, stylesBtn, menuItem } = require('../helpers.js');

const ROOT = require('../helpers').SITE;
let srv;
test.before(async () => { srv = await serve(ROOT); });
test.after(async () => { await srv.close(); });

const SIZES = { 'iPhone 13 (390x844)': null, '320x568': { width: 320, height: 568 } };

async function open(vp, screen) {
  const b = await browser();
  const ctx = await b.newContext(Object.assign({}, devices['iPhone 13'], vp ? { viewport: vp } : {}));
  const page = await ctx.newPage();
  await page.goto(srv.url + '/edit/#services');
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  const fr = page.frames().find((f) => f.url().endsWith('/services'));
  await fr.waitForFunction(() => window.SOFframe && document.querySelector('[data-b=process]'));
  if (screen && (await page.evaluate(() => SOFshell.screen)) !== screen) {
    await page.click(screen === 'phone' ? '#vPhone' : '#vDesk');
    await page.waitForFunction((sc) => SOFshell.screen === sc && SOFshell.ready, screen);
    await (page.frames().find((f) => f.url().endsWith('/services'))).waitForFunction(() => window.SOFframe && document.querySelector('[data-b=process]'));
  }
  const fr2 = page.frames().find((f) => f.url().endsWith('/services'));
  return { ctx, page, fr: fr2 };
}
const rect = (page, q) => page.$eval(q, (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; });
const hit = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
const vpOf = (page) => page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
async function selectBlock(s, id) {
  await s.fr.evaluate((i) => SOFframe.select([i]), id);
  await s.fr.waitForSelector('#sof-tb [data-a=edit]');
  await s.page.waitForTimeout(250);
}
/* toolbar and block rect in top-level screen px */
async function tbRects(s, id) {
  return s.page.evaluate(([i]) => {
    const f = document.querySelector('#fr').getBoundingClientRect(), z = SOFshell.zoom, w = document.querySelector('#fr').contentWindow;
    const cv = (r) => ({ l: f.left + r.left * z, t: f.top + r.top * z, r: f.left + r.right * z, b: f.top + r.bottom * z });
    const tb = w.document.querySelector('#sof-tb'), bl = w.document.querySelector('body>main#info [data-b="' + i + '"],[data-b="' + i + '"]');
    const t = cv(tb.getBoundingClientRect()), k = cv(bl.getBoundingClientRect());
    const cx = (t.l + t.r) / 2, cy = (t.t + t.b) / 2;
    const top = document.elementFromPoint(cx, cy), inner = w.document.elementFromPoint((cx - f.left) / z, (cy - f.top) / z);
    return { tb: t, blk: k, topIsFrame: top && top.id === 'fr', innerIsTb: !!(inner && inner.closest('#sof-tb')) };
  }, [id]);
}

for (const [label, vp] of Object.entries(SIZES)) {
  test(label + ': top controls never overlap, stay in the viewport and are touchable', async () => {
    const s = await open(vp, 'phone');
    const v = await vpOf(s.page);
    const tb = await rect(s.page, 'header.top');
    assert.ok(tb.l >= 0 && tb.r <= v.w, 'top bar inside the viewport ' + JSON.stringify(tb));
    const btns = await s.page.$$eval('header.top button', (bs) => bs.map((e) => { const r = e.getBoundingClientRect(); return { id: e.id, l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }).filter((b) => b.w || b.h)); // hidden menu items have no box: Versions and Account are in the ⋯ menu
    btns.forEach((b, i) => {
      assert.ok(b.l >= 0 && b.t >= 0 && b.r <= v.w && b.b <= v.h, b.id + ' outside viewport ' + JSON.stringify(b));
      assert.ok(b.h >= 40 && b.w >= 40, b.id + ' too small ' + b.w + 'x' + b.h);
      btns.slice(i + 1).forEach((o) => assert.ok(!hit(b, o), b.id + ' overlaps ' + o.id));
    });
    const z = await rect(s.page, '.zm');
    assert.ok(z.r <= v.w && z.b <= v.h);
    await s.ctx.close();
  });

  test(label + ': Styles card is a bottom sheet, the selected block stays visible, toolbar sits above it', async () => {
    const s = await open(vp, 'phone');
    const v = await vpOf(s.page);
    await selectBlock(s, 'process');
    await stylesBtn(s.page); await s.page.waitForSelector('#ts:not([hidden])');
    await s.page.waitForTimeout(400);
    const c = await rect(s.page, '#ts'), zm = await rect(s.page, '.zm');
    assert.ok(c.h <= v.h * 0.46, 'sheet height ' + c.h + ' of ' + v.h);
    assert.ok(c.l >= 0 && c.r <= v.w && c.l <= 16 && v.w - c.r <= 16, 'sheet is full width ' + JSON.stringify(c));
    assert.ok(c.b >= v.h - 1, 'sheet sits at the bottom of the screen');
    assert.ok(await s.page.$eval('#ts', (e) => getComputedStyle(e).overflowY === 'auto'), 'scrollable');
    await selectBlock(s, 'process');
    const r = await tbRects(s, 'process');
    assert.ok(!hit(r.blk, c), 'block hidden under the sheet ' + JSON.stringify([r.blk, c]));
    assert.ok(r.tb.l >= 0 && r.tb.t >= 0 && r.tb.r <= v.w && r.tb.b <= v.h, 'toolbar outside viewport ' + JSON.stringify(r.tb));
    assert.ok(!hit(r.tb, c), 'toolbar under the sheet');
    assert.ok(r.topIsFrame && r.innerIsTb, 'toolbar not topmost at its centre');
    // closable: the Styles button and the sheet's own close button
    await s.page.click('#ts .x'); assert.ok(await s.page.$eval('#ts', (e) => e.hidden));
    await s.page.click('#helpBtn'); await s.page.waitForSelector('#help:not([hidden])');
    const h = await rect(s.page, '#help');
    assert.ok(h.h <= v.h * 0.46 && h.b >= v.h - 1 && h.l <= 16, 'help is a sheet');
    await s.page.click('#help .x'); assert.ok(await s.page.$eval('#help', (e) => e.hidden));
    await s.ctx.close();
  });

  test(label + ': Desktop screen on a phone keeps the toolbar inside the viewport', async () => {
    const s = await open(vp, 'desktop');
    const v = await vpOf(s.page);
    assert.ok((await s.page.evaluate(() => SOFshell.zoom)) < 0.35);
    await selectBlock(s, 'process');
    const r = await tbRects(s, 'process');
    assert.ok(r.tb.r - r.tb.l <= v.w - 16 + 0.5, 'toolbar wider than viewport ' + (r.tb.r - r.tb.l));
    assert.ok(r.tb.l >= 0 && r.tb.t >= 0 && r.tb.r <= v.w && r.tb.b <= v.h, 'toolbar outside viewport ' + JSON.stringify(r.tb));
    assert.ok(r.topIsFrame && r.innerIsTb);
    // with a sheet open too
    await stylesBtn(s.page); await s.page.waitForSelector('#ts:not([hidden])'); await s.page.waitForTimeout(400);
    await selectBlock(s, 'process');
    const c = await rect(s.page, '#ts'), r2 = await tbRects(s, 'process');
    assert.ok(!hit(r2.tb, c) && !hit(r2.blk, c), 'sheet covers toolbar or block');
    assert.ok(r2.tb.r - r2.tb.l <= v.w - 16 + 0.5);
    await s.ctx.close();
  });
}

test('desktop 1280 keeps the top bar across the top, the inspector at the right and the Styles card beside it', async () => {
  const b = await browser();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.goto(srv.url + '/edit/#services');
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  const a = await rect(page, 'header.top'), i = await rect(page, '#insp');
  assert.ok(a.t === 0 && a.l === 0 && a.r === 1280, 'top bar spans the window ' + JSON.stringify(a));
  assert.ok(i.r === 1280 && i.t === a.b && i.w === 320, 'inspector is 320px at the right, under the bar ' + JSON.stringify(i));
  await page.click('#tsBtn');
  const t = await rect(page, '#ts');
  assert.ok(t.t === 64 && Math.round(i.l - t.r) === 12 && t.w === 300, 'the card hangs under the bar, left of the inspector ' + JSON.stringify(t));
  assert.ok(await page.$eval('#ts .x', (e) => getComputedStyle(e).display === 'none'));
  await ctx.close();
});

test('320px phone: Redo, Help and the ⋯ menu stay in the bar; Versions and Account are reachable from it', async () => {
  const { ctx, page } = await open({ width: 320, height: 640 }, 'phone');
  try {
    for (const id of ['#moreBtn', '#redo', '#helpBtn']) {
      const r = await page.$eval(id, (e) => { const b = e.getBoundingClientRect(), cs = getComputedStyle(e); return { l: b.left, r: b.right, h: b.height, d: cs.display, v: cs.visibility }; });
      assert.ok(r.d !== 'none' && r.v !== 'hidden', id + ' visible ' + JSON.stringify(r));
      assert.ok(r.l >= 0 && r.r <= 320, id + ' inside 0..320 ' + JSON.stringify(r));
      assert.ok(r.h >= 40, id + ' at least 40px tall ' + JSON.stringify(r));
    }
    await menuItem(page, '#verBtn');
    await page.waitForFunction(() => !document.querySelector('#ver').hidden);
    await menuItem(page, '#acctBtn');
    await page.waitForFunction(() => !document.querySelector('#acctCard').hidden && document.querySelector('#ver').hidden);
  } finally { await ctx.close(); }
});

test('phone: a test page labels its buttons Publish and Go live', async () => {
  const b = await browser();
  const ctx = await b.newContext(devices['iPhone 13']);
  const page = await ctx.newPage();
  await page.goto(srv.url + '/edit/#test/services');
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  const vis = (q) => page.$eval(q + ' .sh', (e) => ({ text: e.textContent, shown: getComputedStyle(e).display !== 'none' }));
  assert.deepStrictEqual(await vis('#publish'), { text: 'Publish', shown: true });
  assert.deepStrictEqual(await vis('#publishX'), { text: 'Go live', shown: true });
  await ctx.close();
});

for (const w of [375, 390, 430]) {
  test(w + 'px phone, test page: the top bar holds its buttons, no overlap, board not under the bar', async () => {
    const b = await browser();
    const ctx = await b.newContext(Object.assign({}, devices['iPhone 13'], { viewport: { width: w, height: 800 } }));
    const page = await ctx.newPage();
    try {
      await page.goto(srv.url + '/edit/#test/services');
      await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
      await page.waitForTimeout(400);
      const m = await page.evaluate(() => {
        const bx = (e) => { const r = e.getBoundingClientRect(); return { id: e.id || e.textContent, l: r.left, t: r.top, r: r.right, b: r.bottom, h: r.height }; };
        const btns = [...document.querySelectorAll('header.top button')].filter((e) => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0).map(bx);
        document.querySelector('#stage').scrollTop = 0;
        const f = document.querySelector('#fr').getBoundingClientRect();
        return { btns, bar: bx(document.querySelector('header.top')), top: f.top };
      });
      for (const e of m.btns) {
        assert.ok(e.l >= 0 && e.r <= w, e.id + ' inside 0..' + w + ' ' + JSON.stringify(e));
        assert.ok(e.h >= 40, e.id + ' at least 40px tall ' + JSON.stringify(e));
      }
      assert.ok(m.btns.length >= 10, 'the bar keeps its buttons ' + m.btns.length);
      m.btns.forEach((a, i) => m.btns.slice(i + 1).forEach((o) => assert.ok(!hit(a, o), a.id + ' overlaps ' + o.id)));
      assert.ok(m.top >= m.bar.b, 'board top at scroll 0 ' + m.top + ' is not under the bar (bottom ' + m.bar.b + ')');
    } finally { await ctx.close(); }
  });
}
