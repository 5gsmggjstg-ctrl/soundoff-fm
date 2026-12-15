'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { serve, browser, mockGitHub, menuItem } = require('../helpers.js');

const ROOT = require('../helpers').SITE;
let srv;
test.before(async () => { srv = await serve(ROOT); });
test.after(async () => { await srv.close(); });

const FN = 'https://guestlist-eta.vercel.app/api/github-auth';
const CLIENT = 'Iv1.testclientid';
const SHELL = fs.readFileSync(path.join(ROOT, 'edit/shell.js'), 'utf8');
const PLACEHOLDER = /var GITHUB_APP_CLIENT_ID = '[^']*';/;
const NEW = { token: 'ghu_new', expires_at: Date.now() + 8 * 3600e3, refresh_token: 'ghr_new' };
const b64url = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/* page.route does not see popups, so everything is routed on the context. Fake GitHub authorize page -> fake function page,
   like the real flow, so window.opener and the origins are real. opts.cb decides what the fake callback page does. */
async function open(opts) {
  opts = opts || {};
  const b = await browser();
  const ctx = await b.newContext({ viewport: { width: 1400, height: 1000 } });
  const seen = { authorize: [], refresh: [] };
  if (opts.initScript) await ctx.addInitScript(opts.initScript);
  if (opts.clientId !== false) {
    await ctx.route('**/edit/shell.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: SHELL.replace(PLACEHOLDER, "var GITHUB_APP_CLIENT_ID = '" + CLIENT + "';") }));
  }
  await ctx.route('https://github.com/login/oauth/authorize*', (r) => {
    const u = new URL(r.request().url()); seen.authorize.push(u);
    if (opts.hang) return r.fulfill({ status: 200, contentType: 'text/html', body: '<p>waiting</p>' });
    const st = u.searchParams.get('state');
    const dest = opts.evil ? 'https://evil.example/cb' : FN + '?code=c&state=' + st;
    r.fulfill({ status: 200, contentType: 'text/html', body: '<script>location.replace(' + JSON.stringify(dest) + ')</script>' });
  });
  const postPage = (payload) => '<script>(window.opener||parent).postMessage(' + JSON.stringify(payload) + ',"*")</script>';
  await ctx.route(FN + '?code=*', async (r) => {
    const st = new URL(r.request().url()).searchParams.get('state');
    const payload = Object.assign({}, NEW, { state: opts.badState ? 'wrong-state-wrong-state' : st }, opts.payload || {});
    r.fulfill({ status: 200, contentType: 'text/html', body: postPage(payload) });
  });
  await ctx.route('https://evil.example/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: postPage(Object.assign({}, NEW, { state: opts.evilState || 'x'.repeat(20) })) }));
  await ctx.route('https://guestlist-eta.vercel.app/frame', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<script>parent.postMessage(' + JSON.stringify(Object.assign({}, NEW, { state: new URL(r.request().url()).searchParams.get('s') })) + ',"*")</script>' }));
  await ctx.route(FN, async (r) => {
    const req = r.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    seen.refresh.push({ method: req.method(), url: req.url(), body: req.postData() });
    if (opts.refreshAbort) return r.abort('connectionrefused');
    if (opts.refreshStatus) return r.fulfill({ status: opts.refreshStatus, headers: cors, contentType: 'application/json', body: '{"error":"no"}' });
    r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ token: 'ghu_refreshed', expires_at: Date.now() + 8 * 3600e3, refresh_token: 'ghr_refreshed' }) });
  });
  const page = await ctx.newPage();
  const spied = [];
  if (opts.expose) await page.exposeFunction('spy', (x) => { spied.push(x); });
  const read = (n) => fs.readFileSync(path.join(ROOT, n), 'utf8');
  await mockGitHub(page, { 'services.html': read('services.html'), 'info.html': read('info.html'), 'design/site.json': '{"v":1}\n' });
  await page.goto(srv.url + '/edit/' + (opts.hash || '#services'));
  await page.waitForFunction(() => window.SOFshell, null, { timeout: 8000 });
  if (opts.armed) await page.waitForFunction(() => SOFshell.ready && SOFshell.draftsReady, null, { timeout: 10000 });
  return { ctx, page, seen, spied };
}
const ls = (s, k) => s.page.evaluate((k) => localStorage.getItem(k), k);
const signInBtn = (s) => s.page.locator('#ghIn');
async function openHelp(s) { if (await s.page.locator('#acctCard').isHidden()) await menuItem(s.page, '#acctBtn'); } // the account card

test('Sign in with GitHub is hidden while the client id is the placeholder; Use a token instead stays', async () => {
  const s = await open({ clientId: false });
  await openHelp(s);
  assert.strictEqual(await signInBtn(s).isHidden(), true);
  assert.strictEqual((await s.page.locator('#tokUse').textContent()).trim(), 'Use a token instead');
  assert.strictEqual(await s.page.locator('#tokUse').isVisible(), true);
  await s.ctx.close();
});

test('with a client id the button shows; the popup flow stores the token only for matching state, origin and source', async () => {
  const s = await open();
  await openHelp(s);
  assert.strictEqual((await signInBtn(s).textContent()).trim(), 'Sign in with GitHub');
  const popup = s.page.waitForEvent('popup');
  await signInBtn(s).click();
  await popup;
  await s.page.waitForFunction(() => localStorage.getItem('sof-edit-token') === 'ghu_new');
  const u = s.seen.authorize[0];
  assert.strictEqual(u.searchParams.get('client_id'), CLIENT);
  assert.match(u.searchParams.get('state'), /^[A-Za-z0-9_-]{16,}$/);
  const meta = JSON.parse(await ls(s, 'sof-edit-auth'));
  assert.strictEqual(meta.refresh_token, 'ghr_new'); assert.strictEqual(meta.expires_at, NEW.expires_at);
  assert.strictEqual(await s.page.evaluate(() => sessionStorage.getItem('sof-edit-state')), null, 'state is single use');
  await s.ctx.close();
});

test('a message with the wrong state is ignored', async () => {
  const s = await open({ badState: true });
  await openHelp(s);
  const popup = s.page.waitForEvent('popup');
  await signInBtn(s).click(); await (await popup).waitForLoadState();
  await s.page.waitForTimeout(600);
  assert.strictEqual(await ls(s, 'sof-edit-token'), null);
  await s.ctx.close();
});

test('a message from another origin is ignored, even with the right state', async () => {
  const s = await open({ evil: true });
  await openHelp(s);
  const popup = s.page.waitForEvent('popup');
  await signInBtn(s).click(); await (await popup).waitForLoadState();
  const st = new URL(s.seen.authorize[0] || (await s.page.waitForTimeout(300), s.seen.authorize[0])).searchParams.get('state');
  await s.page.waitForTimeout(500);
  assert.strictEqual(await ls(s, 'sof-edit-token'), null);
  // and the same-page message (origin is the editor's own)
  await s.page.evaluate((st) => postMessage({ token: 'x', state: st }, '*'), st);
  await s.page.waitForTimeout(200);
  assert.strictEqual(await ls(s, 'sof-edit-token'), null);
  await s.ctx.close();
});

test('a message from the right origin but not from the popup is ignored', async () => {
  const s = await open({ hang: true });
  await openHelp(s);
  const popup = s.page.waitForEvent('popup');
  await signInBtn(s).click(); await (await popup).waitForLoadState();
  const st = await s.page.evaluate(() => sessionStorage.getItem('sof-edit-state'));
  assert.ok(st);
  await s.page.evaluate((st) => { const f = document.createElement('iframe'); f.src = 'https://guestlist-eta.vercel.app/frame?s=' + encodeURIComponent(st); document.body.appendChild(f); }, st);
  await s.page.waitForTimeout(700);
  assert.strictEqual(await ls(s, 'sof-edit-token'), null);
  await s.ctx.close();
});

test('standalone (home-screen) mode: flushes the draft and redirects in the same window, no popup', async () => {
  const s = await open({ hang: true, initScript: () => { Object.defineProperty(navigator, 'standalone', { value: true }); window.open = () => { window.spy('popup'); return null; }; },
    expose: true });
  await s.page.evaluate(() => { const f = SOFshell.flushDraft; SOFshell.flushDraft = function () { window.spy('flush'); return f.apply(this, arguments); }; });
  await openHelp(s);
  await signInBtn(s).click();
  await s.page.waitForURL(/github\.com\/login\/oauth\/authorize/);
  assert.deepStrictEqual(s.spied, ['flush']);
  assert.match(s.seen.authorize[0].searchParams.get('state'), /^[A-Za-z0-9_-]{16,}$/);
  await s.ctx.close();
});

test('window.open blocked (null): same-window redirect too', async () => {
  const s = await open({ hang: true, initScript: () => { window.open = () => null; } });
  await openHelp(s);
  await signInBtn(s).click();
  await s.page.waitForURL(/github\.com\/login\/oauth\/authorize/);
  await s.ctx.close();
});

test('fragment fallback: token stored, state checked, hash stripped at once', async () => {
  const st = 'fragmentstate1234567890';
  const s = await open({ hash: '#auth=' + b64url(Object.assign({}, NEW, { state: st })), initScript: () => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); sessionStorage.setItem('sof-edit-state', 'fragmentstate1234567890'); sessionStorage.setItem('sof-edit-return', 'services'); } });
  await s.page.waitForFunction(() => localStorage.getItem('sof-edit-token') === 'ghu_new');
  const url = await s.page.evaluate(() => location.href);
  assert.ok(!/auth=/.test(url), url);
  assert.ok(url.endsWith('/edit/#services'), url);
  assert.strictEqual(await s.page.evaluate(() => sessionStorage.getItem('sof-edit-state')), null);
  await s.ctx.close();
});

test('fragment fallback with the wrong state stores nothing but still strips the hash', async () => {
  const s = await open({ hash: '#auth=' + b64url(Object.assign({}, NEW, { state: 'attackerstate1234567890' })), initScript: () => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); sessionStorage.setItem('sof-edit-state', 'fragmentstate1234567890'); } });
  await s.page.waitForTimeout(500);
  assert.strictEqual(await ls(s, 'sof-edit-token'), null);
  assert.ok(!/auth=/.test(await s.page.evaluate(() => location.href)));
  await s.ctx.close();
});

test('ensureToken refreshes an expired token through a POST with the refresh token in the body', async () => {
  const s = await open({ initScript: () => { localStorage.setItem('sof-edit-token', 'ghu_old'); localStorage.setItem('sof-edit-auth', JSON.stringify({ expires_at: Date.now() - 1000, refresh_token: 'ghr_old' })); } });
  const tk = await s.page.evaluate(() => SOFshell.ensureToken());
  assert.strictEqual(tk, 'ghu_refreshed');
  assert.strictEqual(s.seen.refresh.length, 1);
  assert.strictEqual(s.seen.refresh[0].method, 'POST');
  assert.ok(!/ghr_old/.test(s.seen.refresh[0].url), 'refresh token not in the URL');
  assert.deepStrictEqual(JSON.parse(s.seen.refresh[0].body), { refresh_token: 'ghr_old' });
  assert.strictEqual(await ls(s, 'sof-edit-token'), 'ghu_refreshed');
  assert.strictEqual(JSON.parse(await ls(s, 'sof-edit-auth')).refresh_token, 'ghr_refreshed');
  await s.ctx.close();
});

test('ensureToken: a token with more than 60 s left, and a personal token, are used as they are', async () => {
  const s = await open({ initScript: () => { localStorage.setItem('sof-edit-token', 'ghu_fine'); localStorage.setItem('sof-edit-auth', JSON.stringify({ expires_at: Date.now() + 3600e3, refresh_token: 'r' })); } });
  assert.strictEqual(await s.page.evaluate(() => SOFshell.ensureToken()), 'ghu_fine');
  await s.page.evaluate(() => { localStorage.setItem('sof-edit-token', 'ghp_pat'); localStorage.removeItem('sof-edit-auth'); });
  assert.strictEqual(await s.page.evaluate(() => SOFshell.ensureToken()), 'ghp_pat');
  assert.strictEqual(s.seen.refresh.length, 0);
  await s.page.evaluate(() => localStorage.setItem('sof-edit-auth', JSON.stringify({ expires_at: Date.now() + 30e3, refresh_token: 'r' })));
  assert.strictEqual(await s.page.evaluate(() => SOFshell.ensureToken()), 'ghu_refreshed', 'within 60 s counts as expired');
  await s.ctx.close();
});

test('ensureToken: a refused refresh clears the sign-in and the button says Sign in to publish', async () => {
  const s = await open({ refreshStatus: 401, initScript: () => { localStorage.setItem('sof-edit-token', 'ghu_old'); localStorage.setItem('sof-edit-auth', JSON.stringify({ expires_at: Date.now() - 1000, refresh_token: 'ghr_old' })); } });
  assert.strictEqual(await s.page.evaluate(() => SOFshell.ensureToken()), null);
  assert.strictEqual(await ls(s, 'sof-edit-token'), null);
  assert.strictEqual(await ls(s, 'sof-edit-auth'), null);
  await s.page.waitForFunction(() => document.querySelector('#pubLbl').textContent === 'Sign in to publish');
  await s.ctx.close();
});

test('Sign out forgets the token and its refresh data', async () => {
  const s = await open({ initScript: () => { localStorage.setItem('sof-edit-token', 'ghu_old'); localStorage.setItem('sof-edit-auth', JSON.stringify({ expires_at: Date.now() + 1e6, refresh_token: 'r' })); } });
  await openHelp(s);
  await s.page.click('#tokOut');
  assert.strictEqual(await ls(s, 'sof-edit-token'), null);
  assert.strictEqual(await ls(s, 'sof-edit-auth'), null);
  await s.ctx.close();
});

/* A soft refresh failure (no answer / 5xx) must cost exactly one request per Publish or drain, never a loop */
const EXPIRED = () => { localStorage.setItem('sof-edit-token', 'ghu_old'); localStorage.setItem('sof-edit-auth', JSON.stringify({ expires_at: Date.now() - 1000, refresh_token: 'ghr_old' })); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const queueOf = (s) => s.page.evaluate(() => SOF.store.queue());

test('Publish with an expired token and an unreachable refresh endpoint: one refresh request, the edit is queued, no loop', async () => {
  const s = await open({ refreshAbort: true, armed: true, initScript: EXPIRED });
  await s.page.click('#publish');
  await sleep(2000);
  assert.strictEqual(s.seen.refresh.length, 1, 'exactly one refresh request');
  assert.strictEqual((await queueOf(s)).length, 1, 'the job is queued');
  assert.strictEqual(await ls(s, 'sof-edit-token'), 'ghu_old');
  await s.ctx.close();
});

test('Publish with an expired token and a 5xx refresh: one refresh request, queued, no loop', async () => {
  const s = await open({ refreshStatus: 503, armed: true, initScript: EXPIRED });
  await s.page.click('#publish');
  await sleep(2000);
  assert.strictEqual(s.seen.refresh.length, 1);
  assert.strictEqual((await queueOf(s)).length, 1);
  await s.ctx.close();
});

test('Publish offline with an expired token queues without any refresh attempt', async () => {
  const s = await open({ armed: true, initScript: EXPIRED });
  await s.ctx.setOffline(true);
  await s.page.click('#publish');
  await s.page.locator('#publish').filter({ hasText: 'Waiting for connection' }).waitFor({ timeout: 5000 });
  await sleep(1000);
  assert.strictEqual(s.seen.refresh.length, 0, 'no refresh while offline');
  assert.strictEqual((await queueOf(s)).length, 1);
  await s.ctx.close();
});

test('Drain with an expired token and a 5xx refresh: one attempt, the job stays queued, no loop', async () => {
  const s = await open({ refreshStatus: 503, armed: true, initScript: EXPIRED });
  const fr = s.page.frames().find((f) => /services/.test(f.url()) && f !== s.page.mainFrame());
  const state = await fr.evaluate(() => SOFframe.state());
  await s.page.evaluate((state) => SOF.store.enqueue({ page: 'services', state, base: {}, basis: {} }), state);
  await s.page.evaluate(() => SOFshell.drain());
  await sleep(2000);
  assert.strictEqual(s.seen.refresh.length, 1, 'one refresh per drain');
  assert.strictEqual((await queueOf(s)).length, 1, 'still queued');
  await s.ctx.close();
});
