'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { serve, browser, mockGitHub } = require('../helpers.js');
const M = require('../../edit/lib/model.js');

const ROOT = path.join(__dirname, '..', '..');
let srv;
test.before(async () => { srv = await serve(ROOT); });
test.after(async () => { await srv.close(); });

const P = 'a-sound-identity-for';
const HEADER = '/* written by the soundOFF editor */\n';
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const repo = () => ({
  'services.html': read('services.html'), 'info.html': read('info.html'),
  'design/services.css': HEADER, 'design/site.css': HEADER, 'design/site.json': '{"v":1}\n',
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* A context with service workers allowed (helpers block them by default so other tests are unaffected) */
async function ctxOf(opts) {
  const b = await browser();
  const ctx = await b.newContext(Object.assign({ viewport: { width: 1600, height: 1100 }, serviceWorkers: 'allow' }, opts));
  await ctx.addInitScript(() => { try { if (!localStorage.getItem('sof-edit-token')) localStorage.setItem('sof-edit-token', 'tok'); } catch (e) { /* ignore */ } });
  return ctx;
}
async function ready(page, page0) {
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 10000 });
  const fr = page.frames().find((f) => f.url().endsWith(page0 === 'index' ? '/' : '/' + page0));
  await fr.waitForFunction(() => window.SOFframe && window.SOFframe.history && document.querySelector('[data-b=process]'), null, { timeout: 10000 });
  await page.waitForFunction(() => SOFshell.draftsReady, null, { timeout: 10000 });
  await page.evaluate(() => SOFshell.pinch(1, 640, 400));
  return fr;
}
const swReady = (page) => page.evaluate(() => Promise.race([
  navigator.serviceWorker.ready.then(() => true),
  new Promise((r) => setTimeout(() => r(false), 8000)),
]));
async function open(opts) {
  opts = opts || {};
  const ctx = await ctxOf();
  const page = await ctx.newPage();
  const gh = opts.noGh ? null : await mockGitHub(page, repo());
  await page.goto(srv.url + '/edit/#services');
  const fr = await ready(page, 'services');
  assert.strictEqual(await swReady(page), true, 'service worker registered and active');
  return { ctx, page, fr, gh };
}
async function drag(s, id, dx, dy) {
  const r = await s.fr.evaluate((id) => {
    const el = document.querySelector('[data-b="' + id + '"]'); el.scrollIntoView({ block: 'center' });
    const b = el.getBoundingClientRect(); return { x: b.left + Math.min(b.width, 200) / 2, y: b.top + b.height / 2 };
  }, id);
  const o = await s.page.evaluate(() => { const r = document.querySelector('#fr').getBoundingClientRect(); return { l: r.left, t: r.top, z: SOFshell.zoom }; });
  const x = o.l + r.x * o.z, y = o.t + r.y * o.z;
  await s.page.mouse.move(x, y); await s.page.mouse.down();
  await s.page.mouse.move(x + dx, y + dy, { steps: 8 }); await s.page.mouse.up();
}
const label = (s) => s.page.locator('#publish');
const queued = (s) => s.page.evaluate(() => SOF.store.queue());
async function waitCommits(s, n) {
  const t = Date.now();
  while (s.gh.commits.length < n && Date.now() - t < 8000) await sleep(50);
  return s.gh.commits.length;
}
async function queueOffline(s) {
  await s.ctx.setOffline(true);
  await drag(s, P, 60, 40);
  await s.page.click('#publish');
  await label(s).filter({ hasText: 'Waiting for connection' }).waitFor({ timeout: 5000 });
}

test('after one online visit the editor and page open offline', async () => {
  const s = await open({ noGh: true });
  await s.ctx.setOffline(true);
  await s.page.reload();
  const fr = await ready(s.page, 'services');
  assert.ok(await fr.evaluate(() => document.querySelectorAll('[data-b]').length > 3), 'page blocks render');
  assert.ok(await s.page.evaluate(() => !!document.querySelector('#fr').getBoundingClientRect().width));
  await s.ctx.close();
});

test('/edit/index.html and other hash routes also open offline', async () => {
  const s = await open({ noGh: true });
  await s.ctx.setOffline(true);
  await s.page.goto(srv.url + '/edit/index.html#info');
  await s.page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 10000 });
  await s.ctx.close();
});

test('an offline Publish queues one job and shows the waiting state', async () => {
  const s = await open();
  await queueOffline(s);
  const q = await queued(s);
  assert.strictEqual(q.length, 1);
  assert.strictEqual(q[0].page, 'services');
  assert.ok(q[0].state && q[0].basis, 'the job keeps state and basis, not precomputed files');
  assert.strictEqual(s.gh.commits.length, 0);
  // publishing again replaces the waiting job rather than stacking another
  await s.page.click('#publish');
  assert.strictEqual((await queued(s)).length, 1);
  await s.ctx.close();
});

test('going online drains the queue into exactly one commit, with a toast link', async () => {
  const s = await open();
  await queueOffline(s);
  await s.ctx.setOffline(false);
  await s.page.locator('#toast a').waitFor({ timeout: 8000 });
  assert.strictEqual(await waitCommits(s, 1), 1);
  await sleep(400);
  assert.strictEqual(s.gh.commits.length, 1);
  const f = s.gh.commits[0].files;
  assert.ok('design/services.json' in f && 'design/services.css' in f);
  assert.strictEqual((await queued(s)).length, 0);
  await label(s).filter({ hasText: /^Publish$/ }).waitFor();
  assert.strictEqual(await s.page.evaluate(() => document.querySelector('#pubDot').hidden), true);
  await s.ctx.close();
});

test('opening the editor drains a waiting queue', async () => {
  const s = await open();
  await queueOffline(s);
  await s.ctx.setOffline(false);
  await s.page.reload();
  assert.strictEqual(await waitCommits(s, 1), 1);
  await sleep(400);
  assert.strictEqual(s.gh.commits.length, 1);
  assert.strictEqual((await queued(s)).length, 0);
  await s.ctx.close();
});

test('two drains racing make exactly one commit', async () => {
  const s = await open();
  await queueOffline(s);
  await s.ctx.setOffline(false);
  await s.page.evaluate(() => Promise.all([SOFshell.drain(), SOFshell.drain(), SOFshell.drain()]));
  await sleep(600);
  assert.strictEqual(s.gh.commits.length, 1);
  assert.strictEqual((await queued(s)).length, 0);
  await s.ctx.close();
});

test('a queued job whose file changed on GitHub meanwhile is kept and shows the stale card; Cancel discards, Publish anyway commits', async () => {
  for (const choice of ['pubCancel', 'pubGo']) {
    const s = await open();
    await queueOffline(s);
    s.gh.advance({ 'design/services.json': M.stringify({ v: 1, desktop: { 'step-live': { x: 9, y: 9 } } }) }, 'someone else');
    const before = s.gh.commits.length;
    await s.ctx.setOffline(false);
    await s.page.locator('#pubCard').waitFor({ state: 'visible', timeout: 8000 });
    assert.match(await s.page.locator('#pubMsg').innerText(), /Changed on GitHub/);
    assert.strictEqual((await queued(s)).length, 1, 'still queued while the card is up');
    assert.strictEqual(s.gh.commits.length, before);
    await s.page.click('#' + choice);
    if (choice === 'pubGo') {
      assert.strictEqual(await waitCommits(s, before + 1), before + 1);
      await sleep(300);
      assert.strictEqual(s.gh.commits.length, before + 1);
    } else {
      await sleep(300);
      assert.strictEqual(s.gh.commits.length, before);
    }
    assert.strictEqual((await queued(s)).length, 0);
    await s.ctx.close();
  }
});

test('a queued job for a page outside the whitelist is rejected, never sent', async () => {
  const s = await open();
  await s.page.evaluate(() => SOF.store.enqueue({ page: '../evil', state: { page: {}, site: {} }, base: {}, basis: {} }));
  await s.page.evaluate(() => SOFshell.drain());
  assert.strictEqual((await queued(s)).length, 0);
  assert.strictEqual(s.gh.commits.length, 0);
  assert.ok(!s.gh.requests.some((r) => /evil/.test(r)));
  await s.ctx.close();
});

test('with no token a drained job stays queued and says Sign in to publish', async () => {
  const s = await open();
  await queueOffline(s);
  await s.page.evaluate(() => localStorage.removeItem('sof-edit-token'));
  await s.ctx.setOffline(false);
  await label(s).filter({ hasText: 'Sign in to publish' }).waitFor({ timeout: 8000 });
  assert.strictEqual((await queued(s)).length, 1);
  assert.strictEqual(s.gh.commits.length, 0);
  await s.ctx.close();
});

test('the cache is sof-edit-v1, holds the editor files, and never holds api.github.com', async () => {
  const s = await open();
  await queueOffline(s);
  await s.ctx.setOffline(false);
  await waitCommits(s, 1);
  const c = await s.page.evaluate(async () => {
    const names = await caches.keys(), out = {};
    for (const n of names) out[n] = (await (await caches.open(n)).keys()).map((r) => r.url);
    return out;
  });
  assert.deepStrictEqual(Object.keys(c), ['sof-edit-v1']);
  const urls = c['sof-edit-v1'];
  assert.ok(urls.some((u) => /\/edit\/shell\.js$/.test(u)) && urls.some((u) => /\/edit\/$/.test(u)));
  assert.ok(!urls.some((u) => /api\.github\.com/.test(u)), 'no GitHub URL cached');
  await s.ctx.close();
});

test('every editor file is in the service worker precache list', () => {
  const sw = read('sw.js');
  const walk = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]);
  for (const f of walk('edit').filter((x) => /\.(js|html|webmanifest)$/.test(x))) assert.ok(sw.includes("'/" + f + "'"), f + ' missing from sw.js');
  assert.match(sw, /sof-edit-v\d+/);
});

test('manifest: standalone editor, linked only from /edit/index.html; public pages never register the worker', async () => {
  const m = JSON.parse(read('edit/edit.webmanifest'));
  assert.strictEqual(m.name, 'soundOFF editor');
  assert.strictEqual(m.start_url, '/edit/');
  assert.strictEqual(m.display, 'standalone');
  assert.ok(m.icons.length >= 2 && m.icons.every((i) => fs.existsSync(path.join(ROOT, i.src))));
  const edit = read('edit/index.html');
  assert.match(edit, /rel="manifest" href="\/edit\/edit\.webmanifest"/);
  assert.match(edit, /apple-mobile-web-app-capable/);
  for (const f of ['index.html', 'services.html', 'info.html', 'test/index.html', 'test/services.html', 'test/info.html', 'site.js', 'test/site.js']) {
    assert.ok(!/serviceWorker|edit\.webmanifest|apple-mobile-web-app/.test(read(f)), f + ' must not mention the worker or editor manifest');
  }
  const ctx = await ctxOf();
  const page = await ctx.newPage();
  for (const u of ['/services', '/', '/info', '/test/']) {
    await page.goto(srv.url + u);
    await sleep(400);
    assert.strictEqual(await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length)), 0, u);
  }
  await ctx.close();
});
