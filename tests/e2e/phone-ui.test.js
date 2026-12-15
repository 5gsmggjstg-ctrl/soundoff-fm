'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { devices } = require('playwright');
const { serve, browser, inspector, menuItem } = require('../helpers.js');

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
async function selectBlock(s, id) { // the sheet opens on the Block panel a moment after a block is selected
  await s.fr.evaluate((i) => SOFframe.select([i]), id);
  await s.page.waitForFunction(() => document.querySelector('#insp').classList.contains('open') && !document.querySelector('#ib').inert);
  await s.page.waitForTimeout(450);
}
/* the block's rect in top-level screen px, and whether it is what the screen shows at its centre */
async function blkRect(s, id) {
  return s.page.evaluate(([i]) => {
    const f = document.querySelector('#fr').getBoundingClientRect(), z = SOFshell.zoom, w = document.querySelector('#fr').contentWindow;
    const r = w.document.querySelector('body>main#info [data-b="' + i + '"],[data-b="' + i + '"]').getBoundingClientRect();
    return { l: f.left + r.left * z, t: f.top + r.top * z, r: f.left + r.right * z, b: f.top + r.bottom * z };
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

  test(label + ': inspector is a bottom sheet that opens on the Block panel, and the selected block stays visible above it', async () => {
    const s = await open(vp, 'phone');
    const v = await vpOf(s.page);
    await selectBlock(s, 'process');
    const c = await rect(s.page, '#insp');
    assert.ok(c.h <= v.h - 140, 'sheet height ' + c.h + ' of ' + v.h);
    assert.ok(c.l >= 0 && c.r <= v.w && c.l <= 16 && v.w - c.r <= 16, 'sheet is full width ' + JSON.stringify(c));
    assert.ok(c.b >= v.h - 1, 'sheet sits at the bottom of the screen');
    assert.ok(await s.page.$eval('#ib', (e) => getComputedStyle(e).overflowY === 'auto'), 'scrollable');
    assert.strictEqual(await s.page.textContent('#kick'), 'Block');
    const k = await blkRect(s, 'process');
    assert.ok(!hit(k, c) && k.t >= 0, 'block hidden under the sheet ' + JSON.stringify([k, c]));
    // closable: tap its header
    await s.page.click('#ih'); await s.page.waitForFunction(() => !document.querySelector('#insp').classList.contains('open'));
    await s.page.click('#helpBtn'); await s.page.waitForSelector('#help:not([hidden])');
    const h = await rect(s.page, '#help');
    assert.ok(h.h <= v.h * 0.46 && h.b >= v.h - 1 && h.l <= 16, 'help is a sheet');
    await s.page.click('#help .x'); assert.ok(await s.page.$eval('#help', (e) => e.hidden));
    await s.ctx.close();
  });

  test(label + ': Desktop screen on a phone keeps the block above the sheet and the + inside the viewport', async () => {
    const s = await open(vp, 'desktop');
    const v = await vpOf(s.page);
    assert.ok((await s.page.evaluate(() => SOFshell.zoom)) < 0.35);
    await selectBlock(s, 'process');
    const c = await rect(s.page, '#insp'), k = await blkRect(s, 'process');
    assert.ok(!hit(k, c), 'sheet covers the block ' + JSON.stringify([k, c]));
    await s.fr.waitForSelector('#sof-ad');
    const ad = await s.fr.$eval('#sof-ad', (e) => { const f = document.defaultView.parent.document.querySelector('#fr').getBoundingClientRect(), z = parent.SOFshell.zoom, r = e.getBoundingClientRect(); return { l: f.left + r.left * z, t: f.top + r.top * z, r: f.left + r.right * z, b: f.top + r.bottom * z }; });
    assert.ok(ad.l >= 0 && ad.t >= 0 && ad.r <= v.w && ad.b <= c.t + 0.5, '+ outside the visible area ' + JSON.stringify([ad, c]));
    await s.ctx.close();
  });
}

test('phone: every inspector input, textarea and select is 16px or larger (iOS zooms the page into smaller ones) in the Page, Block and Typing panels', async () => {
  const s = await open(null, 'phone');
  const small = () => s.page.$$eval('#ib input:not([type=range]):not([type=checkbox]):not([type=radio]), #ib textarea, #ib select', (es) => es.map((e) => [e.className || e.type || e.tagName, parseFloat(getComputedStyle(e).fontSize)]).filter((x) => x[1] < 16));
  const count = () => s.page.$$eval('#ib input, #ib textarea, #ib select', (es) => es.length);
  await inspector(s.page);
  assert.ok((await count()) > 0, 'Page panel has fields');
  assert.deepStrictEqual(await small(), [], 'Page panel');
  await selectBlock(s, 'process');
  assert.ok((await count()) > 0, 'Block panel has fields');
  assert.deepStrictEqual(await small(), [], 'Block panel');
  await s.fr.evaluate(() => SOFframe.select([]));
  await s.fr.evaluate(() => SOFframe.select(['a-sound-identity-for']));
  await s.page.waitForFunction(() => document.querySelector('#kick').textContent === 'Block');
  await s.page.waitForTimeout(450);
  await s.page.click('#ib [data-a=edit]');
  await s.page.waitForSelector('#ib [data-a=done]');
  assert.ok((await count()) > 0, 'Typing panel has fields');
  assert.deepStrictEqual(await small(), [], 'Typing panel');
  await s.ctx.close();
});

test('phone: dragging the closed sheet by its header starts where it sits (no jump), also with a home-indicator inset', async () => {
  const s = await open(null, 'phone');
  await s.page.evaluate(() => { document.querySelector('#insp').style.setProperty('--closed', 'calc(96px + 30px)'); }); // stands in for env(safe-area-inset-bottom)
  await s.page.waitForTimeout(450);
  const top0 = (await rect(s.page, '#insp')).t;
  const hd = await rect(s.page, '#ih');
  await s.page.mouse.move(hd.l + 100, hd.t + 20);
  await s.page.mouse.down();
  await s.page.mouse.move(hd.l + 100, hd.t + 20 - 12);
  const top1 = (await rect(s.page, '#insp')).t;
  assert.ok(Math.abs(top1 - (top0 - 12)) <= 1.5, 'the sheet follows the finger from where it sat: ' + top0 + ' -> ' + top1);
  await s.page.mouse.up();
  await s.ctx.close();
});

test('desktop 1280 keeps the top bar across the top, the inspector at the right holding the Page sections', async () => {
  const b = await browser();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.goto(srv.url + '/edit/#services');
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  const a = await rect(page, 'header.top'), i = await rect(page, '#insp');
  assert.ok(a.t === 0 && a.l === 0 && a.r === 1280, 'top bar spans the window ' + JSON.stringify(a));
  assert.ok(i.r === 1280 && i.t === a.b && i.w === 320, 'inspector is 320px at the right, under the bar ' + JSON.stringify(i));
  const t = await rect(page, '#ib>.sec[data-k="type"]');
  assert.ok(t.l >= i.l && t.r <= i.r && t.t >= i.t, 'the Type section sits inside the inspector ' + JSON.stringify([t, i]));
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
