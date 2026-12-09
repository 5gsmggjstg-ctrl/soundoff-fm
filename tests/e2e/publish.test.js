'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { serve, browser, mockGitHub } = require('../helpers.js');

const ROOT = path.join(__dirname, '..', '..');
let srv;
test.before(async () => { srv = await serve(ROOT); });
test.after(async () => { await srv.close(); });

const P = 'a-sound-identity-for';
const HEADER = '/* written by the soundOFF editor */\n';
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const repo = (pre) => ({
  [pre + 'services.html']: read(pre + 'services.html'),
  [pre + 'design/services.css']: HEADER, [pre + 'design/site.css']: HEADER, [pre + 'design/site.json']: '{"v":1}\n',
});
async function open(page0, opts) {
  opts = opts || {};
  const pre = page0.indexOf('test/') === 0 ? 'test/' : '';
  const b = await browser();
  const ctx = await b.newContext({ viewport: { width: 1600, height: 1100 } });
  if (opts.token !== false) await ctx.addInitScript(() => { try { localStorage.setItem('sof-edit-token', 'tok'); } catch (e) { /* ignore */ } });
  const page = await ctx.newPage();
  const files = repo(pre);
  const gh = await mockGitHub(page, files);
  const original = Object.assign({}, files);
  await page.goto(srv.url + '/edit/#' + page0);
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  const fr = page.frames().find((f) => f.url().endsWith('/' + page0));
  await fr.waitForFunction(() => window.SOFframe && window.SOFframe.history && document.querySelector('[data-b=process]'));
  await page.waitForFunction(() => SOFshell.draftsReady, null, { timeout: 8000 });
  await page.evaluate(() => SOFshell.pinch(1, 640, 400));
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
  await s.fr.evaluate(() => document.querySelector('#sof-tb [data-a="more"]').click());
  await s.fr.evaluate(() => document.querySelector('#sof-tb [data-a="del"]').click());
  await s.page.click('#publish');
  await toast(s).locator('a').waitFor();
  assert.strictEqual(s.gh.commits.length, 1);
  assert.ok('services.html' in s.gh.commits[0].files);
  assert.ok(!s.gh.files['services.html'].includes('data-b="step-live"'));
  assert.ok(s.gh.files['services.html'].includes('data-b="step-rotate"'));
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

test('? card: Use a token (inline, checked against the owner) and Sign out; Reset says it signs out', async () => {
  const s = await open('services', { token: false });
  await s.page.click('#helpBtn');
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
  await s.page.click('#tokOut');
  await s.page.waitForFunction(() => localStorage.getItem('sof-edit-token') === null);
  await s.ctx.close();
});

test('Publish without a token asks for one and writes nothing', async () => {
  const s = await open('services', { token: false });
  await edit(s);
  await s.page.click('#publish');
  await s.page.locator('#tokField').waitFor();
  assert.strictEqual(s.gh.commits.length, 0);
  await s.ctx.close();
});
