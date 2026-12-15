'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { serve, browser, mockGitHub, SITE } = require('../helpers.js');

let srv;
test.before(async () => { srv = await serve(SITE); });
test.after(async () => { await srv.close(); });
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8');
const HEADER = '/* written by the soundOFF editor */\n';

async function open(hash, width, signedIn) {
  const b = await browser();
  const ctx = await b.newContext({ viewport: { width, height: 900 } });
  if (signedIn) await ctx.addInitScript(() => { try { localStorage.setItem('sof-edit-token', 'tok'); } catch (e) { /* ignore */ } });
  const page = await ctx.newPage();
  await mockGitHub(page, {
    'test/services.html': read('test/services.html'), 'test/fr/services.html': read('test/fr/services.html'),
    'test/design/services.css': HEADER, 'test/design/site.css': HEADER, 'test/design/site.json': '{"v":1}\n',
  }, { testOnly: true });
  await page.goto(srv.url + '/edit/#' + hash);
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  return { ctx, page };
}
const pills = (page) => page.evaluate(() => {
  const r = (q) => { const x = document.querySelector(q).getBoundingClientRect(); return { l: x.left, t: x.top, r: x.right, b: x.bottom }; };
  return { tl: r('.fl.tl'), tr: r('.fl.tr'), W: innerWidth };
});
function check(p, what) {
  const { tl, tr, W } = p;
  const apart = tl.r <= tr.l || tl.b <= tr.t || tr.b <= tl.t;
  assert.ok(apart, what + ': pills overlap ' + JSON.stringify(p));
  for (const [n, x] of [['left pill', tl], ['right pill', tr]]) assert.ok(x.l >= 0 && x.r <= W && x.t >= 0, what + ': ' + n + ' off screen ' + JSON.stringify(p));
}

for (const hash of ['test/services', 'test/fr/services']) {
  for (const width of [700, 1024, 1180]) {
    test('desktop ' + width + 'px on #' + hash + ': the top pills do not overlap and stay on screen', async () => {
      const { ctx, page } = await open(hash, width, true);
      check(await pills(page), width + 'px');
      await ctx.close();
    });
  }
  test('desktop #' + hash + ': no overlap at any width from 601 to 1440, signed in, out, or with the longest status label; the board starts below the pills', async () => {
    for (const how of ['signed in', 'signed out', 'long status']) {
      const { ctx, page } = await open(hash, 1440, how !== 'signed out');
      if (how === 'long status') await page.evaluate(() => { document.querySelector('#pubLbl').textContent = 'Waiting for connection'; });
      for (let w = 601; w <= 1440; w += 17) {
        await page.setViewportSize({ width: w, height: 900 });
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); // the resize observers have run
        const p = await pills(page);
        check(p, w + 'px ' + how);
        const fb = await page.evaluate(() => { document.querySelector('#stage').scrollTop = 0; const r = document.querySelector('#fr').getBoundingClientRect(); return { t: r.top, b: r.bottom }; });
        assert.ok(fb.t >= Math.max(p.tl.b, p.tr.b), w + 'px ' + how + ': board top ' + fb.t + ' under a pill ' + JSON.stringify(p));
        assert.ok(fb.b <= 900, w + 'px ' + how + ': the fitted board runs off the bottom ' + fb.b);
      }
      await ctx.close();
    }
  });
}

test('desktop 1440px keeps the long labels', async () => {
  const { ctx, page } = await open('test/services', 1440, true);
  assert.ok(await page.isVisible('#addBtn .lg'));
  assert.ok(await page.isVisible('#undo .ul'));
  await ctx.close();
});
