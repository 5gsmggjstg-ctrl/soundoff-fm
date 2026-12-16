'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const http = require('http');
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
  await label(s).filter({ hasText: /^Publish live/ }).waitFor();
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
    assert.match(await s.page.locator('#pubMsg').innerText(), /\bservices\b/, 'the card names the page of the waiting edit');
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

test('the cache is sof-edit-v22, holds the editor files, and never holds api.github.com', async () => {
  const s = await open();
  await queueOffline(s);
  await s.ctx.setOffline(false);
  await waitCommits(s, 1);
  const c = await s.page.evaluate(async () => {
    const names = await caches.keys(), out = {};
    for (const n of names) out[n] = (await (await caches.open(n)).keys()).map((r) => r.url);
    return out;
  });
  assert.deepStrictEqual(Object.keys(c), ['sof-edit-v22']);
  const urls = c['sof-edit-v22'];
  assert.ok(urls.some((u) => /\/edit\/shell\.js$/.test(u)) && urls.some((u) => /\/edit\/$/.test(u)));
  assert.ok(!urls.some((u) => /api\.github\.com/.test(u)), 'no GitHub URL cached');
  await s.ctx.close();
});

/* A local proxy in front of the static server that can delay (and rewrite) one path: the real network is never touched. */
function slowProxy() {
  const st = { delay: 0, path: null, body: null };
  const server = http.createServer((req, res) => {
    const go = () => http.get(srv.url + req.url, (r) => {
      if (st.path && req.url.split('?')[0] === st.path && st.body != null) { r.resume(); res.writeHead(200, { 'content-type': 'application/json' }); return res.end(st.body); }
      res.writeHead(r.statusCode, r.headers); r.pipe(res);
    });
    if (st.path && req.url.split('?')[0] === st.path) setTimeout(go, st.delay); else go();
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(Object.assign(st, {
    url: 'http://127.0.0.1:' + server.address().port,
    close: () => new Promise((r) => { server.closeAllConnections(); server.close(() => r()); }),
  }))));
}

test('a slow online network still returns the fresh response, never the cached copy', async () => {
  const px = await slowProxy();
  let ctx = null;
  try {
    ctx = await ctxOf();
    const page = await ctx.newPage();
    await page.goto(px.url + '/edit/#services');
    assert.strictEqual(await swReady(page), true);
    await page.reload(); // now controlled by the worker
    assert.ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'page is controlled');
    px.path = '/design/index.json'; px.body = '{"fresh":true}'; px.delay = 6500;
    const t = Date.now();
    const got = await page.evaluate(() => fetch('/design/index.json').then((r) => r.text()));
    assert.ok(Date.now() - t >= 6000, 'the request really was slow');
    assert.strictEqual(got, '{"fresh":true}', 'network answer, not the cache');
  } finally {
    if (ctx) await ctx.close();
    await px.close();
  }
});

test('an HTTP error response passes through; only a network failure falls back to the cache', async () => {
  const s = await open({ noGh: true });
  const st = await s.page.evaluate(() => fetch('/no-such-file-xyz').then((r) => r.status));
  assert.strictEqual(st, 404);
  await s.ctx.close();
});

test('a cache:no-store fetch is never answered from the cache, even offline', async () => {
  /* Playwright turns the browser cache off while any route is active, which makes every request look like cache:'reload' to the
     worker. So this context drops the helper's abort route (unrouteAll) and blocks non-local requests in the page instead: an init
     script wraps fetch and XMLHttpRequest.open in every page and frame, records each non-local URL in window.__blocked and refuses it.
     The context has no token, but baseline() still makes one unauthenticated GitHub read on each load (github.js call() sends it
     without a token), so that GET is the only non-local attempt allowed. Anything else, or any write, fails the test. */
  const LOCAL = /^(https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)|data:|blob:|about:)/;
  const GH_READ = 'GET https://api.github.com/repos/5gsmggjstg-ctrl/soundoff-fm/git/ref/heads/main';
  const b = await browser();
  const ctx = await b.newContext({ serviceWorkers: 'allow' });
  await ctx.unrouteAll();
  await ctx.addInitScript((local) => {
    const LOCAL = new RegExp(local);
    window.__blocked = [];
    const abs = (u) => { try { return new URL(String(u), location.href).href; } catch (e) { return String(u); } };
    const refuse = (method, u) => { window.__blocked.push(method + ' ' + u); return new TypeError('blocked by test: ' + u); };
    const realFetch = window.fetch;
    window.fetch = function (input, init) {
      const u = abs(input && input.url !== undefined ? input.url : input);
      const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      if (!LOCAL.test(u)) return Promise.reject(refuse(method, u));
      return realFetch.apply(this, arguments);
    };
    const realOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, u) {
      const a = abs(u);
      if (!LOCAL.test(a)) throw refuse(String(method).toUpperCase(), a);
      return realOpen.apply(this, arguments);
    };
  }, LOCAL.source);
  const page = await ctx.newPage();
  await page.goto(srv.url + '/edit/#services');
  assert.strictEqual(await swReady(page), true);
  await page.goto(srv.url + '/edit/?again=1#services'); // now controlled by the worker
  assert.ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'page is controlled');
  await ctx.setOffline(true);
  const plain = await page.evaluate(() => fetch('/design/index.json').then((r) => r.ok, () => 'failed'));
  assert.strictEqual(plain, true, 'a normal fetch still falls back to the cache offline');
  for (const u of ['/design/index.json', '/design/services.json']) {
    const ns = await page.evaluate((u) => fetch(u, { cache: 'no-store' }).then(() => 'served', () => 'failed'), u);
    assert.strictEqual(ns, 'failed', u + ' with no-store must not come from the cache');
  }
  /* window.__blocked resets on each navigation, so this checks the last load of the shell and of every frame */
  for (const f of page.frames()) {
    const blocked = await f.evaluate(() => window.__blocked);
    assert.ok(Array.isArray(blocked), 'the block stub is installed in ' + f.url());
    for (const x of blocked) assert.strictEqual(x, GH_READ, 'no non-local request besides the unauthenticated read (' + f.url() + ')');
  }
  await ctx.close();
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

test('every script the editor page loads is in the worker\'s offline list (block-panel.js included)', () => {
  const sw = fs.readFileSync(path.join(__dirname, '../../sw.js'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '../../edit/index.html'), 'utf8');
  const srcs = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => '/edit/' + m[1]);
  assert.ok(srcs.includes('/edit/block-panel.js'));
  assert.ok(srcs.includes('/edit/text-panel.js'));
  assert.ok(srcs.includes('/edit/info-label.js'));
  assert.ok(srcs.includes('/edit/preview-panel.js'));
  srcs.forEach((u) => assert.ok(sw.includes("'" + u + "'"), u + ' is not in sw.js EDITOR'));
  // every font the editor page itself asks for is in the list that must install (EDITOR), not the best-effort one (SITE)
  const editor = sw.slice(sw.indexOf('var EDITOR'), sw.indexOf('var SITE'));
  [...html.matchAll(/url\((\/fonts\/[^)]+)\)/g)].forEach((m) => assert.ok(editor.includes("'" + m[1] + "'"), m[1] + ' is not in sw.js EDITOR'));
  assert.ok(sw.includes("var CACHE = 'sof-edit-v22'"), 'CACHE stays v22');
});
