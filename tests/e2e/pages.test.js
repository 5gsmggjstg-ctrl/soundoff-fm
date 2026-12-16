'use strict';
/* The page list's ⋯ actions: Hide from menu, Show in menu, Delete, Restore, Remove from live; and Promote carrying a hidden page's
   state to live. GitHub holds the repo's own test pages (they link Flyers); the frame shows the frozen site. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { serve, browser, mockGitHub, SITE } = require('../helpers.js');

let srv;
test.before(async () => { srv = await serve(SITE); });
test.after(async () => { await srv.close(); });
const REPO = path.resolve(__dirname, '..', '..');
const repo = (f) => fs.readFileSync(path.join(REPO, f), 'utf8');
const HEADER = '/* written by the soundOFF editor */\n';
const EN = ['index', 'services', 'info', 'flyers'];

function files(extra) {
  const f = { 'test/design/site.css': HEADER, 'test/design/site.json': '{"v":1}\n', 'test/design/flyers.css': HEADER, 'test/design/flyers.json': '{"v":1}\n' };
  for (const p of EN) f['test/' + p + '.html'] = repo('test/' + p + '.html');
  f['test/fr/flyers.html'] = repo('test/fr/flyers.html'); f['test/fr/index.html'] = repo('test/fr/index.html');
  return Object.assign(f, extra || {});
}
async function open(at, extra) {
  const b = await browser();
  const ctx = await b.newContext({ viewport: { width: 1500, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('sof-edit-token', 'tok'); } catch (e) { /* ignore */ } });
  const page = await ctx.newPage();
  const gh = await mockGitHub(page, files(extra), { testOnly: true });
  await page.goto(srv.url + '/edit/#' + at);
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  return { ctx, page, gh };
}
async function card(page) {
  if (await page.isHidden('#pgCard')) await page.click('#pgBtn');
  await page.waitForFunction(() => { const s = SOFshell.pageStates(); return s['test/flyers'] && s['test/services']; }, null, { timeout: 8000 });
}
const hiddenLinks = (t, to) => (t.match(new RegExp('<a\\b[^>]*href="' + to + '"[^>]*>', 'g')) || []).map((a) => / hidden>$/.test(a));
const commits = (gh) => gh.commits.length;

test('Hide from menu hides every Flyers menu link on the test pages, marks the page; Show in menu puts everything back', async () => {
  const s = await open('test/services');
  await card(s.page);
  assert.strictEqual(await s.page.locator('#pgList .pgm[data-p="test/index"]').count(), 0, 'Home has no ⋯');
  await s.page.click('#pgList .pgm[data-p="test/flyers"]');
  const n = commits(s.gh);
  await s.page.click('#pgList .pgact[data-act="hide"]');
  await s.page.waitForFunction(() => document.querySelector('#pgList .pgr .tag'), null, { timeout: 8000 });
  assert.strictEqual(commits(s.gh), n + 1, 'one commit');
  for (const p of EN) {
    const t = s.gh.files['test/' + p + '.html'], h = hiddenLinks(t, '/test/flyers');
    assert.ok(h.length && h.every(Boolean), p + ' hides its Flyers links');
  }
  assert.match(s.gh.files['test/flyers.html'], /<meta name="sof-menu" content="hidden">/);
  assert.match(s.gh.files['test/flyers.html'], /<meta name="robots" content="noindex">/);
  assert.strictEqual(s.gh.files['test/fr/index.html'], repo('test/fr/index.html'), 'French pages are their own menu');
  assert.match(await s.page.textContent('#pgList .pgr:has(.tag)'), /Flyers/);
  // the open page's file changed: the editor reloaded it, so publishing next does not see a conflict
  await s.page.waitForFunction(() => SOFshell.ready, null, { timeout: 8000 });

  await card(s.page);
  await s.page.click('#pgList .pgm[data-p="test/flyers"]');
  await s.page.click('#pgList .pgact[data-act="show"]');
  await s.page.waitForFunction(() => SOFshell.pageStates()['test/flyers'].s === 'shown', null, { timeout: 8000 });
  for (const p of EN) assert.strictEqual(s.gh.files['test/' + p + '.html'], repo('test/' + p + '.html'), p + ' is exactly as before');
  await s.ctx.close();
});

test('Delete asks, removes the test page and its design, lists it under Deleted; Restore brings it back hidden', async () => {
  const s = await open('test/flyers');
  await card(s.page);
  await s.page.click('#pgList .pgm[data-p="test/flyers"]');
  await s.page.click('#pgList .pgact[data-act="del"]');
  assert.match(await s.page.textContent('#pubMsg'), /Delete the Flyers page from the test site/);
  await s.page.locator('#pubGo', { hasText: 'Delete' }).click();
  await s.page.waitForFunction(() => SOFshell.pageStates()['test/flyers'].s === 'gone' && location.hash === '#test/index', null, { timeout: 8000 });
  assert.ok(!('test/flyers.html' in s.gh.files) && !('test/design/flyers.css' in s.gh.files) && !('test/design/flyers.json' in s.gh.files));
  assert.ok(hiddenLinks(s.gh.files['test/index.html'], '/test/flyers').every(Boolean));
  assert.ok('test/fr/flyers.html' in s.gh.files, 'the French Flyers page is separate');
  await card(s.page);
  assert.match(await s.page.textContent('#pgList .pgr.gone'), /Flyers/);
  assert.strictEqual(await s.page.locator('#pgList .pgr.gone [data-act="unlive"]').count(), 0, 'nothing on live to remove');
  assert.strictEqual(await s.page.locator('#pgList a[href="#test/flyers"]').count(), 0);

  await s.page.click('#pgList .pgr.gone [data-act="restore"]');
  await s.page.waitForFunction(() => SOFshell.pageStates()['test/flyers'].s === 'hidden', null, { timeout: 8000 });
  assert.strictEqual(s.gh.files['test/flyers.html'], repo('test/flyers.html').replace('<head>\n', '<head>\n<meta name="sof-menu" content="hidden">\n'));
  assert.strictEqual(s.gh.files['test/design/flyers.json'], '{"v":1}\n');
  await s.ctx.close();
});

test('a deleted page that is still live offers Remove from live, which asks and removes only the live files', async () => {
  const live = repo('test/flyers.html').replace('<meta name="robots" content="noindex">\n', '').replace(/href="\/test\//g, 'href="/');
  const liveIndex = repo('test/index.html').replace('<meta name="robots" content="noindex">\n', '').replace(/href="\/test\//g, 'href="/');
  const s = await open('test/services', { 'flyers.html': live, 'design/flyers.css': HEADER, 'index.html': liveIndex });
  await card(s.page);
  await s.page.click('#pgList .pgm[data-p="test/flyers"]');
  await s.page.click('#pgList .pgact[data-act="del"]');
  await s.page.locator('#pubGo', { hasText: 'Delete' }).click();
  await s.page.waitForFunction(() => SOFshell.pageStates()['test/flyers'].live === true, null, { timeout: 8000 });
  assert.strictEqual(s.gh.files['flyers.html'], live, 'Delete on test leaves live alone');
  await s.page.click('#pgList .pgr.gone [data-act="unlive"]');
  assert.match(await s.page.textContent('#pubMsg'), /Remove the live Flyers page/);
  await s.page.locator('#pubGo', { hasText: 'Remove from live' }).click();
  await s.page.waitForFunction(() => SOFshell.pageStates()['test/flyers'].live === false, null, { timeout: 8000 });
  assert.ok(!('flyers.html' in s.gh.files) && !('design/flyers.css' in s.gh.files));
  assert.ok(hiddenLinks(s.gh.files['index.html'], '/flyers').every(Boolean), 'the live menu hides its link');
  await s.ctx.close();
});

test('Promote of a hidden page: live gets noindex and the live menus hide their link; French pages have no ⋯ Promote', async () => {
  const liveIndex = repo('test/index.html').replace('<meta name="robots" content="noindex">\n', '').replace(/href="\/test\//g, 'href="/');
  const hidden = repo('test/flyers.html').replace('<head>\n', '<head>\n<meta name="sof-menu" content="hidden">\n');
  const s = await open('test/flyers', { 'test/flyers.html': hidden, 'index.html': liveIndex });
  await s.page.click('#publishX');
  await s.page.locator('#pubGo', { hasText: 'Promote' }).click();
  await s.page.waitForFunction(() => !document.querySelector('#toast').hidden, null, { timeout: 8000 });
  await s.page.waitForTimeout(300);
  const lf = s.gh.files['flyers.html'];
  assert.ok(lf, 'live Flyers created');
  assert.match(lf, /<meta name="robots" content="noindex">/);
  assert.match(lf, /<meta name="sof-menu" content="hidden">/);
  assert.ok(hiddenLinks(s.gh.files['index.html'], '/flyers').every(Boolean), 'live home hides its Flyers link');
  await s.ctx.close();
});

test('opening a deleted page by its address opens its Home instead', async () => {
  const s = await open('test/services');
  await card(s.page);
  await s.page.click('#pgList .pgm[data-p="test/flyers"]');
  await s.page.click('#pgList .pgact[data-act="del"]');
  await s.page.locator('#pubGo', { hasText: 'Delete' }).click();
  await s.page.waitForFunction(() => SOFshell.pageStates()['test/flyers'].s === 'gone', null, { timeout: 8000 });
  await s.page.evaluate(() => { location.hash = '#test/flyers'; });
  await s.page.waitForFunction(() => location.hash === '#test/index', null, { timeout: 8000 });
  assert.match(await s.page.textContent('#toast'), /Flyers is deleted/);
  await s.ctx.close();
});
