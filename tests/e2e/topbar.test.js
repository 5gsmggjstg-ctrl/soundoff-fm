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

async function open(hash, opts, signedIn) {
  const b = await browser();
  const ctx = await b.newContext(opts);
  if (signedIn !== false) await ctx.addInitScript(() => { try { localStorage.setItem('sof-edit-token', 'tok'); } catch (e) { /* ignore */ } });
  const page = await ctx.newPage();
  const gh = await mockGitHub(page, {
    'test/services.html': read('test/services.html'), 'test/flyers.html': read('test/flyers.html'), 'test/fr/services.html': read('test/fr/services.html'),
    'test/design/services.css': HEADER, 'test/design/flyers.css': HEADER, 'test/design/site.css': HEADER, 'test/design/site.json': '{"v":1}\n',
  }, { testOnly: true });
  await page.goto(srv.url + '/edit/#' + hash);
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  return { ctx, page, gh };
}
const desk = (w) => ({ viewport: { width: w, height: 900 } });
const phone = (w) => ({ viewport: { width: w, height: 800 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: devices['iPhone 13'].userAgent });

/* The visible controls of the top bar, with where they are */
const bar = (page) => page.evaluate(() => {
  const ids = ['pgBtn', 'vDesk', 'vPhone', 'addBtn', 'undo', 'redo', 'helpBtn', 'pvBtn', 'publish', 'publishX', 'moreBtn'];
  const out = ids.map((id) => { const e = document.getElementById(id), r = e.getBoundingClientRect(); return { id, shown: r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden', l: r.left, t: r.top, r: r.right, b: r.bottom, h: r.height }; });
  const top = document.querySelector('header.top').getBoundingClientRect();
  return { c: out, top: { b: top.bottom }, W: innerWidth, sw: document.documentElement.scrollWidth };
});
function check(p, what, minH) {
  for (const x of p.c) {
    if (x.id === 'publishX' && !x.shown) continue; // hidden by design on pages that cannot go live
    assert.ok(x.shown, what + ': #' + x.id + ' is not visible');
    assert.ok(x.l >= 0 && x.r <= p.W && x.t >= 0 && x.b <= p.top.b + 0.5, what + ': #' + x.id + ' is outside the bar/viewport ' + JSON.stringify(x));
    if (minH) assert.ok(x.h >= minH - 0.5, what + ': #' + x.id + ' is ' + x.h + 'px tall');
  }
  const v = p.c.filter((x) => x.shown);
  for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) {
    const a = v[i], b = v[j], apart = a.r <= b.l + 0.5 || b.r <= a.l + 0.5 || a.b <= b.t + 0.5 || b.b <= a.t + 0.5;
    assert.ok(apart, what + ': #' + a.id + ' overlaps #' + b.id + ' ' + JSON.stringify([a, b]));
  }
  assert.ok(p.sw <= p.W, what + ': page scrolls sideways ' + p.sw);
}

for (const w of [1440, 1024, 700]) {
  test('desktop ' + w + 'px: every top bar control is visible, on screen and clear of the others; the inspector is a right panel', async () => {
    const { ctx, page } = await open('test/services', desk(w));
    check(await bar(page), w + 'px');
    const g = await page.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(); const i = r('#insp'), s = r('#stage'), f = r('#fr'), t = r('header.top'); return { i: { l: i.left, r: i.right, t: i.top, b: i.bottom, w: i.width }, s: { l: s.left, r: s.right, t: s.top }, f: { l: f.left, r: f.right }, tb: t.bottom, W: innerWidth, H: innerHeight }; });
    assert.ok(g.i.w >= 259 && g.i.w <= 321, 'inspector ~320px wide, got ' + g.i.w);
    assert.ok(Math.abs(g.i.r - g.W) < 1 && Math.abs(g.i.b - g.H) < 1 && Math.abs(g.i.t - g.tb) < 1, 'the inspector fills the right edge under the top bar ' + JSON.stringify(g));
    assert.ok(g.s.r <= g.i.l + 1, 'the board stops at the inspector');
    assert.ok(g.f.r <= g.s.r + 1 && g.f.l >= g.s.l - 1, 'the fitted page sits inside the board ' + JSON.stringify(g));
    assert.strictEqual((await page.textContent('#ttl')).trim(), 'Services');
    assert.strictEqual((await page.textContent('#kick')).trim(), 'Page');
    await ctx.close();
  });
}

for (const hash of ['test/services', 'test/fr/services']) {
  test('desktop #' + hash + ': no overlap at any width from 601 to 1440, signed in, out, or with the longest status label; the board starts below the bar', async () => {
    for (const how of ['signed in', 'signed out', 'long status']) {
      const { ctx, page } = await open(hash, desk(1440), how !== 'signed out');
      if (how === 'long status') await page.evaluate(() => { document.querySelector('#pubLbl').textContent = 'Waiting for connection'; });
      for (let w = 601; w <= 1440; w += 17) {
        await page.setViewportSize({ width: w, height: 900 });
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); // the resize observers have run
        const p = await bar(page);
        check(p, w + 'px ' + how);
        const fb = await page.evaluate(() => { document.querySelector('#stage').scrollTop = 0; const r = document.querySelector('#fr').getBoundingClientRect(), i = document.querySelector('#insp').getBoundingClientRect(); return { t: r.top, b: r.bottom, r: r.right, il: i.left }; });
        assert.ok(fb.t >= p.top.b, w + 'px ' + how + ': board top ' + fb.t + ' under the bar ' + p.top.b);
        assert.ok(fb.b <= 900, w + 'px ' + how + ': the fitted board runs off the bottom ' + fb.b);
        assert.ok(fb.r <= fb.il + 1, w + 'px ' + how + ': the fitted board runs under the inspector ' + JSON.stringify(fb));
      }
      await ctx.close();
    }
  });
}

test('desktop 1440px keeps the long labels and Add / Preview words', async () => {
  const { ctx, page } = await open('test/services', desk(1440));
  assert.ok(await page.isVisible('#addBtn .hs'));
  assert.ok(await page.isVisible('#pvBtn .hs'));
  assert.ok(await page.isVisible('#vDesk .hs'));
  assert.ok(await page.isVisible('#zOut') && await page.isVisible('#zFit'));
  const z = await page.evaluate(() => { const r = document.querySelector('.zm').getBoundingClientRect(); return { l: r.left, b: innerHeight - r.bottom }; });
  assert.ok(z.l < 40 && z.b < 40, 'the zoom pill sits bottom-left ' + JSON.stringify(z));
  await ctx.close();
});

for (const w of [320, 375, 390, 430]) {
  for (const hash of ['test/services', 'test/fr/services']) {
    test('phone ' + w + 'px #' + hash + ': the top bar fits without overlap, every control is 40px or taller, the inspector is a collapsed bottom sheet', async () => {
      const { ctx, page } = await open(hash, phone(w));
      check(await bar(page), w + 'px', 40);
      await page.evaluate(() => { document.querySelector('#pubLbl').textContent = 'Waiting for connection'; document.querySelector('#pgLbl').textContent = 'A very long page name indeed · FR'; });
      check(await bar(page), w + 'px long labels', 40);
      const g = await page.evaluate(() => { const i = document.querySelector('#insp').getBoundingClientRect(), h = document.querySelector('#ih').getBoundingClientRect(), gr = document.querySelector('#grab').getBoundingClientRect(); return { it: i.top, h: { t: h.top, b: h.bottom, h: h.height }, grab: { t: gr.top, b: gr.bottom }, H: innerHeight, open: document.querySelector('#insp').classList.contains('open') }; });
      assert.strictEqual(g.open, false, 'collapsed by default');
      assert.ok(g.h.b <= g.H && g.h.t >= g.H - 130 && g.h.h >= 40, 'the header (with its title) shows at the bottom ' + JSON.stringify(g));
      assert.ok(g.grab.t >= g.it - 1 && g.grab.b <= g.H, 'the grab handle shows');
      assert.strictEqual((await page.textContent('#ttl')).trim(), 'Services' + (hash.indexOf('fr') > 0 ? ' · FR' : '') || '');
      await ctx.close();
    });
  }
}

/* ---- real mouse clicks at screen coordinates on each control group ---- */
async function clickAt(page, sel) {
  const b = await page.locator(sel).boundingBox();
  assert.ok(b, sel + ' has no box');
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  const hit = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e && (e.closest('button,a') || e).id || (e && e.closest('a') && e.closest('a').getAttribute('href')) || String(e && e.tagName); }, [x, y]);
  await page.mouse.click(x, y);
  return hit;
}

test('desktop real clicks: page dropdown switches page, Desktop/Phone toggles, Add and Help open their cards', async () => {
  const { ctx, page } = await open('test/services', desk(1280));
  assert.strictEqual(await clickAt(page, '#pgBtn'), 'pgBtn');
  assert.ok(await page.isVisible('#pgCard'));
  const c = await page.locator('#pgCard').boundingBox(), b = await page.locator('#pgBtn').boundingBox();
  assert.ok(c.y >= b.y + b.height - 1 && Math.abs(c.x - b.x) < 24, 'the page list hangs under its button');
  const flyers = await page.locator('#pgCard a[href="#test/flyers"]').boundingBox();
  await page.mouse.click(flyers.x + 10, flyers.y + flyers.height / 2);
  await page.waitForFunction(() => SOFshell.page === 'test/flyers' && SOFshell.ready, null, { timeout: 8000 });
  assert.strictEqual((await page.textContent('#ttl')).trim(), 'Flyers');
  assert.match((await page.textContent('#pgBtn')).trim(), /^Flyers\s*▾$/);
  assert.strictEqual(await clickAt(page, '#vPhone'), 'vPhone');
  assert.strictEqual(await page.getAttribute('#vPhone', 'aria-pressed'), 'true');
  assert.strictEqual(await page.evaluate(() => SOFshell.screen), 'phone');
  assert.strictEqual(await clickAt(page, '#vDesk'), 'vDesk');
  assert.strictEqual(await page.evaluate(() => SOFshell.screen), 'desktop');
  assert.strictEqual(await clickAt(page, '#helpBtn'), 'helpBtn');
  assert.ok(await page.isVisible('#help'));
  const h = await page.locator('#help').boundingBox();
  assert.ok(h.y >= 56 && h.x + h.width <= 1280, 'help is a popover under the bar');
  await ctx.close();
});

test('desktop real clicks: Publish saves, and the ⋯ menu opens Versions and Account', async () => {
  const { ctx, page, gh } = await open('test/services', desk(1280));
  await page.waitForFunction(() => SOFshell.draftsReady, null, { timeout: 8000 });
  const fr = page.frames().find((f) => f.url().endsWith('/test/services'));
  await fr.waitForFunction(() => window.SOFframe && window.SOFframe.history && document.querySelector('[data-b=process]'));
  await fr.evaluate(() => { SOFframe.ui.setText('a-sound-identity-for', '<span class="accent">Top bar edit.</span>'); SOFframe.history.commit(); });
  await page.waitForFunction(() => !document.querySelector('#pubDot').hidden);
  assert.strictEqual(await clickAt(page, '#publish'), 'publish');
  await page.waitForFunction(() => /Published|Saved|live|test/i.test(document.querySelector('#toast').textContent) && !document.querySelector('#toast').hidden, null, { timeout: 8000 });
  assert.ok(gh.commits.length >= 1, 'Publish made a commit');
  await page.waitForFunction(() => document.querySelector('#pubDot').hidden, null, { timeout: 8000 });

  assert.ok(await page.isHidden('#verBtn'), 'Versions lives in the menu');
  assert.strictEqual(await clickAt(page, '#moreBtn'), 'moreBtn');
  assert.ok(await page.isVisible('#more') && await page.isVisible('#verBtn') && await page.isVisible('#acctBtn'));
  assert.strictEqual(await clickAt(page, '#verBtn'), 'verBtn');
  assert.ok(await page.isVisible('#ver'));
  assert.ok(await page.isHidden('#more'), 'the menu closes');
  assert.strictEqual(await clickAt(page, '#moreBtn'), 'moreBtn');
  assert.ok(await page.isHidden('#ver'), 'one card at a time');
  assert.strictEqual(await clickAt(page, '#acctBtn'), 'acctBtn');
  assert.ok(await page.isVisible('#acctCard') && await page.isHidden('#more'));
  await ctx.close();
});

test('phone real taps: ⋯ menu is a bottom sheet with Versions and Account; the page dropdown switches page; Publish and Promote are reachable', async () => {
  const { ctx, page } = await open('test/services', phone(390));
  assert.strictEqual(await clickAt(page, '#moreBtn'), 'moreBtn');
  const m = await page.locator('#more').boundingBox();
  assert.ok(m.x <= 1 && m.width >= 389 && m.y + m.height >= 799, 'a bottom sheet ' + JSON.stringify(m));
  assert.strictEqual(await clickAt(page, '#verBtn'), 'verBtn');
  assert.ok(await page.isVisible('#ver'));
  await page.click('#ver .x');
  assert.ok(await page.isHidden('#ver'));
  assert.strictEqual(await clickAt(page, '#pgBtn'), 'pgBtn');
  const flyers = await page.locator('#pgCard a[href="#test/flyers"]').boundingBox();
  await page.mouse.click(flyers.x + 10, flyers.y + flyers.height / 2);
  await page.waitForFunction(() => SOFshell.page === 'test/flyers' && SOFshell.ready, null, { timeout: 8000 });
  assert.strictEqual(await clickAt(page, '#vDesk'), 'vDesk');
  assert.strictEqual(await page.evaluate(() => SOFshell.screen), 'desktop');
  assert.strictEqual(await clickAt(page, '#publishX'), 'publishX');
  await ctx.close();
});

/* ---- the inspector sheet on phone ---- */
test('phone inspector: tap the header to open, tap again to close, drag the handle up and down; the board never ends up hidden under it', async () => {
  const { ctx, page } = await open('test/services', phone(390));
  const cls = () => page.evaluate(() => document.querySelector('#insp').classList.contains('open'));
  const hdr = async () => { const b = await page.locator('#ih').boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  assert.strictEqual(await cls(), false);
  assert.ok(await page.evaluate(() => document.querySelector('#ib').inert), 'a collapsed sheet takes no focus');
  let h = await hdr(); await page.mouse.click(h.x, h.y);
  await page.waitForFunction(() => document.querySelector('#insp').classList.contains('open'));
  assert.strictEqual(await page.evaluate(() => document.querySelector('#ib').inert), false);
  await page.waitForTimeout(450);
  const o = await page.locator('#insp').boundingBox();
  assert.ok(o.y >= 100 && o.y + o.height >= 799, 'the open sheet reaches the bottom and stays under the top bar ' + JSON.stringify(o));
  h = await hdr(); await page.mouse.click(h.x, h.y);
  await page.waitForFunction(() => !document.querySelector('#insp').classList.contains('open'));
  await page.waitForTimeout(450);
  // drag the handle up, then down
  const g = await page.locator('#grab').boundingBox();
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down();
  await page.mouse.move(g.x + g.width / 2, g.y - 150, { steps: 6 }); await page.mouse.up();
  await page.waitForFunction(() => document.querySelector('#insp').classList.contains('open'));
  await page.waitForTimeout(450);
  const g2 = await page.locator('#grab').boundingBox();
  await page.mouse.move(g2.x + g2.width / 2, g2.y + 10); await page.mouse.down();
  await page.mouse.move(g2.x + g2.width / 2, g2.y + 200, { steps: 6 }); await page.mouse.up();
  await page.waitForFunction(() => !document.querySelector('#insp').classList.contains('open'));
  // S.visible leaves out the sheet and the bar
  await page.waitForTimeout(450);
  const v = await page.evaluate(() => { const f = document.querySelector('#fr').getBoundingClientRect(), s = SOFshell.zoom, vis = SOFshell.visible(), i = document.querySelector('#insp').getBoundingClientRect(), t = document.querySelector('header.top').getBoundingClientRect(); return { bScreen: f.top + vis.b * s, tScreen: f.top + vis.t * s, it: i.top, tb: t.bottom }; });
  assert.ok(v.bScreen <= v.it, 'visible area ends above the sheet ' + JSON.stringify(v));
  assert.ok(v.tScreen >= v.tb - 1, 'visible area starts under the top bar ' + JSON.stringify(v));
  await ctx.close();
});

test('phone: the sheet opens on its header and a real tap on Body + reaches the Page panel', async () => {
  const { ctx, page } = await open('test/services', phone(390));
  assert.ok(await page.$eval('#ib', (e) => e.inert), 'collapsed: the panel is out of reach');
  await page.click('#ih');
  await page.waitForFunction(() => document.querySelector('#insp').classList.contains('open'));
  await page.waitForTimeout(450);
  const before = await page.textContent('#ib [data-style="body"] output');
  assert.strictEqual(await clickAt(page, '#ib [data-style="body"] [data-a="up"]'), 'BUTTON');
  assert.strictEqual(await page.textContent('#ib [data-style="body"] output'), parseInt(before) + 1 + 'px');
  await ctx.close();
});

test('desktop: the Page panel sits in the inspector and a real click on Body + resizes the page text', async () => {
  const { ctx, page } = await open('test/services', desk(1280));
  const i = await page.locator('#insp').boundingBox(), t = await page.locator('#ib [data-style="body"] [data-a="up"]').boundingBox();
  assert.ok(t.x >= i.x && t.x + t.width <= i.x + i.width, 'the control is inside the inspector');
  const before = parseInt(await page.textContent('#ib [data-style="body"] output'));
  await page.mouse.click(t.x + t.width / 2, t.y + t.height / 2);
  assert.strictEqual(await page.textContent('#ib [data-style="body"] output'), before + 1 + 'px');
  await ctx.close();
});
