'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { serve, browser, mockGitHub } = require('../helpers.js');
const M = require('../../edit/lib/model.js');

const ROOT = require('../helpers').SITE;
let srv;
test.before(async () => { srv = await serve(ROOT); });
test.after(async () => { await srv.close(); });

const P = 'a-sound-identity-for';
const HEADER = '/* written by the soundOFF editor */\n';
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const repo = (pre) => ({
  [pre + 'services.html']: read(pre + 'services.html'), [pre + 'info.html']: read(pre + 'info.html'),
  [pre + 'design/services.css']: HEADER, [pre + 'design/site.css']: HEADER, [pre + 'design/site.json']: '{"v":1}\n',
});
/* Design files already on main, as a real earlier publish would have left them */
const PAGE_MODEL = { v: 1, desktop: { 'step-live': { x: 5, y: 30, w: 40 } }, phone: { 'step-live': { y: 10 } } };
const SITE_MODEL = { v: 1, styles: { desktop: { heading: 33 } }, ix: { hoverMs: 200, fadeMs: 500 } };
const withDesign = (pre) => ({
  [pre + 'design/services.json']: M.stringify(PAGE_MODEL), [pre + 'design/services.css']: M.pageCSS(PAGE_MODEL, () => 'heading'),
  [pre + 'design/site.json']: M.stringify(SITE_MODEL), [pre + 'design/site.css']: M.siteCSS(SITE_MODEL),
});
async function open(page0, opts) {
  opts = opts || {};
  if (opts.allDown) opts.offline = true;
  const pre = page0.indexOf('test/') === 0 ? 'test/' : '';
  const b = await browser();
  const ctx = await b.newContext({ viewport: { width: 1600, height: 1100 } });
  if (opts.token !== false) await ctx.addInitScript(() => { try { localStorage.setItem('sof-edit-token', 'tok'); } catch (e) { /* ignore */ } });
  const page = await ctx.newPage();
  const files = Object.assign(repo(pre), opts.design ? withDesign(pre) : {}, opts.files || {});
  const gh = await mockGitHub(page, files);
  const original = Object.assign({}, files);
  const down = (r) => r.abort(); // GitHub unreachable while the page opens
  if (opts.offline) await page.route('https://api.github.com/**', down);
  if (opts.allDown) await page.route('**/design/**', down); // ... and so is this site's copy of the design files
  await page.goto(srv.url + '/edit/#' + page0);
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  const fr = page.frames().find((f) => f.url().endsWith(page0 === 'index' ? '/' : '/' + page0));
  await fr.waitForFunction((w) => window.SOFframe && window.SOFframe.history && document.querySelector(w), opts.wait || '[data-b=process]');
  await page.waitForFunction(() => SOFshell.draftsReady, null, { timeout: 8000 });
  await page.evaluate(() => SOFshell.pinch(1, 640, 400));
  if (opts.offline) await page.unroute('https://api.github.com/**', down);
  if (opts.allDown) await page.unroute('**/design/**', down);
  return { ctx, page, fr, gh, original, pre };
}
const html = (s) => s.pre + 'services.html';
async function toScreen(s, x, y) {
  const o = await s.page.evaluate(() => { const r = document.querySelector('#fr').getBoundingClientRect(); return { l: r.left, t: r.top, z: SOFshell.zoom }; });
  return { x: o.l + x * o.z, y: o.t + y * o.z };
}
async function drag(s, id, dx, dy) {
  const r = await s.fr.evaluate((id) => {
    const el = document.querySelector('[data-b="' + id + '"]'); el.scrollIntoView({ block: 'center' });
    const b = el.getBoundingClientRect(); return { x: b.left + Math.min(b.width, 200) / 2, y: b.top + b.height / 2 };
  }, id);
  const c = await toScreen(s, r.x, r.y);
  await s.page.mouse.move(c.x, c.y); await s.page.mouse.down();
  await s.page.mouse.move(c.x + dx, c.y + dy, { steps: 8 }); await s.page.mouse.up();
}
const setText = (s, id, h) => s.fr.evaluate(([id, h]) => { SOFframe.ui.setText(id, h); if (SOFframe.history) SOFframe.history.commit(); }, [id, h]);
const toast = (s) => s.page.locator('#toast');
const dirty = (s) => s.page.evaluate(() => !document.querySelector('#pubDot').hidden);
async function edit(s) {
  await drag(s, P, 60, 40);
  await setText(s, P, '<span class="accent">Edited headline.</span> Music open to close.');
}

const xDirty = (s) => s.page.evaluate(() => !document.querySelector('#pubXDot').hidden);
const both = { files: Object.assign({}, repo(''), repo('test/')) };

test('live page: Publish test writes only the test copy, with the same edit; both dots track their own target', async () => {
  const s = await open('services', both);
  assert.strictEqual(await s.page.evaluate(() => document.querySelector('#publish').textContent), 'Publish liveLive');
  assert.strictEqual(await s.page.evaluate(() => document.querySelector('#publishX').textContent), 'Publish testTest');
  assert.strictEqual(await xDirty(s), false);
  await edit(s);
  assert.strictEqual(await dirty(s), true); assert.strictEqual(await xDirty(s), true);
  await s.page.click('#publishX');
  await toast(s).filter({ hasText: 'Published to the test pages' }).waitFor();
  assert.strictEqual(s.gh.commits.length, 1);
  assert.deepStrictEqual(Object.keys(s.gh.commits[0].files).sort(), ['test/design/services.css', 'test/design/services.json', 'test/services.html']);
  assert.ok(s.gh.files['test/services.html'].includes('Edited headline.'));
  assert.strictEqual(s.gh.files['services.html'], s.original['services.html']);
  assert.strictEqual(await xDirty(s), false); assert.strictEqual(await dirty(s), true); // live still waits
  await s.page.click('#publish');
  await toast(s).filter({ hasText: /^Published(?! to)/ }).locator('a').waitFor();
  assert.strictEqual(s.gh.commits.length, 2);
  assert.ok(s.gh.files['services.html'].includes('Edited headline.'));
  await s.page.waitForFunction(() => document.querySelector('#pubDot').hidden);
  await s.ctx.close();
});

test('test page: Publish live sends its edit to the live page; live button comes first', async () => {
  const s = await open('test/services', both);
  const order = await s.page.evaluate(() => [...document.querySelector('.tr').children].map((e) => e.id).filter((i) => /^publish/.test(i)));
  assert.deepStrictEqual(order, ['publishX', 'publish']);
  await edit(s);
  await s.page.click('#publishX');
  await toast(s).filter({ hasText: 'Published to the live site' }).waitFor();
  assert.deepStrictEqual(Object.keys(s.gh.commits[0].files).sort(), ['design/services.css', 'design/services.json', 'services.html']);
  assert.ok(s.gh.files['services.html'].includes('Edited headline.'));
  assert.strictEqual(s.gh.files['test/services.html'], s.original['test/services.html']);
  assert.strictEqual(await dirty(s), true);
  await s.ctx.close();
});

test('Publish live from a test page that differs from live: live becomes the test page as shown (body and design), live keeps its head', async () => {
  const live = read('services.html');
  const testHtml = read('test/services.html').replace(/<p data-b="a-sound-identity-for"[\s\S]*?<\/p>/, '');
  const PM = { v: 1, fmt: { setlists: { al: 'right' } } };
  const s = await open('test/services', { files: Object.assign({}, repo(''), repo('test/'), {
    'test/services.html': testHtml, 'test/design/services.json': M.stringify(PM), 'test/design/services.css': M.pageCSS(PM, () => 'heading'),
  }), wait: '[data-b=process]' });
  await s.page.click('#publishX'); // no edits this session: still copies what the test page shows
  await toast(s).filter({ hasText: 'Published to the live site' }).waitFor();
  const body = (t) => /<body\b[^>]*>([\s\S]*)<\/body>/.exec(t)[1];
  const head = (t) => t.slice(0, t.indexOf('<body'));
  assert.strictEqual(body(s.gh.files['services.html']), body(testHtml));
  assert.strictEqual(head(s.gh.files['services.html']), head(live));
  assert.strictEqual(s.gh.files['design/services.json'], M.stringify(PM));
  assert.strictEqual(s.gh.commits[0].message, 'Copy test/services to services from the art-board editor');
  await s.ctx.close();
});
