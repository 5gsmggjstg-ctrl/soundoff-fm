'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { serve, browser, menuItem } = require('../helpers.js');

const ROOT = require('../helpers').SITE;
let srv;
test.before(async () => { srv = await serve(ROOT); });
test.after(async () => { await srv.close(); });

async function open(hash, opts) {
  const b = await browser();
  const ctx = await b.newContext(opts || { viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(srv.url + '/edit/#' + hash);
  await page.waitForFunction((any) => window.SOFshell && (any || window.SOFshell.ready), hash === 'nope', { timeout: 8000 });
  return { ctx, page };
}
const frameRect = (page) => page.evaluate(() => { const r = document.querySelector('#fr').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; });
const pct = (page) => page.$eval('#zPct', (e) => parseInt(e.textContent, 10));

test('/services?edit redirects to /edit/#services with the page and site.js effects in the frame', async () => {
  const b = await browser();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(srv.url + '/services?edit');
  await page.waitForURL(/\/edit\/#services$/);
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready);
  assert.strictEqual(await page.evaluate(() => SOFshell.page), 'services');
  const fr = page.frames().find((f) => f.url().endsWith('/services'));
  assert.ok(fr, 'frame loaded /services');
  await fr.waitForSelector('.cl', { state: 'attached' });
  await ctx.close();
});

test('index and test pages map to hash and frame URLs', async () => {
  const b = await browser();
  const ctx = await b.newContext();
  const page = await ctx.newPage();
  await page.goto(srv.url + '/?edit');
  await page.waitForURL(/\/edit\/#index$/);
  await page.goto(srv.url + '/test/info?edit');
  await page.waitForURL(/\/edit\/#test\/info$/);
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready);
  assert.ok(page.frames().some((f) => f.url().endsWith('/test/info')));
  await ctx.close();
});

test('desktop frame is 1280x800 at 100%, phone 390x844, editor scripts injected in order', async () => {
  const { ctx, page } = await open('services', { viewport: { width: 1600, height: 1100 } });
  const r = await page.evaluate(() => { const f = document.querySelector('#fr'); return [f.offsetWidth, f.offsetHeight]; });
  assert.deepStrictEqual(r, [1280, 800]);
  const fr = page.frames().find((f) => f.url().endsWith('/services'));
  await fr.waitForFunction(() => window.SOFframe);
  assert.deepStrictEqual(await fr.evaluate(() => Array.from(document.scripts).map((s) => s.getAttribute('src')).filter((s) => /^\/edit\//.test(s))),
    ['/edit/lib/model.js', '/edit/lib/snap.js', '/edit/lib/struct.js', '/edit/frame.js', '/edit/text.js', '/edit/history.js']);
  await page.click('#vPhone');
  await page.waitForFunction(() => document.querySelector('#fr').offsetWidth === 390);
  assert.strictEqual(await page.evaluate(() => document.querySelector('#fr').offsetHeight), 844);
  assert.strictEqual(await page.evaluate(() => SOFshell.screen), 'phone');
  const fr2 = page.frames().find((f) => f.url().endsWith('/services'));
  await fr2.waitForFunction(() => window.SOFframe);
  assert.strictEqual(await fr2.evaluate(() => innerWidth), 390);
  assert.strictEqual(await page.evaluate(() => localStorage.getItem('sof-edit-screen')), 'phone');
  await ctx.close();
});

test('phones default to Phone screen', async () => {
  const { devices } = require('playwright');
  const { ctx, page } = await open('services', Object.assign({}, devices['iPhone 13']));
  assert.strictEqual(await page.evaluate(() => SOFshell.screen), 'phone');
  await ctx.close();
});

test('zoom buttons change the label, Fit returns to fit', async () => {
  const { ctx, page } = await open('services', { viewport: { width: 1000, height: 700 } });
  const fit = await pct(page);
  assert.ok(fit < 100);
  await page.click('#zIn');
  assert.ok(await pct(page) > fit);
  await page.click('#zOut'); await page.click('#zOut');
  assert.ok(await pct(page) < fit);
  await page.click('#zFit');
  assert.strictEqual(await pct(page), fit);
  await page.evaluate(() => SOFshell.key('='));
  assert.ok(await pct(page) > fit);
  await page.evaluate(() => SOFshell.key('0'));
  assert.strictEqual(await pct(page), fit);
  await ctx.close();
});

test('ctrl+wheel zoom keeps the point under the cursor within 2px', async () => {
  const { ctx, page } = await open('services', { viewport: { width: 1000, height: 700 } });
  await page.evaluate(() => SOFshell.pinch(1, 100, 100)); // the board scrolls in both directions, so a point can stay put
  await page.evaluate(() => { const s = document.querySelector('#stage'); s.scrollTo(200, 200); });
  const before = await frameRect(page);
  const z0 = await page.evaluate(() => SOFshell.zoom);
  // synthetic ctrl+wheel over the frame area (a real wheel over the iframe goes to the page; frame.js forwards it via SOFshell.wheel)
  const px = 300, py = 200, sx = before.l + px * z0, sy = before.t + py * z0;
  await page.evaluate(([x, y]) => document.querySelector('#stage').dispatchEvent(
    new WheelEvent('wheel', { deltaY: -120, ctrlKey: true, clientX: x, clientY: y, bubbles: true, cancelable: true })), [sx, sy]);
  const z1 = await page.evaluate(() => SOFshell.zoom);
  assert.ok(z1 > z0);
  const after = await frameRect(page);
  assert.ok(Math.abs(after.l + px * z1 - sx) <= 2 && Math.abs(after.t + py * z1 - sy) <= 2, JSON.stringify([before, after, z0, z1]));
  await ctx.close();
});

test('SOFshell.wheel and pinch keep the frame point fixed', async () => {
  const { ctx, page } = await open('services', { viewport: { width: 1000, height: 700 } });
  await page.evaluate(() => SOFshell.pinch(1, 100, 100));
  await page.evaluate(() => { const s = document.querySelector('#stage'); s.scrollTo(200, 200); });
  for (const act of ['wheel', 'pinch']) {
    const r0 = await frameRect(page), z0 = await page.evaluate(() => SOFshell.zoom);
    await page.evaluate((a) => (a === 'wheel' ? SOFshell.wheel(-100, 400, 300) : SOFshell.pinch(SOFshell.zoom * 1.5, 400, 300)), act);
    const r1 = await frameRect(page), z1 = await page.evaluate(() => SOFshell.zoom);
    assert.ok(z1 > z0);
    assert.ok(Math.abs((r1.l + 400 * z1) - (r0.l + 400 * z0)) <= 2 && Math.abs((r1.t + 300 * z1) - (r0.t + 300 * z0)) <= 2);
  }
  await ctx.close();
});

test('dragging the desk pans', async () => {
  const { ctx, page } = await open('services', { viewport: { width: 1000, height: 700 } });
  await page.evaluate(() => SOFshell.pinch(1, 100, 100));
  await page.evaluate(() => { document.querySelector('#stage').scrollTo(0, 0); });
  const r0 = await frameRect(page);
  await page.mouse.move(30, 300);
  await page.mouse.down();
  await page.mouse.move(10, 270, { steps: 5 });
  await page.mouse.up();
  const r1 = await frameRect(page);
  assert.ok(Math.abs((r0.l - r1.l) - 20) <= 2 && Math.abs((r0.t - r1.t) - 30) <= 2, JSON.stringify([r0, r1]));
  await ctx.close();
});

test('desk-drag pan stops when released over the iframe (no stuck pan)', async () => {
  const { ctx, page } = await open('services', { viewport: { width: 1000, height: 700 } });
  await page.evaluate(() => SOFshell.pinch(1, 100, 100));
  await page.evaluate(() => { document.querySelector('#stage').scrollTo(0, 0); });
  const pos = () => page.evaluate(() => { const s = document.querySelector('#stage'); return [s.scrollLeft, s.scrollTop]; });
  const p0 = await pos();
  await page.mouse.move(30, 300);
  await page.mouse.down();
  await page.mouse.move(10, 270, { steps: 5 });
  const p1 = await pos();
  assert.ok(p1[0] - p0[0] >= 10, 'pan happened during the drag ' + JSON.stringify([p0, p1]));
  await page.mouse.move(500, 300, { steps: 8 });
  await page.mouse.up();
  const p2 = await pos();
  await page.mouse.move(20, 200, { steps: 5 });
  await page.mouse.move(40, 250, { steps: 5 });
  const p3 = await pos();
  assert.deepStrictEqual(p3, p2, 'no further pan after release: ' + JSON.stringify([p2, p3]));
  assert.ok(!(await page.evaluate(() => document.querySelector('#stage').classList.contains('panning'))));
  await ctx.close();
});

test('unknown page shows the page list; the help card toggles; reset clears sof-edit keys', async () => {
  const { ctx, page } = await open('nope');
  assert.ok(await page.isVisible('#pages'));
  assert.ok((await page.$$('#pages a')).length >= 6);
  await page.click('#pages a[href="#info"]');
  await page.waitForFunction(() => SOFshell.page === 'info');
  await page.click('#helpBtn');
  assert.ok(await page.isVisible('#help'));
  await page.click('#helpBtn');
  assert.ok(!(await page.isVisible('#help')));
  await page.evaluate(() => { localStorage.setItem('sof-edit-x', '1'); localStorage.setItem('keep', '1'); });
  await menuItem(page, '#acctBtn');
  await page.click('#reset'); // asks first
  await page.locator('#resetCard').waitFor();
  await Promise.all([page.waitForNavigation(), page.click('#resetGo')]);
  assert.deepStrictEqual(await page.evaluate(() => [localStorage.getItem('sof-edit-x'), localStorage.getItem('keep')]), [null, '1']);
  await ctx.close();
});

test('visitors without ?edit request nothing from /edit/', async () => {
  const b = await browser();
  const ctx = await b.newContext();
  const page = await ctx.newPage();
  const seen = [];
  page.on('request', (r) => seen.push(new URL(r.url()).pathname));
  for (const p of ['/services', '/', '/info', '/test/services']) { await page.goto(srv.url + p); await page.waitForLoadState('load'); }
  assert.deepStrictEqual(seen.filter((p) => p.startsWith('/edit')), []);
  await ctx.close();
});

test('canvas size: the zoom pill picks a screen width (4K included), kept per screen', async () => {
  const { ctx, page } = await open('services');
  assert.deepStrictEqual(await page.$$eval('#zSize option', (o) => o.map((x) => x.value)), ['1280', '1440', '1920', '2560', '3840']);
  await page.selectOption('#zSize', '3840');
  assert.strictEqual(await page.$eval('#fr', (f) => f.style.width), '3840px');
  assert.strictEqual(await page.evaluate(() => SOFshell.frameApi() && innerWidth > 0 && document.querySelector('#fr').contentWindow.innerWidth), 3840);
  await page.click('#vPhone');
  assert.strictEqual(await page.$eval('#fr', (f) => f.style.width), '390px');
  assert.deepStrictEqual(await page.$$eval('#zSize option', (o) => o.map((x) => x.value)), ['360', '390', '430']);
  await page.click('#vDesk');
  assert.strictEqual(await page.$eval('#fr', (f) => f.style.width), '3840px', 'desktop keeps its size');
  await ctx.close();
});
