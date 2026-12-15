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

test('no edits: Publish makes no commit and leaves every file as it was', async () => {
  const s = await open('services');
  assert.strictEqual(await dirty(s), false);
  await s.page.click('#publish');
  await toast(s).filter({ hasText: 'Nothing to publish' }).waitFor();
  assert.strictEqual(s.gh.commits.length, 0);
  assert.deepStrictEqual(s.gh.files, s.original);
  await s.ctx.close();
});

test('a move and a text edit: one commit with services.html, design/services.json and .css; HTML changes only in the edited block', async () => {
  const s = await open('services');
  await edit(s);
  assert.strictEqual(await dirty(s), true);
  await s.page.click('#publish');
  await toast(s).locator('a').waitFor();
  assert.strictEqual(s.gh.commits.length, 1);
  const c = s.gh.commits[0];
  assert.strictEqual(c.message, 'Edit services from the art-board editor');
  assert.deepStrictEqual(Object.keys(c.files).sort(), ['design/services.css', 'design/services.json', 'services.html']);
  const a = s.original['services.html'].split('\n'), b = s.gh.files['services.html'].split('\n');
  assert.strictEqual(a.length, b.length);
  const diff = a.map((l, i) => i).filter((i) => a[i] !== b[i]);
  assert.strictEqual(diff.length, 1);
  assert.ok(a[diff[0]].includes('data-b="' + P + '"') && b[diff[0]].includes('Edited headline.'));
  const pj = JSON.parse(s.gh.files['design/services.json']);
  assert.strictEqual(pj.v, 1); assert.ok(pj.desktop[P]);
  assert.ok(s.gh.files['design/services.css'].includes('[data-b="' + P + '"]'));
  assert.ok(s.gh.files['design/services.css'].startsWith(HEADER));
  assert.strictEqual(s.gh.files['design/site.json'], s.original['design/site.json']);
  const href = await toast(s).locator('a').getAttribute('href');
  assert.ok(href.includes('/commit/' + s.gh.head()));
  await s.page.waitForFunction(() => document.querySelector('#pubDot').hidden);
  assert.strictEqual(await s.page.evaluate(() => SOF.store.getDraft('services')), null);
  await s.page.click('#publish'); // nothing new since
  await toast(s).filter({ hasText: 'Nothing to publish' }).waitFor();
  assert.strictEqual(s.gh.commits.length, 1);
  await s.ctx.close();
});

test('#test/services writes only under test/', async () => {
  const s = await open('test/services');
  await edit(s);
  await s.page.click('#publish');
  await toast(s).locator('a').waitFor();
  assert.strictEqual(s.gh.commits.length, 1);
  assert.deepStrictEqual(Object.keys(s.gh.commits[0].files).sort(), ['test/design/services.css', 'test/design/services.json', 'test/services.html']);
  assert.strictEqual(s.gh.commits[0].message, 'Edit test/services from the art-board editor');
  assert.ok(Object.keys(s.gh.files).every((k) => k.indexOf('test/') === 0));
  await s.ctx.close();
});

test('a structural edit alone (Delete) publishes the HTML', async () => {
  const s = await open('services');
  await s.fr.evaluate(() => SOFframe.select(['step-live']));
  await s.fr.evaluate(() => parent.document.querySelector('#ib [data-a=\"del\"]').click());
  await s.page.click('#publish');
  await toast(s).locator('a').waitFor();
  assert.strictEqual(s.gh.commits.length, 1);
  assert.ok('services.html' in s.gh.commits[0].files);
  assert.ok(!s.gh.files['services.html'].includes('data-b="step-live"'));
  assert.ok(s.gh.files['services.html'].includes('data-b="step-rotate"'));
  await s.ctx.close();
});

test('a deleted block takes its text edit with it: Publish shows no "no longer match" card; Undo brings back block and text', async () => {
  const s = await open('services');
  await setText(s, P, '<span class="accent">Gone soon.</span>');
  await s.fr.evaluate((id) => SOFframe.select([id]), P);
  await s.fr.evaluate(() => parent.document.querySelector('#ib [data-a=\"del\"]').click());
  assert.deepStrictEqual(await s.fr.evaluate(() => Object.keys(SOFframe.state().text)), []);
  await s.fr.evaluate(() => SOFframe.history.undo());
  assert.ok(await s.fr.evaluate((id) => document.querySelector('body>main#info [data-b="' + id + '"]').innerHTML.includes('Gone soon.'), P));
  assert.ok(await s.fr.evaluate((id) => (SOFframe.state().text[id] || '').includes('Gone soon.'), P));
  await s.fr.evaluate(() => SOFframe.history.redo());
  assert.strictEqual(await s.fr.evaluate((id) => !!document.querySelector('body>main#info [data-b="' + id + '"]'), P), false);
  await s.page.click('#publish');
  await toast(s).locator('a').waitFor();
  assert.strictEqual(await s.page.locator('#pubCard').isHidden(), true);
  assert.strictEqual(s.gh.commits.length, 1);
  assert.ok(!s.gh.files['services.html'].includes('data-b="' + P + '"'));
  await s.ctx.close();
});

test('stale: our page changed on GitHub since opening: asks, Cancel keeps the draft and writes nothing', async () => {
  const s = await open('services');
  await edit(s);
  s.gh.advance({ 'services.html': s.original['services.html'].replace('PROCESS', 'THE PROCESS') }, 'someone else');
  await s.page.click('#publish');
  const card = s.page.locator('#pubCard');
  await card.waitFor();
  assert.ok((await card.innerText()).includes('Changed on GitHub since you opened it'));
  assert.ok(await s.page.locator('#pubGo').innerText() === 'Publish anyway' && await s.page.locator('#pubCancel').innerText() === 'Cancel');
  assert.strictEqual(s.gh.commits.length, 1);
  await s.page.click('#pubCancel');
  await card.waitFor({ state: 'hidden' });
  assert.strictEqual(s.gh.commits.length, 1);
  assert.strictEqual(await dirty(s), true);
  await s.page.evaluate(() => SOFshell.flushDraft());
  assert.ok(await s.page.evaluate(() => SOF.store.getDraft('services')));
  await s.ctx.close();
});

test('stale: Publish anyway rebuilds on the new head and keeps the other change', async () => {
  const s = await open('services');
  await edit(s);
  s.gh.advance({ 'services.html': s.original['services.html'].replace('PROCESS', 'THE PROCESS') }, 'someone else');
  await s.page.click('#publish');
  await s.page.locator('#pubCard').waitFor();
  await s.page.click('#pubGo');
  await toast(s).locator('a').waitFor();
  assert.strictEqual(s.gh.commits.length, 2);
  assert.ok(s.gh.files['services.html'].includes('THE PROCESS'));
  assert.ok(s.gh.files['services.html'].includes('Edited headline.'));
  await s.ctx.close();
});

test('main moves mid-publish: unrelated change is kept and we still commit; a change to our file asks', async () => {
  let s = await open('services');
  await edit(s);
  s.gh.onPatch = () => s.gh.advance({ 'README.md': 'hello' }, 'unrelated');
  await s.page.click('#publish');
  await toast(s).locator('a').waitFor();
  assert.strictEqual(s.gh.files['README.md'], 'hello');
  assert.ok(s.gh.files['services.html'].includes('Edited headline.'));
  assert.strictEqual(s.gh.commits.filter((c) => c.message.startsWith('Edit ')).length, 1);
  await s.ctx.close();

  s = await open('services');
  await edit(s);
  s.gh.onPatch = () => s.gh.advance({ 'design/services.css': HEADER + '/* theirs */\n' }, 'theirs');
  await s.page.click('#publish');
  await s.page.locator('#pubCard').waitFor();
  assert.ok((await s.page.locator('#pubCard').innerText()).includes('Changed on GitHub since you opened it'));
  await s.page.click('#pubGo');
  await toast(s).locator('a').waitFor();
  assert.ok(s.gh.files['design/services.css'].includes('[data-b="' + P + '"]'));
  assert.strictEqual(s.gh.commits.filter((c) => c.message.startsWith('Edit ')).length, 1);
  await s.ctx.close();
});

test('a text edit for a block that is not in the file is surfaced, not dropped', async () => {
  const s = await open('services');
  await setText(s, P, '<span class="accent">Edited headline.</span>');
  await setText(s, 'ghost-block', 'lost');
  await s.page.click('#publish');
  const card = s.page.locator('#pubCard');
  await card.waitFor();
  assert.ok((await card.innerText()).includes('ghost-block'));
  await s.page.click('#pubCancel');
  assert.strictEqual(s.gh.commits.length, 0);
  await s.page.click('#publish');
  await card.waitFor();
  await s.page.click('#pubGo');
  await toast(s).locator('a').waitFor();
  assert.strictEqual(s.gh.commits.length, 1);
  assert.ok(s.gh.files['services.html'].includes('Edited headline.'));
  await s.ctx.close();
});

test('Ctrl+S publishes from the shell and from inside the page; the pill shows a dot only with changes', async () => {
  const s = await open('services');
  await s.page.keyboard.press('Control+s');
  await toast(s).filter({ hasText: 'Nothing to publish' }).waitFor();
  await edit(s);
  await s.fr.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true })));
  await toast(s).locator('a').waitFor();
  assert.strictEqual(s.gh.commits.length, 1);
  await s.ctx.close();
});

test('Account card: Use a token (inline, checked against the owner) and Sign out; the button says Sign in / Account; Reset says it signs out', async () => {
  const s = await open('services', { token: false });
  assert.strictEqual((await s.page.locator('#acctBtn').innerText()).trim(), 'Sign in');
  await menuItem(s.page, '#acctBtn');
  assert.ok((await s.page.locator('#reset').innerText()).toLowerCase().includes('sign out'));
  assert.strictEqual(await s.page.locator('#tokOut').isHidden(), true);
  await s.page.click('#tokUse');
  s.gh.user = 'someone-else';
  await s.page.fill('#tokField', 'ghp_x'); await s.page.click('#tokSave');
  await s.page.locator('#tokMsg').filter({ hasText: '5gsmggjstg-ctrl' }).waitFor();
  assert.strictEqual(await s.page.evaluate(() => localStorage.getItem('sof-edit-token')), null);
  s.gh.user = '5gsmggjstg-ctrl';
  await s.page.click('#tokSave');
  await s.page.waitForFunction(() => localStorage.getItem('sof-edit-token') === 'ghp_x');
  await s.page.locator('#tokOut').waitFor();
  assert.strictEqual((await s.page.locator('#acctBtn').innerText()).trim(), 'Account');
  await s.page.click('#tokOut');
  await s.page.waitForFunction(() => localStorage.getItem('sof-edit-token') === null);
  assert.strictEqual((await s.page.locator('#acctBtn').innerText()).trim(), 'Sign in');
  await s.ctx.close();
});

test('Reset everything asks first; Cancel keeps drafts, the waiting queue and the sign-in; confirming clears all three in both stores', async () => {
  const s = await open('services');
  await edit(s);
  await s.page.evaluate(() => SOFshell.flushDraft());
  await s.page.evaluate(() => SOF.store.enqueue({ page: 'info', state: { page: {}, site: {} }, base: {}, basis: {} }));
  const idbQueue = () => s.page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('sof-edit', 1);
    r.onsuccess = () => { const q = r.result.transaction('queue').objectStore('queue').getAll(); q.onsuccess = () => { res(q.result.length); r.result.close(); }; };
  }));
  const kept = async () => ({
    draft: !!(await s.page.evaluate(() => SOF.store.getDraft('services'))),
    queue: (await s.page.evaluate(() => SOF.store.queue())).length,
    lsQueue: await s.page.evaluate(() => JSON.parse(localStorage.getItem('sof-edit:queue') || '[]').length),
    idbQueue: await idbQueue(),
    token: await s.page.evaluate(() => localStorage.getItem('sof-edit-token')),
  });
  assert.deepStrictEqual(await kept(), { draft: true, queue: 1, lsQueue: 1, idbQueue: 1, token: 'tok' });
  await menuItem(s.page, '#acctBtn');
  await s.page.click('#reset');
  await s.page.locator('#resetCard').waitFor();
  assert.match(await s.page.locator('#resetMsg').innerText(), /draft/i);
  await s.page.click('#resetCancel');
  assert.strictEqual(await s.page.locator('#resetCard').isHidden(), true);
  assert.deepStrictEqual(await kept(), { draft: true, queue: 1, lsQueue: 1, idbQueue: 1, token: 'tok' });
  await s.page.click('#reset');
  // this test's init script signs in again on every load: note the sign-in as the page leaves
  await s.page.evaluate(() => addEventListener('pagehide', () => sessionStorage.setItem('tokAtExit', String(localStorage.getItem('sof-edit-token')))));
  await Promise.all([s.page.waitForEvent('load'), s.page.click('#resetGo')]);
  await s.page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  assert.strictEqual(await s.page.evaluate(() => sessionStorage.getItem('tokAtExit')), 'null');
  const after = await kept(); delete after.token;
  assert.deepStrictEqual(after, { draft: false, queue: 0, lsQueue: 0, idbQueue: 0 });
  await s.ctx.close();
});

test('help keeps only the how-to: no Reset, token or Versions link', async () => {
  const s = await open('services');
  await s.page.click('#helpBtn');
  for (const id of ['#reset', '#tokUse', '#ghIn', '#verOpen']) assert.strictEqual(await s.page.locator('#help ' + id).count(), 0, id);
  await s.ctx.close();
});

test('Publish without a token asks for one and writes nothing', async () => {
  const s = await open('services', { token: false });
  await edit(s);
  await s.page.click('#publish');
  await s.page.locator('#tokField').waitFor();
  assert.strictEqual(await s.page.locator('#acctCard').isVisible(), true);
  assert.strictEqual(s.gh.commits.length, 0);
  await s.ctx.close();
});

/* ---- Fix round 1: the editor starts from what is on main ---- */
const PUBLISHED_COMMITS = (s) => s.gh.commits.filter((c) => c.message.startsWith('Edit '));

test('design files already on main: a no-edit Publish makes no commit and leaves them alone', async () => {
  const s = await open('services', { design: true });
  assert.strictEqual(await dirty(s), false);
  await s.page.click('#publish');
  await toast(s).filter({ hasText: 'Nothing to publish' }).waitFor();
  assert.strictEqual(s.gh.commits.length, 0);
  assert.deepStrictEqual(s.gh.files, s.original);
  await s.ctx.close();
});

test('design files on main: a text-only edit keeps the earlier layout and site styles', async () => {
  const s = await open('services', { design: true });
  assert.deepStrictEqual(await s.fr.evaluate(() => SOFframe.state().page.desktop), PAGE_MODEL.desktop);
  await setText(s, P, '<span class="accent">Only the words.</span>');
  await s.page.click('#publish');
  await toast(s).locator('a').waitFor();
  assert.strictEqual(s.gh.commits.length, 1);
  assert.deepStrictEqual(Object.keys(s.gh.commits[0].files), ['services.html']);
  for (const f of Object.keys(withDesign(''))) assert.strictEqual(s.gh.files[f], s.original[f], f);
  await s.ctx.close();
});

test('a move on top of earlier layout adds to it; site styles are untouched', async () => {
  const s = await open('services', { design: true });
  await drag(s, P, 60, 40);
  await s.page.click('#publish');
  await toast(s).locator('a').waitFor();
  const pj = JSON.parse(s.gh.files['design/services.json']);
  assert.ok(pj.desktop[P] && pj.desktop['step-live'] && pj.phone['step-live']);
  assert.strictEqual(s.gh.files['design/site.json'], s.original['design/site.json']);
  assert.strictEqual(s.gh.files['design/site.css'], s.original['design/site.css']);
  await s.ctx.close();
});

test('site styles published on one page carry over to the next page opened in the same session', async () => {
  const s = await open('services');
  await s.fr.evaluate(() => { SOFframe.setStyle('heading', 34); SOFframe.setIx({ hoverMs: 250 }); });
  await s.page.click('#publish');
  await toast(s).locator('a').waitFor();
  const site = JSON.parse(s.gh.files['design/site.json']);
  assert.strictEqual(site.styles.desktop.heading, 34);
  await s.page.evaluate(() => { location.hash = '#info'; });
  await s.page.waitForFunction(() => SOFshell.page === 'info' && SOFshell.ready && SOFshell.draftsReady, null, { timeout: 8000 });
  const fr = s.page.frames().find((f) => f.url().endsWith('/info'));
  await fr.waitForFunction(() => window.SOFframe && window.SOFframe.history && document.querySelector('[data-b=about]'));
  assert.strictEqual(await fr.evaluate(() => SOFframe.state().site.styles.desktop.heading), 34);
  const info = Object.assign({}, s, { fr });
  await drag(info, 'about', 40, 30);
  await s.page.click('#publish');
  for (let n = 0; n < 100 && s.gh.commits.length < 2; n++) await new Promise((r) => setTimeout(r, 100));
  assert.strictEqual(s.gh.commits.length, 2);
  assert.ok('design/info.json' in s.gh.commits[1].files);
  assert.ok(!('design/site.json' in s.gh.commits[1].files), 'site files not rewritten');
  assert.strictEqual(JSON.parse(s.gh.files['design/site.json']).styles.desktop.heading, 34);
  assert.strictEqual(JSON.parse(s.gh.files['design/site.json']).ix.hoverMs, 250);
  await s.ctx.close();
});

for (const f of ['design/services.json', 'design/site.css', 'design/site.json', 'design/services.css']) {
  test('stale: ' + f + ' changed on GitHub after opening asks before publishing', async () => {
    const s = await open('services', { design: true });
    await edit(s);
    if (f.indexOf('site') >= 0) await s.fr.evaluate(() => SOFframe.setStyle('heading', 40)); // site files are only written (and so only conflict) when the editor changed them
    const cur = s.gh.files[f];
    s.gh.advance({ [f]: f.endsWith('.json') ? cur.replace('"v": 1', '"v": 1,\n  "theirs": 1') : cur + '/* theirs */\n' }, 'someone else');
    await s.page.click('#publish');
    const card = s.page.locator('#pubCard');
    await card.waitFor();
    assert.ok((await card.innerText()).includes('Changed on GitHub since you opened it'));
    assert.strictEqual(PUBLISHED_COMMITS(s).length, 0);
    await s.page.click('#pubCancel');
    assert.strictEqual(s.gh.commits.length, 1);
    await s.ctx.close();
  });
}

test('GitHub unreachable at open: Publish compares with main, and asks when main holds design the editor never saw', async () => {
  const s = await open('services', { design: true, offline: true });
  await edit(s);
  await s.page.click('#publish');
  const card = s.page.locator('#pubCard');
  await card.waitFor();
  assert.ok((await card.innerText()).includes('Changed on GitHub since you opened it'));
  await s.page.click('#pubCancel');
  assert.strictEqual(s.gh.commits.length, 0);
  assert.deepStrictEqual(s.gh.files, s.original);
  await s.ctx.close();
});

test('GitHub unreachable at open, nothing on main to miss: Publish goes straight through', async () => {
  const s = await open('services', { offline: true });
  await edit(s);
  await s.page.click('#publish');
  await toast(s).locator('a').waitFor();
  assert.strictEqual(s.gh.commits.length, 1);
  await s.ctx.close();
});

test('add a block, publish, delete it, publish: it is gone from the file', async () => {
  const s = await open('services');
  const ids = () => s.fr.evaluate(() => SOFframe.blocks());
  const before = await ids();
  await s.fr.evaluate(() => SOFframe.select(['step-live']));
  await s.fr.evaluate(() => parent.document.querySelector('#ib [data-a=\"dup\"]').click());
  const added = (await ids()).filter((i) => before.indexOf(i) < 0);
  assert.strictEqual(added.length, 1);
  await s.page.click('#publish');
  await toast(s).locator('a').waitFor();
  assert.ok(s.gh.files['services.html'].includes('data-b="' + added[0] + '"'));
  await s.page.waitForFunction(() => document.querySelector('#pubDot').hidden);
  await s.fr.evaluate((id) => SOFframe.select([id]), added[0]);
  await s.fr.evaluate(() => parent.document.querySelector('#ib [data-a=\"del\"]').click());
  assert.strictEqual(await dirty(s), true);
  await s.page.click('#publish');
  await s.page.waitForFunction(() => document.querySelector('#pubDot').hidden);
  assert.strictEqual(s.gh.commits.length, 2);
  assert.ok(!s.gh.files['services.html'].includes('data-b="' + added[0] + '"'));
  assert.ok(s.gh.files['services.html'].includes('data-b="step-live"'));
  await s.ctx.close();
});

test('index: its page links design/index.css; publishing with design on main and no edits changes nothing; a style edit writes site files only', async () => {
  for (const f of ['index.html', 'test/index.html']) {
    const pre = f.startsWith('test/') ? '/test' : '';
    assert.ok(read(f).includes('<link rel="stylesheet" href="' + pre + '/design/site.css">\n<link rel="stylesheet" href="' + pre + '/design/index.css">\n'), f);
  }
  for (const d of ['design', 'test/design']) {
    assert.strictEqual(read(d + '/index.css'), HEADER);
    assert.deepStrictEqual(JSON.parse(read(d + '/index.json')), { v: 1 });
  }
  const files = { 'index.html': read('index.html'), 'design/index.json': read('design/index.json'), 'design/index.css': read('design/index.css') };
  const s = await open('index', { files, wait: 'body' });
  await s.page.click('#publish');
  await toast(s).filter({ hasText: 'Nothing to publish' }).waitFor();
  assert.strictEqual(s.gh.commits.length, 0);
  await s.fr.evaluate(() => SOFframe.setStyle('heading', 31));
  await s.page.click('#publish');
  await toast(s).locator('a').waitFor();
  assert.deepStrictEqual(Object.keys(s.gh.commits[0].files).sort(), ['design/site.css', 'design/site.json']);
  assert.strictEqual(s.gh.files['design/index.css'], HEADER);
  await s.ctx.close();
});

test('design changed on GitHub after open: Publish anyway merges: main\'s other change survives and the editor\'s change lands', async () => {
  const s = await open('services', { design: true });
  await edit(s); // moves P (and edits its text)
  const theirs = JSON.parse(s.gh.files['design/services.json']);
  theirs.desktop['step-rotate'] = { x: 12, y: 3 }; theirs.desktop['step-live'].x = 6; // another device: moved another block, nudged one the editor has not touched
  const site = JSON.parse(s.gh.files['design/site.json']); site.styles.desktop.heading = 36; site.ix.hoverMs = 250;
  s.gh.advance({ 'design/services.json': M.stringify(theirs), 'design/site.json': M.stringify(site) }, 'someone else');
  await s.page.click('#publish');
  const card = s.page.locator('#pubCard');
  await card.waitFor();
  assert.ok((await card.innerText()).includes('Changed on GitHub since you opened it'));
  await s.page.click('#pubGo');
  await toast(s).locator('a').waitFor();
  const out = JSON.parse(s.gh.files['design/services.json']);
  assert.deepStrictEqual(out.desktop['step-rotate'], { x: 12, y: 3 }, 'main\'s block kept');
  assert.strictEqual(out.desktop['step-live'].x, 6, 'main\'s nudge kept');
  assert.ok(out.desktop[P] && out.desktop[P].x, 'editor\'s move landed');
  const css = s.gh.files['design/services.css'];
  assert.ok(css.includes('data-b="step-rotate"') && css.includes(P));
  const sj = JSON.parse(s.gh.files['design/site.json']);
  assert.strictEqual(sj.styles.desktop.heading, 36); assert.strictEqual(sj.ix.hoverMs, 250);
  assert.ok(s.gh.files['design/site.css'].includes('font-size:36px'));
  assert.ok(s.gh.files['services.html'].includes('Edited headline.'));
  // the editor now shows what is live (the frame loads it a moment after the toast)
  await s.page.waitForFunction(() => { const f = document.querySelector('#fr').contentWindow; try { const st = f.SOFframe.state(); return JSON.stringify(st.page.desktop['step-rotate']) === '{"x":12,"y":3}' && st.site.styles.desktop.heading === 36; } catch (e) { return false; } }, null, { timeout: 8000 });
  assert.deepStrictEqual(await s.page.evaluate(() => document.querySelector('#fr').contentWindow.SOFframe.state().page.desktop['step-rotate']), { x: 12, y: 3 });
  assert.strictEqual(await s.page.evaluate(() => document.querySelector('#fr').contentWindow.SOFframe.state().site.styles.desktop.heading), 36);
  assert.strictEqual(await dirty(s), false);
  await s.ctx.close();
});

test('nothing readable at open: Publish offers Reload, not Publish anyway, and writes no design file', async () => {
  const s = await open('services', { design: true, allDown: true });
  await edit(s);
  await s.page.click('#publish');
  const card = s.page.locator('#pubCard');
  await card.waitFor();
  const txt = await card.innerText();
  assert.ok(/layout and styles on GitHub/.test(txt) && /replace/.test(txt), txt);
  assert.strictEqual(await s.page.locator('#pubGo').innerText(), 'Reload');
  assert.ok(!/Publish anyway/.test(txt));
  assert.strictEqual(await s.page.locator('#pubCancel').innerText(), 'Cancel');
  assert.strictEqual(s.gh.commits.length, 0);
  assert.deepStrictEqual(s.gh.files, s.original);
  await s.page.evaluate(() => { window.__oldDoc = document.querySelector('#fr').contentDocument; });
  await s.page.click('#pubGo');
  await card.waitFor({ state: 'hidden' });
  await s.page.waitForFunction(() => document.querySelector('#fr').contentDocument !== window.__oldDoc && SOFshell.ready && SOFshell.draftsReady, null, { timeout: 8000 });
  assert.strictEqual(await dirty(s), true, 'the draft was kept');
  assert.strictEqual(s.gh.commits.length, 0);
  assert.deepStrictEqual(s.gh.files, s.original);
  await s.page.click('#publish');
  await toast(s).locator('a').waitFor({ timeout: 6000 }).catch(async (e) => { throw new Error('no commit; card: ' + await s.page.evaluate(() => [...document.querySelectorAll('.card')].filter((c) => !c.hidden).map((c) => c.innerText).join('|')) + ' toast: ' + await toast(s).innerText()); });
  const out = JSON.parse(s.gh.files['design/services.json']);
  assert.deepStrictEqual(out.desktop['step-live'], PAGE_MODEL.desktop['step-live'], 'main\'s layout survived');
  assert.ok(out.desktop[P]);
  await s.ctx.close();
});

test('nothing readable at open: a text-only edit still publishes the HTML and leaves design files alone', async () => {
  const s = await open('services', { design: true, allDown: true });
  await setText(s, P, '<span class="accent">Only text.</span>');
  await s.page.click('#publish');
  await toast(s).locator('a').waitFor();
  assert.ok(s.gh.files['services.html'].includes('Only text.'));
  assert.strictEqual(s.gh.files['design/services.json'], s.original['design/services.json']);
  assert.strictEqual(s.gh.files['design/site.json'], s.original['design/site.json']);
  await s.ctx.close();
});

test('Add heading, image and mini player below: an image becomes a media/ file and the page points at it', async () => {
  const s = await open('services');
  const more = async (a) => {
    await s.fr.evaluate(() => SOFframe.select(['step-live']));
    await s.page.click('#addBtn');
    await s.page.click('#add [data-k="' + a + '"]');
    return true;
  };
  assert.ok(await more('heading'));
  assert.strictEqual(await s.fr.evaluate(() => document.querySelector('[data-b="new-heading"]').tagName), 'H1');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const [fc] = await Promise.all([s.page.waitForEvent('filechooser'), more('image')]);
  await fc.setFiles({ name: 'pic.png', mimeType: 'image/png', buffer: png });
  await s.fr.waitForSelector('figure.ed-img[data-b="image"] img[src^="data:image/"]');
  const [fc2] = await Promise.all([s.page.waitForEvent('filechooser'), more('player')]);
  await fc2.setFiles({ name: 'Tune one.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('ID3fakeaudio') });
  await s.fr.waitForSelector('.mp[data-b="player"] audio[src^="data:audio/mpeg"]', { state: 'attached' });
  assert.strictEqual(await s.fr.evaluate(() => document.querySelector('.mp .mn').textContent), 'Tune one');
  await s.page.click('#publish');
  await toast(s).locator('a').waitFor();
  const c = s.gh.commits[0].files, h = s.gh.files['services.html'];
  const media = Object.keys(c).filter((p) => p.startsWith('media/'));
  assert.strictEqual(media.length, 2, 'two media files: ' + media.join(', '));
  assert.ok(media.some((p) => p.endsWith('.mp3')));
  assert.ok(!h.includes('data:image') && !h.includes('data:audio'), 'no data: URLs left in the page');
  media.forEach((p) => assert.ok(h.includes('src="/' + p + '"'), p + ' is referenced'));
  assert.ok(h.includes('data-b="new-heading"'));
  await s.ctx.close();
});
