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
  const gh = await mockGitHub(page, {
    'test/services.html': read('test/services.html'), 'test/info.html': read('test/info.html'), 'test/index.html': read('test/index.html'),
    'test/design/services.css': HEADER, 'test/design/site.css': HEADER, 'test/design/site.json': '{"v":1}\n',
  });
  await page.goto(srv.url + '/edit/#test/services');
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  const fr = page.frames().find((f) => f.url().endsWith('/test/services'));
  await fr.waitForFunction(() => window.SOFframe && document.querySelector('[data-b=process]'));
  await page.waitForFunction(() => SOFshell.draftsReady, null, { timeout: 8000 });
  return { ctx, page, fr, gh };
}
const desktop = () => open({ viewport: { width: 1600, height: 1100 } });
const phone = () => open(Object.assign({}, devices['iPhone 13']));
/* a frame-side element's rect in top-level screen px */
const screenRect = (page, sel) => page.evaluate((q) => {
  const f = document.querySelector('#fr').getBoundingClientRect(), z = SOFshell.zoom, w = document.querySelector('#fr').contentWindow;
  const r = w.document.querySelector(q).getBoundingClientRect();
  return { l: f.left + r.left * z, t: f.top + r.top * z, r: f.left + r.right * z, b: f.top + r.bottom * z };
}, sel);
const order = (s) => s.fr.evaluate(() => SOFframe.blocks());
const wrapKids = (s) => s.fr.evaluate(() => [...document.querySelectorAll('body>main#info .wrap>[data-b]')].map((e) => e.getAttribute('data-b')));

test('desktop: hovering a block shows a 24px + in the gap under it; Heading in its menu adds an h1 right after', async () => {
  const s = await desktop();
  assert.strictEqual(await s.fr.$('#sof-ad'), null, 'no + before hovering');
  const r = await screenRect(s.page, '[data-b=process]');
  await s.page.mouse.move(r.l + 20, (r.t + r.b) / 2);
  await s.fr.waitForSelector('#sof-ad');
  const ad = await screenRect(s.page, '#sof-ad');
  assert.ok(Math.abs(ad.r - ad.l - 24) < 0.6 && Math.abs(ad.b - ad.t - 24) < 0.6, 'size ' + JSON.stringify(ad));
  assert.ok(Math.abs((ad.l + ad.r) / 2 - r.l) < 1.5, 'centred on the block left edge');
  assert.ok(Math.abs((ad.t + ad.b) / 2 - r.b) < 24, 'centred on the gap under the block');
  const [, nextId] = (await wrapKids(s)).slice((await wrapKids(s)).indexOf('process'));
  await s.page.mouse.move((ad.l + ad.r) / 2, (ad.t + ad.b) / 2); // the + stays reachable
  await s.page.mouse.down(); await s.page.mouse.up();
  await s.fr.waitForSelector('#sof-am');
  assert.deepStrictEqual(await s.fr.$$eval('#sof-am button', (bs) => bs.map((b) => b.textContent)), ['Text', 'Heading', 'Image', 'Player']);
  await s.fr.click('#sof-am [data-k=heading]');
  const kids = await wrapKids(s), i = kids.indexOf('process');
  assert.strictEqual(kids[i + 1], 'new-heading');
  assert.strictEqual(kids[i + 2], nextId);
  assert.strictEqual(await s.fr.evaluate(() => document.querySelector('body>main#info [data-b=new-heading]').tagName), 'H1');
  assert.deepStrictEqual(await s.fr.evaluate(() => SOFframe.selected()), ['new-heading']);
  await s.ctx.close();
});

test('desktop: no + while typing, and none for a block outside #info', async () => {
  const s = await desktop();
  await s.fr.evaluate(() => SOFframe.select(['process']));
  await s.fr.evaluate(() => SOFframe.edit('process'));
  const r = await screenRect(s.page, '[data-b=process]');
  await s.page.mouse.move(r.l + 20, (r.t + r.b) / 2);
  await s.page.waitForTimeout(200);
  assert.strictEqual(await s.fr.$('#sof-ad'), null);
  await s.ctx.close();
});

test('desktop: + Add with nothing selected appends a text block at the end of #info .wrap; with a block selected it goes below it', async () => {
  const s = await desktop();
  const last = (await wrapKids(s)).pop();
  assert.ok(await s.page.$eval('#addBtn', (e) => e.textContent.replace(/\s+/g, ' ').includes('Add') && !!e.querySelector('svg')), '+ Add shows its icon and word on a wide desktop');
  await s.page.click('#addBtn');
  assert.deepStrictEqual(await s.page.$$eval('#add [data-k]', (bs) => bs.map((b) => b.textContent)), ['Text', 'Heading', 'Image', 'Player']);
  await s.page.click('#add [data-k=text]');
  assert.ok(await s.page.$eval('#add', (e) => e.hidden), 'card closes');
  let kids = await wrapKids(s);
  assert.strictEqual(kids[kids.length - 1], 'new-text');
  assert.strictEqual(kids[kids.length - 2], last);
  assert.strictEqual(await s.fr.evaluate(() => document.querySelector('body>main#info [data-b=new-text]').textContent), 'New text');
  await s.fr.evaluate(() => SOFframe.select(['process']));
  await s.page.click('#addBtn'); await s.page.click('#add [data-k=heading]');
  kids = await wrapKids(s);
  assert.strictEqual(kids[kids.indexOf('process') + 1], 'new-heading');
  await s.ctx.close();
});

test('the + Add card inserts an image and a player below the selection', async () => {
  const s = await desktop();
  await s.fr.evaluate(() => SOFframe.select(['process']));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await s.page.click('#addBtn');
  const [fc] = await Promise.all([s.page.waitForEvent('filechooser'), s.page.click('#add [data-k=image]')]);
  await fc.setFiles({ name: 'pic.png', mimeType: 'image/png', buffer: png });
  await s.fr.waitForSelector('figure.ed-img[data-b="image"] img');
  let kids = await wrapKids(s);
  assert.strictEqual(kids[kids.indexOf('process') + 1], 'image');
  await s.page.click('#addBtn');
  const [fc2] = await Promise.all([s.page.waitForEvent('filechooser'), s.page.click('#add [data-k=player]')]);
  await fc2.setFiles({ name: 'a.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('ID3x') });
  await s.fr.waitForSelector('.mp[data-b="player"] audio', { state: 'attached' });
  kids = await wrapKids(s);
  assert.strictEqual(kids[kids.indexOf('image') + 1], 'player');
  await s.ctx.close();
});

test('the Block panel has Duplicate and Delete but not the four Add items', async () => {
  const s = await desktop();
  await s.fr.evaluate(() => SOFframe.select(['process']));
  const items = await s.page.$$eval('#ib button', (bs) => bs.filter((b) => b.offsetParent).map((b) => b.textContent.trim()));
  assert.ok(items.includes('Duplicate') && items.includes('Delete'), items.join());
  assert.ok(!items.some((t) => /^Add /.test(t)), items.join());
  await s.ctx.close();
});

test('phone: + shows under the selected block, inside the visible area above the inspector sheet; its menu inserts', async () => {
  const s = await phone();
  assert.strictEqual(await s.fr.$('#sof-ad'), null);
  await s.fr.evaluate(() => SOFframe.select(['process']));
  await s.fr.waitForSelector('#sof-ad');
  await s.page.waitForTimeout(250);
  const ad = await screenRect(s.page, '#sof-ad'), tb = { t: await s.page.$eval('#insp', (e) => e.getBoundingClientRect().top) }, blk = await screenRect(s.page, '[data-b=process]');
  const tr = await s.page.$eval('#stage', (e) => e.getBoundingClientRect().top);
  assert.ok(Math.abs(ad.r - ad.l - 24) < 0.6, 'size');
  assert.ok(ad.b <= tb.t && ad.t >= tr && ad.l >= 0 && ad.r <= 390, 'inside the visible area ' + JSON.stringify([ad, tb, tr]));
  assert.ok(ad.t >= blk.b - 24 || ad.l < blk.l + 30, 'at the block or the bar end');
  await s.fr.click('#sof-ad');
  await s.fr.waitForSelector('#sof-am button');
  const am = await screenRect(s.page, '#sof-am'), sheet = await s.page.$eval('#insp', (e) => e.getBoundingClientRect().top);
  assert.ok(am.b <= sheet + 0.5, 'menu above the sheet');
  const hs = await s.fr.$$eval('#sof-am button', (bs) => bs.map((b) => b.getBoundingClientRect().height * parent.SOFshell.zoom));
  assert.ok(hs.length === 4 && hs.every((h) => h >= 39.5), 'item heights ' + hs);
  await s.fr.click('#sof-am [data-k=text]');
  const kids = await wrapKids(s);
  assert.strictEqual(kids[kids.indexOf('process') + 1], 'new-text');
  await s.ctx.close();
});

test('phone: #addBtn is an icon-only "+", and the top bar stays inside a 390px viewport', async () => {
  const s = await phone();
  assert.strictEqual(await s.page.$eval('#addBtn', (e) => e.innerText.trim()), '');
  assert.ok(await s.page.$eval('#addBtn', (e) => !!e.querySelector('svg') && e.getAttribute('aria-label') === 'Add a block'));
  const r = await s.page.$eval('header.top', (e) => { const q = e.getBoundingClientRect(); return { l: q.left, r: q.right, sw: e.scrollWidth, cw: e.clientWidth }; });
  assert.ok(r.l >= 0 && r.r <= 390, 'bar ' + JSON.stringify(r));
  assert.ok(r.sw <= r.cw, 'bar content overflows ' + JSON.stringify(r));
  await s.page.evaluate(() => { const l = document.querySelector('#savedLbl'); l.hidden = false; l.textContent = 'Saved'; });
  const r2 = await s.page.$eval('#savedLbl', (e) => { const q = e.getBoundingClientRect(); return { l: q.left, r: q.right }; });
  assert.ok(r2.l >= 0 && r2.r <= 390, 'the Saved note ' + JSON.stringify(r2));
  const h = await s.page.$eval('#addBtn', (e) => e.getBoundingClientRect().height);
  assert.ok(h >= 39.5);
  await s.page.click('#moreBtn');
  const ah = await s.page.$eval('#acctBtn', (e) => ({ h: e.getBoundingClientRect().height, t: e.innerText.trim(), a: e.getAttribute('aria-label') }));
  assert.ok(ah.h >= 39.5 && ah.t === 'Account' && ah.a === 'Account', 'account button ' + JSON.stringify(ah));
  await s.page.click('#moreBtn');
  await s.page.click('#addBtn');
  assert.ok(await s.page.$eval('#add', (e) => !e.hidden));
  const c = await s.page.$eval('#add', (e) => { const q = e.getBoundingClientRect(); return { l: q.left, r: q.right }; });
  assert.ok(c.l >= 0 && c.r <= 390);
  await s.page.click('#add [data-k=heading]');
  assert.ok((await wrapKids(s)).includes('new-heading'));
  await s.ctx.close();
});

test('no + or menu element is written into the published HTML', async () => {
  const s = await desktop();
  const r = await screenRect(s.page, '[data-b=process]');
  await s.page.mouse.move(r.l + 20, (r.t + r.b) / 2);
  await s.fr.waitForSelector('#sof-ad');
  await s.fr.evaluate(() => document.querySelector('#sof-ad').click());
  await s.fr.waitForSelector('#sof-am');
  await s.fr.click('#sof-am [data-k=text]');
  await s.fr.evaluate(() => SOFframe.select(['process']));
  await s.fr.evaluate(() => document.querySelector('#sof-ad').click()); // leave a menu open too
  await s.page.click('#publish');
  await s.page.locator('.toast a').waitFor();
  const html = s.gh.files['test/services.html'];
  assert.ok(html.includes('data-b="new-text"'), 'the new block is published');
  assert.ok(!/sof-ad|sof-am|sof-ov|sof-tb/.test(html), 'no editor control in the published page');
  await s.ctx.close();
});

test('+ Add is disabled, and says why, on a page with no #info .wrap (Home); it comes back on the next page', async () => {
  const s = await desktop();
  assert.strictEqual(await s.page.$eval('#addBtn', (e) => e.disabled), false);
  const go = async (h) => {
    await s.page.evaluate((x) => { location.hash = x; }, '#' + h);
    await s.page.waitForFunction((x) => SOFshell.page === x && SOFshell.ready, h, { timeout: 8000 });
  };
  await s.page.click('#addBtn');
  assert.ok(await s.page.$eval('#add', (e) => !e.hidden));
  await go('test/index');
  assert.ok(await s.page.$eval('#add', (e) => e.hidden), 'the + Add card stayed open on Home');
  assert.strictEqual(await s.page.$eval('#addBtn', (e) => e.getAttribute('aria-expanded')), 'false');
  const b = await s.page.$eval('#addBtn', (e) => ({ d: e.disabled, t: e.title }));
  assert.ok(b.d, '+ Add is still enabled on Home');
  assert.match(b.t, /Nothing can be added on this page/);
  await go('test/services');
  assert.deepStrictEqual(await s.page.$eval('#addBtn', (e) => ({ d: e.disabled, t: e.title })), { d: false, t: 'Add a block' });
  await s.ctx.close();
});

test('phone: the frame\'s + menu and a shell card are never open together', async () => {
  const s = await phone();
  await s.fr.evaluate(() => SOFframe.select(['process']));
  await s.fr.waitForSelector('#sof-ad');
  await s.fr.evaluate(() => document.querySelector('#sof-ad').click());
  await s.fr.waitForSelector('#sof-am');
  await s.page.click('#addBtn');
  assert.ok(await s.page.$eval('#add', (e) => !e.hidden), 'the + Add sheet did not open');
  await s.fr.waitForFunction(() => !document.querySelector('#sof-am'));
  await s.fr.waitForSelector('#sof-ad');
  await s.fr.evaluate(() => document.querySelector('#sof-ad').click());
  await s.fr.waitForSelector('#sof-am');
  assert.ok(await s.page.$eval('#add', (e) => e.hidden), 'the + Add sheet stayed open under the frame\'s menu');
  assert.strictEqual(await s.page.$eval('#addBtn', (e) => e.getAttribute('aria-expanded')), 'false');
  await s.ctx.close();
});
