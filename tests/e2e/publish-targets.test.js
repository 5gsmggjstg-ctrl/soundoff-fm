'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { serve, browser, mockGitHub, menuItem } = require('../helpers.js');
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
  const gh = await mockGitHub(page, files, { testOnly: opts.testOnly });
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

const promote = async (s) => { await s.page.click('#publishX'); await s.page.locator('#pubGo', { hasText: 'Promote' }).click(); };

test('test page: Promote to live asks first, publishes unsaved edits to test, then makes live the same; test button comes first', async () => {
  const s = await open('test/services', both);
  const order = await s.page.evaluate(() => [...document.querySelector('header.top .acts').children].map((e) => e.id).filter((i) => /^publish/.test(i)));
  assert.deepStrictEqual(order, ['publish', 'publishX']);
  assert.strictEqual(await s.page.evaluate(() => document.querySelector('#publishX').textContent), 'Promote to liveGo live');
  await edit(s);
  await s.page.click('#publishX');
  assert.match(await s.page.locator('#pubMsg').textContent(), /Promote to live\?.*latest edits/);
  await s.page.click('#pubCancel');
  assert.strictEqual(s.gh.commits.length, 0);
  await promote(s);
  await toast(s).filter({ hasText: 'Promoted to live' }).waitFor();
  assert.strictEqual(s.gh.commits.length, 2);
  assert.deepStrictEqual(Object.keys(s.gh.commits[0].files).sort(), ['test/design/services.css', 'test/design/services.json', 'test/services.html']);
  assert.deepStrictEqual(Object.keys(s.gh.commits[1].files).sort(), ['design/services.css', 'design/services.json', 'services.html']);
  assert.ok(s.gh.files['services.html'].includes('Edited headline.') && s.gh.files['test/services.html'].includes('Edited headline.'));
  assert.strictEqual(s.gh.commits[1].message, 'Promote test/services to live from the art-board editor');
  await s.page.waitForFunction(() => document.querySelector('#pubDot').hidden && document.querySelector('#pubXDot').hidden);
  await s.ctx.close();
});

test('Promote from a test page that differs from live: the dot shows on open; live becomes the test page (body and design), keeps its head', async () => {
  const live = read('services.html');
  const testHtml = read('test/services.html').replace(/<p data-b="a-sound-identity-for"[\s\S]*?<\/p>/, '');
  const PM = { v: 1, fmt: { setlists: { al: 'right' } } };
  const s = await open('test/services', { files: Object.assign({}, repo(''), repo('test/'), {
    'test/services.html': testHtml, 'test/design/services.json': M.stringify(PM), 'test/design/services.css': M.pageCSS(PM, () => 'heading'),
  }), wait: '[data-b=process]' });
  await s.page.waitForFunction(() => !document.querySelector('#pubXDot').hidden); // published to test earlier, not yet live
  assert.strictEqual(await s.page.getAttribute('#publishX', 'title'), 'Live is behind test. Promote to make live the same as this test page');
  const grey = await s.page.$eval('#pubXDot', (e) => getComputedStyle(e).backgroundColor); // muted grey: equal channels, not the yellow of #pubDot
  const [r, g, b] = grey.match(/\d+/g).map(Number);
  assert.ok(r === g && g === b && r > 60 && r < 200, 'Promote dot is grey, got ' + grey);
  assert.strictEqual(await s.page.$eval('#pubDot', (e) => getComputedStyle(e).backgroundColor), 'rgb(255, 212, 0)');
  assert.strictEqual(await dirty(s), false);
  await promote(s); // no edits this session: still copies what the test page shows
  await toast(s).filter({ hasText: 'Promoted to live' }).waitFor();
  const body = (t) => /<body\b[^>]*>([\s\S]*)<\/body>/.exec(t)[1];
  const head = (t) => t.slice(0, t.indexOf('<body'));
  assert.strictEqual(s.gh.commits.length, 1);
  assert.strictEqual(body(s.gh.files['services.html']), body(testHtml).replace(/href="\/test\//g, 'href="/')); // test links become live links
  assert.strictEqual(head(s.gh.files['services.html']), head(live));
  assert.strictEqual(s.gh.files['design/services.json'], M.stringify(PM));
  await s.page.waitForFunction(() => document.querySelector('#pubXDot').hidden);
  await s.ctx.close();
});

test('Promote turns the test page links (/test/...) into live links; the test page keeps them', async () => {
  const testHtml = read('test/services.html').replace(/(<p data-b="a-sound-identity-for"[^>]*>)/, '$1<a href="/test/flyers">flyers</a> ');
  const s = await open('test/services', { files: Object.assign({}, repo(''), repo('test/'), { 'test/services.html': testHtml }) });
  await promote(s);
  await toast(s).filter({ hasText: 'Promoted to live' }).waitFor();
  const live = s.gh.files['services.html'];
  assert.ok(live.includes('<a href="/flyers">flyers</a>'));
  assert.ok(!live.includes('href="/test/'), 'a /test/ link reached live');
  assert.strictEqual(s.gh.files['test/services.html'], testHtml);
  await s.ctx.close();
});

test('French pages stay on test: they open in the editor, publish under test/fr/, and have no Promote', async () => {
  const fr = read('test/fr/services.html');
  const s = await open('test/fr/services', { files: Object.assign({}, repo('test/'), {
    'test/fr/services.html': fr, 'test/design/fr/services.css': HEADER,
  }) });
  assert.strictEqual(await s.page.evaluate(() => document.querySelector('#publishX').hidden), true);
  const FP = 'a-sound-identity-for-copy';
  await drag(s, FP, 60, 40);
  await setText(s, FP, '<span class="accent">Edited headline.</span> de l’ouverture à la fermeture.');
  await s.page.click('#publish');
  await toast(s).locator('a').waitFor();
  assert.deepStrictEqual(Object.keys(s.gh.commits[0].files).sort(), ['test/design/fr/services.css', 'test/design/fr/services.json', 'test/fr/services.html']);
  assert.ok(s.gh.files['test/fr/services.html'].includes('Edited headline.'));
  assert.ok(s.gh.files['test/fr/services.html'].includes('<html lang="fr-CA">'));
  assert.ok(!Object.keys(s.gh.files).some((k) => /^(fr\/|design\/fr\/)/.test(k)), 'nothing French reached live');
  assert.ok(await s.page.evaluate(() => [...document.querySelectorAll('#pages a')].some((a) => a.getAttribute('href') === '#test/fr/services')));
  await s.ctx.close();
});

test('the editor edits only test: a live page opens its test twin and the page list holds only test pages', async () => {
  const b = await browser();
  const ctx = await b.newContext({ viewport: { width: 1600, height: 1100 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('sof-edit-token', 'tok'); } catch (e) { /* ignore */ } });
  const page = await ctx.newPage();
  const gh = await mockGitHub(page, both.files, { testOnly: true });
  await page.goto(srv.url + '/edit/#services');
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  assert.strictEqual(await page.evaluate(() => location.hash), '#test/services');
  assert.ok(page.frames().some((f) => f.url().endsWith('/test/services')));
  await page.evaluate(() => { location.hash = ''; });
  await page.locator('#pages a').first().waitFor();
  const links = await page.evaluate(() => [...document.querySelectorAll('#pages a')].map((a) => a.getAttribute('href')));
  assert.deepStrictEqual(links, ['#test/index', '#test/services', '#test/info', '#test/flyers', '#test/fr/index', '#test/fr/services', '#test/fr/info', '#test/fr/flyers']);
  assert.strictEqual(gh.commits.length, 0);
  await ctx.close();
});

test('Versions lists every saved version; Restore puts an older one back on test only', async () => {
  const s = await open('test/services', both);
  await edit(s);
  await s.page.click('#publish');
  await toast(s).filter({ hasText: /^Published(?! to)/ }).locator('a').waitFor();
  const edited = s.gh.files['test/services.html'];
  assert.ok(edited.includes('Edited headline.'));
  await menuItem(s.page, '#verBtn');
  await s.page.locator('#verList li .btn').nth(1).waitFor();
  const rows = await s.page.evaluate(() => [...document.querySelectorAll('#verList li')].map((l) => [l.querySelector('small').textContent, l.querySelector('.btn').textContent]));
  assert.deepStrictEqual(rows, [['Edit test/services from the art-board editor', 'Current'], ['initial', 'Restore']]);
  await s.page.locator('#verList li .btn').nth(1).click();
  assert.match(await s.page.locator('#pubMsg').textContent(), /Live changes only when you Promote/);
  await s.page.locator('#pubGo', { hasText: 'Restore' }).click();
  await toast(s).filter({ hasText: 'Restored' }).waitFor();
  assert.strictEqual(s.gh.commits.length, 2);
  assert.strictEqual(s.gh.files['test/services.html'], s.original['test/services.html']);
  assert.strictEqual(s.gh.files['services.html'], s.original['services.html']);
  assert.match(s.gh.commits[1].message, /^Restore test\/services to [0-9a-f]{7} from the art-board editor$/);
  await s.page.waitForFunction(() => SOFshell.ready && !document.querySelector('#fr').contentDocument.body.innerHTML.includes('Edited headline.'));
  await s.page.click('#verLive');
  await s.page.locator('#verList li .btn').first().waitFor();
  assert.strictEqual(await s.page.locator('#verList li').count(), 1); // live: only its first version
  await s.ctx.close();
});
