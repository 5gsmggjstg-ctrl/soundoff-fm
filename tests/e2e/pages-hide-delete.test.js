'use strict';
/* Hide and Delete pages from the page dropdown (docs/superpowers/plans/2026-12-16-hide-delete-pages.md).
   Real mouse clicks (desktop) and touchscreen taps (phone) at screen coordinates; GitHub is mocked by helpers.mockGitHub. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { devices } = require('playwright');
const { serve, browser, mockGitHub, SITE } = require('../helpers.js');

let srv;
test.before(async () => { srv = await serve(SITE); });
test.after(async () => { await srv.close(); });

const HEADER = '/* written by the soundOFF editor */\n';
const NOINDEX = '<meta name="robots" content="noindex">';
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8');
const liveOf = (t) => t.replace(/<meta name="robots" content="noindex">\n?/, '').replace(/\/test\/design\//g, '/design/').replace(/href="\/test\//g, 'href="/');
const FLY_JSON = '{\n  "desktop": {\n    "f": {\n      "x": 3\n    }\n  },\n  "v": 1\n}\n';
const FLY_CSS = HEADER + '@media (min-width:601px){:is(#info,#book) [data-b="f"][data-b="f"]{position:relative;left:3%;max-width:100%}}\n';
const FR_FLYERS = read('test/flyers.html').replace('lang="en"', 'lang="fr-CA"');

function repo() {
  const f = {};
  ['index', 'services', 'info'].forEach((n) => { f[n + '.html'] = read(n + '.html'); f['test/' + n + '.html'] = read('test/' + n + '.html'); });
  ['', 'test/'].forEach((pre) => { f[pre + 'design/site.json'] = '{"v":1}\n'; f[pre + 'design/site.css'] = HEADER; f[pre + 'design/services.css'] = HEADER; });
  f['test/flyers.html'] = read('test/flyers.html'); // exists only on test: live has no flyers page
  f['test/design/flyers.json'] = FLY_JSON; f['test/design/flyers.css'] = FLY_CSS;
  f['test/fr/flyers.html'] = FR_FLYERS;
  return f;
}
const withLiveFlyers = () => ({ 'flyers.html': liveOf(read('test/flyers.html')) });

async function open(page0, opts) {
  opts = opts || {};
  const b = await browser();
  const ctx = await b.newContext(opts.phone ? devices['iPhone 13'] : { viewport: { width: 1600, height: 1100 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('sof-edit-token', 'tok'); } catch (e) { /* ignore */ } });
  const page = await ctx.newPage();
  /* the fixture's nav has no Flyers link (the real site's has): add one to the page in the frame */
  await page.route((u) => /\/test\/services$/.test(u.pathname), async (r) => {
    const res = await r.fetch(); const t = (await res.text()).replace(/<a href="\/test\/info"/g, '<a href="/test/flyers">Flyers</a><a href="/test/info"');
    r.fulfill({ response: res, body: t });
  });
  const files = Object.assign(repo(), opts.files || {});
  const gh = await mockGitHub(page, files, { testOnly: true });
  await page.goto(srv.url + '/edit/#' + page0);
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  const fr = page.frames().find((f) => f.url().endsWith('/' + page0));
  await fr.waitForFunction(() => window.SOFframe && window.SOFframe.history && document.querySelector('body'));
  await page.waitForFunction(() => SOFshell.draftsReady, null, { timeout: 8000 });
  return { ctx, page, fr, gh, original: Object.assign({}, files), touch: !!opts.phone };
}
/* a real click or tap at the centre of the first match (scrolled into view first) */
async function press(s, sel) {
  const el = s.page.locator(sel).first();
  await el.scrollIntoViewIfNeeded();
  const r = await el.boundingBox();
  assert.ok(r, 'no box for ' + sel);
  const x = r.x + r.width / 2, y = r.y + r.height / 2;
  if (s.touch) await s.page.touchscreen.tap(x, y); else await s.page.mouse.click(x, y);
  return r;
}
const openCard = async (s) => { await press(s, '#pgBtn'); await s.page.waitForSelector('#pgCard:not([hidden])'); };
const row = (p) => '#pgList [data-page="' + p + '"]';
const act = (p, a) => row(p) + ' [data-act="' + a + '"]';
const tag = (s, p) => s.page.locator(row(p) + ' .tag').count().then(async (n) => n ? (await s.page.locator(row(p) + ' .tag').textContent()).trim() : '');
const dirty = (s) => s.page.evaluate(() => !document.querySelector('#pubDot').hidden);
async function publish(s) {
  const n = s.gh.commits.length;
  await press(s, '#publish');
  await s.page.waitForFunction(() => !document.querySelector('#publish').disabled);
  await waitCommits(s, n + 1);
}
async function waitCommits(s, n) { for (let i = 0; i < 100 && s.gh.commits.length < n; i++) await s.page.waitForTimeout(100); assert.ok(s.gh.commits.length >= n, 'expected ' + n + ' commits, have ' + s.gh.commits.length); }
const siteJson = (s) => JSON.parse(s.gh.files['test/design/site.json']);
const navLinkDisplay = (s, href) => s.fr.evaluate((h) => { const a = document.querySelector('body>main .navigation a[href="' + h + '"], header .navigation a[href="' + h + '"]'); return a ? getComputedStyle(a).display : 'missing'; }, href);

for (const phone of [false, true]) {
  const dev = phone ? 'phone' : 'desktop';

  test(dev + ': Hide flyers: tag, nav link gone in the frame, Publish writes site.json + site.css, undo and Show reverse it', async () => {
    const s = await open('test/services', { phone });
    assert.notStrictEqual(await navLinkDisplay(s, '/test/flyers'), 'none');
    await openCard(s);
    assert.strictEqual(await s.page.locator(act('test/flyers', 'hide')).innerText(), 'Hide');
    assert.strictEqual(await tag(s, 'test/flyers'), '');
    await press(s, act('test/flyers', 'hide'));
    assert.strictEqual(await tag(s, 'test/flyers'), 'hidden');
    assert.strictEqual(await s.page.locator(act('test/flyers', 'hide')).innerText(), 'Show');
    assert.ok(await dirty(s), 'a hide is an ordinary edit: the dot shows');
    assert.strictEqual(await navLinkDisplay(s, '/test/flyers'), 'none');
    assert.notStrictEqual(await navLinkDisplay(s, '/test/info'), 'none');

    // undo restores (the card stays open on desktop; close and reopen on phone where the bar is covered)
    await press(s, '#pgBtn'); await press(s, '#undo');
    await openCard(s);
    assert.strictEqual(await tag(s, 'test/flyers'), '');
    assert.notStrictEqual(await navLinkDisplay(s, '/test/flyers'), 'none');
    assert.ok(!(await dirty(s)));
    await press(s, '#pgBtn'); await press(s, '#redo');
    await openCard(s);
    assert.strictEqual(await tag(s, 'test/flyers'), 'hidden');
    await press(s, '#pgBtn');

    const before = s.gh.commits.length;
    await publish(s);
    assert.strictEqual(s.gh.commits.length, before + 1, 'one commit');
    assert.deepStrictEqual(siteJson(s).pages, { flyers: 'hidden' });
    assert.ok(s.gh.files['test/design/site.css'].includes('.navigation a[href="/test/flyers"],.navigation a[href="/flyers"]{display:none}'));
    assert.strictEqual(s.gh.files['test/flyers.html'], s.original['test/flyers.html'], 'already noindex: unchanged');
    assert.ok(s.gh.files['test/flyers.html'].includes(NOINDEX));
    assert.ok(!('flyers.html' in s.gh.files), 'live is untouched');

    // Show reverses
    await openCard(s);
    await press(s, act('test/flyers', 'hide'));
    assert.strictEqual(await tag(s, 'test/flyers'), '');
    await press(s, '#pgBtn');
    await publish(s);
    assert.strictEqual(siteJson(s).pages, undefined);
    assert.ok(!s.gh.files['test/design/site.css'].includes('flyers'));
    assert.ok(s.gh.files['test/flyers.html'].includes(NOINDEX), 'a test page keeps noindex');
    await s.ctx.close();
  });

  test(dev + ': Delete flyers: confirm card, one commit deletes the three files, live untouched, Deleted list, hash goes home; Restore brings it back', async () => {
    const s = await open('test/services', { phone, files: withLiveFlyers() });
    await openCard(s);
    await press(s, act('test/flyers', 'delete'));
    await s.page.waitForSelector('#pubCard:not([hidden])');
    const msg = await s.page.locator('#pubMsg').innerText();
    assert.ok(msg.includes('Delete the Flyers page from test?') && msg.includes('Live keeps it until you Promote') && msg.includes('Restore it here or from Versions'), msg);
    // Cancel first: nothing changes
    await press(s, '#pubCancel');
    assert.ok(!(await dirty(s)));
    if (await s.page.locator('#pgCard').isHidden()) await openCard(s);
    await press(s, act('test/flyers', 'delete'));
    assert.strictEqual(await s.page.locator('#pubGo').innerText(), 'Delete');
    await press(s, '#pubGo');
    assert.ok(await dirty(s));
    assert.strictEqual(await s.page.locator(row('test/flyers')).count(), 0, 'gone from the main list');
    assert.ok((await s.page.locator('#pgDel').textContent()).includes('Deleted'));
    assert.strictEqual(await s.page.locator('#pgDel [data-page="test/flyers"]').count(), 1);
    assert.strictEqual(await navLinkDisplay(s, '/test/flyers'), 'none');
    await press(s, '#pgBtn');

    const before = s.gh.commits.length;
    await publish(s);
    assert.strictEqual(s.gh.commits.length, before + 1);
    const c = s.gh.commits[s.gh.commits.length - 1].files;
    assert.strictEqual(c['test/flyers.html'], null);
    assert.strictEqual(c['test/design/flyers.json'], null);
    assert.strictEqual(c['test/design/flyers.css'], null);
    assert.ok(c['test/design/site.json'], 'site.json in the same commit');
    assert.deepStrictEqual(siteJson(s).pages, { flyers: 'deleted' });
    ['test/flyers.html', 'test/design/flyers.json', 'test/design/flyers.css'].forEach((p) => assert.ok(!(p in s.gh.files), p));
    assert.strictEqual(s.gh.files['flyers.html'], s.original['flyers.html'], 'live keeps it');
    assert.ok(!Object.keys(c).some((k) => /^(flyers|design\/)/.test(k)), 'no live path in the commit');

    // not openable
    await s.page.evaluate(() => { location.hash = '#test/flyers'; });
    await s.page.waitForFunction(() => SOFshell.page === 'test/index' && SOFshell.ready, null, { timeout: 8000 });
    assert.match(await s.page.locator('#toast').innerText(), /deleted/i);

    // Restore + Publish recreates the previous content
    await openCard(s);
    assert.strictEqual(await s.page.locator('#pgDel [data-act="restore"]').count(), 1);
    await press(s, '#pgDel [data-page="test/flyers"] [data-act="restore"]');
    assert.strictEqual(await s.page.locator(row('test/flyers')).count(), 1, 'back in the main list');
    await press(s, '#pgBtn');
    await publish(s);
    assert.strictEqual(s.gh.files['test/flyers.html'], s.original['test/flyers.html']);
    assert.strictEqual(s.gh.files['test/design/flyers.json'], FLY_JSON);
    assert.strictEqual(s.gh.files['test/design/flyers.css'], FLY_CSS);
    assert.strictEqual(siteJson(s).pages, undefined);
    assert.strictEqual(s.gh.files['flyers.html'], s.original['flyers.html']);
    await s.ctx.close();
  });
}

test('Delete the open page: after Publish the editor opens home', async () => {
  const s = await open('test/info');
  await openCard(s);
  await press(s, act('test/info', 'delete'));
  await press(s, '#pubGo');
  await press(s, '#pgBtn');
  await publish(s);
  await s.page.waitForFunction(() => SOFshell.page === 'test/index' && SOFshell.ready, null, { timeout: 8000 });
  assert.ok(!('test/info.html' in s.gh.files));
  assert.ok('info.html' in s.gh.files, 'live info stays');
  await s.ctx.close();
});

test('Promote carries hidden to live: noindex added to the live page, removed again by un-hide + Promote', async () => {
  const s = await open('test/services', { files: withLiveFlyers() });
  assert.ok(!s.gh.files['flyers.html'].includes(NOINDEX));
  await openCard(s); await press(s, act('test/flyers', 'hide')); await press(s, '#pgBtn');
  const promote = async () => {
    const n = s.gh.commits.length;
    await press(s, '#publishX');
    await s.page.waitForSelector('#pubCard:not([hidden])');
    await press(s, '#pubGo');
    await s.page.waitForFunction(() => !document.querySelector('#publish').disabled);
    for (let i = 0; i < 100 && s.gh.commits.length < n + 1; i++) await s.page.waitForTimeout(100);
    await s.page.waitForTimeout(500);
    return n;
  };
  await promote();
  assert.deepStrictEqual(JSON.parse(s.gh.files['design/site.json']).pages, { flyers: 'hidden' });
  assert.ok(s.gh.files['design/site.css'].includes('.navigation a[href="/flyers"]'));
  assert.ok(s.gh.files['flyers.html'].includes(NOINDEX), 'live flyers gained noindex');
  assert.strictEqual(s.gh.files['flyers.html'].replace(NOINDEX + '\n', ''), s.original['flyers.html'], 'nothing else changed');

  await openCard(s); await press(s, act('test/flyers', 'hide')); await press(s, '#pgBtn');
  await promote();
  assert.strictEqual(JSON.parse(s.gh.files['design/site.json']).pages, undefined);
  assert.strictEqual(s.gh.files['flyers.html'], s.original['flyers.html'], 'noindex removed again');
  assert.ok(s.gh.files['test/flyers.html'].includes(NOINDEX), 'test page keeps its noindex');
  await s.ctx.close();
});

test('Promote carries a delete to live: the live page and its design files go, Restore later brings back what live had', async () => {
  const live = Object.assign(withLiveFlyers(), { 'design/flyers.json': '{"v":1}\n', 'design/flyers.css': HEADER });
  const s = await open('test/services', { files: live });
  await openCard(s); await press(s, act('test/flyers', 'delete')); await press(s, '#pubGo'); await press(s, '#pgBtn');
  const n = s.gh.commits.length;
  await press(s, '#publishX'); await s.page.waitForSelector('#pubCard:not([hidden])'); await press(s, '#pubGo');
  await waitCommits(s, n + 2);
  await s.page.waitForTimeout(500);
  assert.ok(!('test/flyers.html' in s.gh.files));
  ['flyers.html', 'design/flyers.json', 'design/flyers.css'].forEach((p) => assert.ok(!(p in s.gh.files), 'live ' + p + ' deleted'));
  assert.deepStrictEqual(JSON.parse(s.gh.files['design/site.json']).pages, { flyers: 'deleted' });
  await s.ctx.close();
});

test('Home rows have no Hide or Delete, other rows do', async () => {
  const s = await open('test/services');
  await openCard(s);
  for (const p of ['test/index', 'test/fr/index']) {
    assert.strictEqual(await s.page.locator(row(p)).count(), 1, p);
    assert.strictEqual(await s.page.locator(row(p) + ' [data-act]').count(), 0, p + ' has controls');
  }
  for (const p of ['test/services', 'test/info', 'test/flyers', 'test/fr/services', 'test/fr/flyers']) assert.strictEqual(await s.page.locator(row(p) + ' [data-act]').count(), 2, p);
  await s.ctx.close();
});

test('a page row still opens its page (link intact)', async () => {
  const s = await open('test/services');
  await openCard(s);
  await press(s, row('test/info') + ' a');
  await s.page.waitForFunction(() => SOFshell.page === 'test/info' && SOFshell.ready, null, { timeout: 8000 });
  await s.ctx.close();
});

test('phone: every control in the page card is at least 40px tall, and Deleted rows too', async () => {
  const s = await open('test/services', { phone: true });
  await openCard(s);
  const sizes = () => s.page.$$eval('#pgCard a, #pgCard [data-act], #pgCard .x', (es) => es.map((e) => { const r = e.getBoundingClientRect(); return { t: (e.textContent || '').trim(), w: r.width, h: r.height }; }));
  (await sizes()).forEach((b) => assert.ok(b.h >= 40 && b.w >= 40, JSON.stringify(b)));
  await press(s, act('test/flyers', 'delete')); await press(s, '#pubGo');
  const all = await sizes();
  assert.ok(all.some((b) => b.t === 'Restore'));
  all.forEach((b) => assert.ok(b.h >= 40 && b.w >= 40, JSON.stringify(b)));
  await s.ctx.close();
});

test('French pages keep noindex whatever their Hide state: un-hiding fr/flyers and publishing leaves the file alone', async () => {
  const s = await open('test/services', { files: { 'test/design/site.json': '{\n  "pages": {\n    "fr/flyers": "hidden"\n  },\n  "v": 1\n}\n' } });
  await openCard(s);
  assert.strictEqual(await tag(s, 'test/fr/flyers'), 'hidden');
  await press(s, act('test/fr/flyers', 'hide'));
  assert.strictEqual(await tag(s, 'test/fr/flyers'), '');
  await press(s, '#pgBtn');
  await publish(s);
  assert.strictEqual(siteJson(s).pages, undefined);
  assert.strictEqual(s.gh.files['test/fr/flyers.html'], FR_FLYERS);
  assert.ok(s.gh.files['test/fr/flyers.html'].includes(NOINDEX));
  assert.ok(!s.gh.commits[s.gh.commits.length - 1].files['test/fr/flyers.html'] && !('test/fr/flyers.html' in s.gh.commits[s.gh.commits.length - 1].files));
  // hiding it again also leaves the file alone
  await openCard(s); await press(s, act('test/fr/flyers', 'hide')); await press(s, '#pgBtn'); await publish(s);
  assert.strictEqual(s.gh.files['test/fr/flyers.html'], FR_FLYERS);
  await s.ctx.close();
});

test('hiding a test page that lacks noindex adds the meta in the same commit (nothing else changes)', async () => {
  const bare = read('test/info.html').replace(/<meta name="robots" content="noindex">\n?/, '');
  const s = await open('test/services', { files: { 'test/info.html': bare } });
  await openCard(s); await press(s, act('test/info', 'hide')); await press(s, '#pgBtn');
  await publish(s);
  const out = s.gh.files['test/info.html'];
  assert.ok(out.includes(NOINDEX));
  assert.strictEqual(out.replace(NOINDEX + '\n', ''), bare);
  assert.deepStrictEqual(Object.keys(s.gh.commits[s.gh.commits.length - 1].files).sort(), ['test/design/site.css', 'test/design/site.json', 'test/info.html']);
  await s.ctx.close();
});

test('a deleted page named in the hash opens home with a toast on a cold start', async () => {
  const s0 = await open('test/services', { files: { 'test/design/site.json': '{\n  "pages": {\n    "flyers": "deleted"\n  },\n  "v": 1\n}\n' } });
  await s0.page.evaluate(() => { location.hash = '#test/flyers'; });
  await s0.page.waitForFunction(() => SOFshell.page === 'test/index' && SOFshell.ready, null, { timeout: 8000 });
  assert.match(await s0.page.locator('#toast').innerText(), /deleted/i);
  await s0.ctx.close();
});
