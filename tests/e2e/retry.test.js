'use strict';
/* A queued publish retries while navigator.onLine stays true (weak mobile data: fetch fails but the browser never goes "offline"):
   on visibilitychange to visible, on focus, and on a backoff timer while jobs wait; an online event during a live publish is not lost. */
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
const repo = () => ({
  'services.html': read('services.html'), 'info.html': read('info.html'),
  'design/services.css': HEADER, 'design/site.css': HEADER, 'design/site.json': '{"v":1}\n',
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* retry: {base, cap} for the backoff timer, set before the editor starts (the test hook SOFshell.retry) */
async function open(retry) {
  const b = await browser();
  const ctx = await b.newContext({ viewport: { width: 1600, height: 1100 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('sof-edit-token', 'tok'); } catch (e) { /* ignore */ } });
  const page = await ctx.newPage();
  const gh = await mockGitHub(page, repo());
  await page.goto(srv.url + '/edit/#services');
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  const fr = page.frames().find((f) => f.url().endsWith('/services'));
  await fr.waitForFunction(() => window.SOFframe && window.SOFframe.history && document.querySelector('[data-b=process]'));
  await page.waitForFunction(() => SOFshell.draftsReady, null, { timeout: 8000 });
  await page.evaluate((r) => { SOFshell.retry.base = r.base; SOFshell.retry.cap = r.cap; }, retry || { base: 1e9, cap: 1e9 });
  return { ctx, page, fr, gh };
}
const queued = (s) => s.page.evaluate(() => SOF.store.queue());
const commits = (s) => s.gh.commits.filter((c) => c.message.startsWith('Edit ')).length;
async function waitFor(fn, ms) {
  const t = Date.now();
  while (!(await fn()) && Date.now() - t < (ms || 8000)) await sleep(50);
  return fn();
}
const down = (r) => r.abort('internetdisconnected');
/* the connection is too weak to reach GitHub, but the browser still says it is online: Publish queues the job */
async function queueWeak(s) {
  await s.page.route('https://api.github.com/**', down);
  await s.fr.evaluate((id) => { SOFframe.ui.setFmt([id], { b: true }); }, P);
  await s.page.click('#publish');
  await waitFor(async () => (await queued(s)).length === 1);
  assert.strictEqual((await queued(s)).length, 1, 'queued');
  assert.strictEqual(await s.page.evaluate(() => navigator.onLine), true);
}
const backUp = (s) => s.page.unroute('https://api.github.com/**', down);

test('a queued job drains when the editor becomes visible again, with no online event', async () => {
  const s = await open();
  await queueWeak(s);
  await backUp(s);
  await sleep(300);
  assert.strictEqual(commits(s), 0, 'nothing happens by itself before the timer');
  await s.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  assert.ok(await waitFor(() => commits(s) === 1), 'drained on visible');
  assert.ok(await waitFor(async () => (await queued(s)).length === 0));
  await s.ctx.close();
});

test('a queued job drains when the window gets focus, with no online event', async () => {
  const s = await open();
  await queueWeak(s);
  await backUp(s);
  await s.page.evaluate(() => dispatchEvent(new Event('focus')));
  assert.ok(await waitFor(() => commits(s) === 1), 'drained on focus');
  assert.ok(await waitFor(async () => (await queued(s)).length === 0));
  await s.ctx.close();
});

test('a queued job retries on a timer with backoff, and the timer stops once the queue is empty', async () => {
  const s = await open({ base: 150, cap: 600 });
  await queueWeak(s);
  // still down: the timer keeps trying, each wait longer than the last, up to the cap
  await waitFor(() => s.page.evaluate(() => SOFshell.retryState().ms >= 600), 4000);
  const r = await s.page.evaluate(() => SOFshell.retryState());
  assert.strictEqual(r.armed, true, JSON.stringify(r));
  assert.strictEqual(r.ms, 600, 'capped: ' + JSON.stringify(r));
  assert.strictEqual(commits(s), 0);
  await backUp(s);
  const ok = await waitFor(() => commits(s) === 1, 4000);
  assert.ok(ok, 'the timer published it');
  assert.ok(await waitFor(async () => (await queued(s)).length === 0));
  await waitFor(() => s.page.evaluate(() => !SOFshell.retryState().armed), 2000);
  assert.deepStrictEqual(await s.page.evaluate(() => SOFshell.retryState()), { armed: false, ms: 150 });
  await sleep(800);
  assert.strictEqual(commits(s), 1, 'no more attempts');
  await s.ctx.close();
});

test('an online event during a live publish is not lost: the waiting job drains once the publish ends', async () => {
  const s = await open();
  // a job for another page is already waiting
  await s.page.evaluate(() => SOF.store.enqueue({ page: 'info', state: { page: { v: 1, desktop: { process: { y: 12 } } }, site: { v: 1 } }, base: {}, basis: {} }));
  // our own publish is slow
  let release;
  const gate = new Promise((r) => { release = r; });
  const slow = async (route) => { await gate; return route.fallback(); };
  await s.page.route('https://api.github.com/**/git/ref/heads/main', slow);
  await s.fr.evaluate((id) => { SOFframe.ui.setFmt([id], { i: true }); }, P);
  await s.page.click('#publish');
  await sleep(100);
  await s.page.evaluate(() => dispatchEvent(new Event('online')));
  await sleep(100);
  await s.page.unroute('https://api.github.com/**/git/ref/heads/main', slow);
  release();
  assert.ok(await waitFor(() => commits(s) === 2), 'both published: ' + JSON.stringify(s.gh.commits.map((c) => c.message)));
  assert.ok(s.gh.commits.some((c) => c.message === 'Edit info from the art-board editor'));
  assert.ok(await waitFor(async () => (await queued(s)).length === 0));
  await s.ctx.close();
});

test('cards raised by a waiting edit name the page they are about (stale, unknown text edits, Reload)', async () => {
  const s = await open();
  // a waiting edit for info with a text edit for a block that is not in the file
  await s.page.evaluate(() => SOF.store.enqueue({ page: 'info', state: { page: { v: 1, fmt: { process: { b: true } } }, site: { v: 1 }, text: { 'ghost-block': 'x' } }, base: {}, basis: { page: { v: 1 }, site: { v: 1 } } }));
  await s.page.evaluate(() => { SOFshell.drain(); });
  await s.page.locator('#pubCard').waitFor({ state: 'visible', timeout: 8000 });
  const msg = await s.page.locator('#pubMsg').innerText();
  assert.match(msg, /ghost-block/);
  assert.match(msg, /\binfo\b/, msg);
  await s.page.click('#pubCancel');
  // a waiting edit made when main's layout could not be loaded: the Reload card names the page too
  s.gh.advance({ 'design/info.json': '{"v":1,"desktop":{"process":{"y":5}}}\n' }, 'someone else');
  await s.page.evaluate(() => SOF.store.enqueue({ page: 'info', state: { page: { v: 1, desktop: { process: { y: 40 } } }, site: { v: 1 } }, base: {}, basis: {} }));
  await s.page.evaluate(() => { SOFshell.drain(); });
  await s.page.locator('#pubCard').waitFor({ state: 'visible', timeout: 8000 });
  const msg2 = await s.page.locator('#pubMsg').innerText();
  assert.match(msg2, /layout and styles on GitHub/);
  assert.match(msg2, /\binfo\b/, msg2);
  await s.page.click('#pubCancel');
  await s.ctx.close();
});

test('a publish from the open page keeps its cards as they were (the page is the one on screen)', async () => {
  const s = await open();
  await s.fr.evaluate((id) => { SOFframe.ui.setFmt([id], { b: true }); SOFframe.ui.setText('ghost-block', 'lost'); }, P);
  await s.page.click('#publish');
  await s.page.locator('#pubCard').waitFor({ state: 'visible', timeout: 8000 });
  assert.match(await s.page.locator('#pubMsg').innerText(), /^These text edits no longer match/);
  await s.page.click('#pubCancel');
  await s.ctx.close();
});
