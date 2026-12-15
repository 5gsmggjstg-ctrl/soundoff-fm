'use strict';
/* The framed page keeps its own <link href="/design/<page>.css"> and /design/site.css. When the editor knows main's models it shows
   them through #sof-live, so those links must be switched off: otherwise a published rule stays in force after Reset, un-bold, un-italic
   or hover back to Fill, and the board stops showing reverts. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { serve, browser, mockGitHub, stylesBtn } = require('../helpers.js');
const M = require('../../edit/lib/model.js');

const ROOT = require('../helpers').SITE;
let srv;
test.before(async () => { srv = await serve(ROOT); });
test.after(async () => { await srv.close(); });

const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const KIND = { 'music-curation': 'heading', 'step-live': 'sub', 'a-sound-identity-for': 'body' };
const PAGE = { v: 1, desktop: { 'step-live': { x: 20, y: 30 } }, fmt: { 'music-curation': { i: true }, 'a-sound-identity-for': { b: true } } };
const SITE = { v: 1, ix: { hover: 'underline' } };
const PAGE_CSS = M.pageCSS(PAGE, (id) => KIND[id] || null), SITE_CSS = M.siteCSS(SITE);
const repo = () => ({
  'services.html': read('services.html'),
  'design/services.json': M.stringify(PAGE), 'design/services.css': PAGE_CSS,
  'design/site.json': M.stringify(SITE), 'design/site.css': SITE_CSS,
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* opts.jsonDown: this site's design JSON and GitHub are unreachable at open (offline-like: the models stay unknown) */
async function open(opts) {
  opts = opts || {};
  const b = await browser();
  const ctx = await b.newContext({ viewport: { width: 1600, height: 1100 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('sof-edit-token', 'tok'); } catch (e) { /* ignore */ } });
  const page = await ctx.newPage();
  const gh = await mockGitHub(page, repo());
  // the framed page's own design links carry the published (non-empty) CSS, as on the live site
  await page.route('**/design/services.css', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: PAGE_CSS }));
  await page.route('**/design/site.css', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: SITE_CSS }));
  const down = (r) => r.abort();
  if (opts.jsonDown) { await page.route('https://api.github.com/**', down); await page.route('**/design/*.json', down); }
  await page.goto(srv.url + '/edit/#services');
  const s = await ready({ ctx, page, gh });
  if (opts.jsonDown) { await page.unroute('https://api.github.com/**', down); await page.unroute('**/design/*.json', down); }
  return s;
}
async function ready(s) {
  await s.page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  s.fr = s.page.frames().find((f) => f.url().endsWith('/services'));
  await s.fr.waitForFunction(() => window.SOFframe && window.SOFframe.history && document.querySelector('[data-b=process]'));
  await s.page.waitForFunction(() => SOFshell.draftsReady, null, { timeout: 8000 });
  await s.page.evaluate(() => SOFshell.pinch(1, 640, 400));
  return s;
}
const MENU = ['all', 'reset', 'group', 'ungroup'];
/* Select all, Group, Ungroup and Reset live in the ⋯ menu (#sof-mn on phone); open it once, then look there */
const openMenu = (s, x) => MENU.includes(x) ? s.fr.evaluate(() => { if (!document.querySelector('#sof-tb .mn,#sof-mn')) { const m = document.querySelector('#sof-tb [data-a="more"]'); if (m) m.click(); } }) : null;
const act = async (s, a) => { await openMenu(s, a); return s.fr.evaluate((x) => { const b = document.querySelector('#sof-tb [data-a="' + x + '"],#sof-mn [data-a="' + x + '"]'); if (!b) return false; b.click(); return true; }, a); };
const has = async (s, a) => { await openMenu(s, a); return s.fr.evaluate((x) => !!document.querySelector('#sof-tb [data-a="' + x + '"],#sof-mn [data-a="' + x + '"]'), a); };
const select = (s, id) => s.fr.evaluate((i) => SOFframe.select([i]), id);
const links = (s) => s.fr.evaluate(() => [].map.call(document.querySelectorAll('link[rel=stylesheet][href*="design/"]'), (l) => ({ href: l.getAttribute('href'), disabled: l.disabled || !l.sheet || l.sheet.disabled })));
/* left offset of step-live from step-listen (its untouched sibling), and the same in the knockout clone */
const offsets = (s) => s.fr.evaluate(() => {
  const L = (q) => { const e = document.querySelector(q); return e ? e.getBoundingClientRect().left : NaN; };
  return {
    real: L('body>main#info [data-b="step-live"]') - L('body>main#info [data-b="step-listen"]'),
    clone: L('.cl [data-b="step-live"]') - L('.cl [data-b="step-listen"]'),
    style: getComputedStyle(document.querySelector('body>main#info [data-b="music-curation"]')).fontStyle,
    weight: getComputedStyle(document.querySelector('body>main#info [data-b="a-sound-identity-for"]')).fontWeight,
  };
});
/* is the underline hover look in force anywhere on the page? */
const underline = (s) => s.fr.evaluate(() => [].some.call(document.styleSheets, (sh) => {
  if (sh.disabled) return false;
  try { return [].some.call(sh.cssRules, (r) => /text-underline-offset/.test(r.cssText)); } catch (e) { return false; }
}));

test('main\'s design is shown from the model: the design links are off, and Reset, un-bold, un-italic and hover back to Fill all show', async () => {
  const s = await open();
  assert.ok((await links(s)).length >= 2, 'the page links its design CSS');
  assert.ok((await links(s)).every((l) => l.disabled), JSON.stringify(await links(s)));
  // the published design still shows, now from #sof-live
  let o = await offsets(s);
  assert.ok(o.real > 100, 'step-live starts moved: ' + JSON.stringify(o));
  assert.strictEqual(o.style, 'italic'); assert.strictEqual(o.weight, '700');
  assert.strictEqual(await underline(s), true);

  await select(s, 'step-live');
  assert.ok(await act(s, 'reset'));
  await s.fr.waitForFunction(() => {
    const L = (q) => document.querySelector(q).getBoundingClientRect().left;
    return Math.abs(L('body>main#info [data-b="step-live"]') - L('body>main#info [data-b="step-listen"]')) < 1;
  }, null, { timeout: 3000 });
  // the knockout clone follows (it is rebuilt on the next frame)
  await s.fr.waitForFunction(() => {
    const L = (q) => { const e = document.querySelector(q); return e ? e.getBoundingClientRect().left : NaN; };
    return Math.abs(L('.cl [data-b="step-live"]') - L('.cl [data-b="step-listen"]')) < 1;
  }, null, { timeout: 3000 });

  await select(s, 'music-curation');
  assert.ok(await act(s, 'i'));
  await select(s, 'a-sound-identity-for');
  assert.ok(await act(s, 'b'));
  o = await offsets(s);
  assert.strictEqual(o.style, 'normal');
  assert.notStrictEqual(o.weight, '700');

  await stylesBtn(s.page);
  await s.page.click('#ts summary:has-text("Interactions")');
  assert.strictEqual(await s.page.inputValue('#ixHov'), 'underline');
  await s.page.selectOption('#ixHov', 'fill');
  assert.strictEqual(await underline(s), false, 'hover back to Fill: the underline look is gone');
  await s.ctx.close();
});

test('a restored draft (reload) also shows reverts: the design links are off again', async () => {
  const s = await open();
  await select(s, 'step-live');
  assert.ok(await act(s, 'reset'));
  await s.page.evaluate(() => SOFshell.flushDraft());
  await s.page.reload();
  await ready(s);
  assert.ok((await links(s)).every((l) => l.disabled), JSON.stringify(await links(s)));
  assert.strictEqual(await s.fr.evaluate(() => JSON.stringify(SOFframe.state().page.desktop)), '{}');
  const o = await offsets(s);
  assert.ok(Math.abs(o.real) < 1, JSON.stringify(o));
  await s.fr.waitForFunction(() => {
    const L = (q) => { const e = document.querySelector(q); return e ? e.getBoundingClientRect().left : NaN; };
    return Math.abs(L('.cl [data-b="step-live"]') - L('.cl [data-b="step-listen"]')) < 1;
  }, null, { timeout: 3000 });
  await s.ctx.close();
});

test('the Reload path (loadPage again) turns the design links off in the new frame too', async () => {
  const s = await open();
  await s.page.evaluate(() => { location.hash = '#info'; });
  await s.page.waitForFunction(() => SOFshell.page === 'info' && SOFshell.draftsReady, null, { timeout: 8000 });
  await s.page.evaluate(() => { location.hash = '#services'; });
  await sleep(50);
  await ready(s);
  assert.ok((await links(s)).every((l) => l.disabled), JSON.stringify(await links(s)));
  await s.ctx.close();
});

test('models unknown at open (offline): the design links stay on, so the published look still shows', async () => {
  const s = await open({ jsonDown: true });
  const ls = await links(s);
  assert.ok(ls.length >= 2 && ls.every((l) => !l.disabled), JSON.stringify(ls));
  const o = await offsets(s);
  assert.ok(o.real > 100, JSON.stringify(o));
  assert.strictEqual(o.style, 'italic');
  await s.ctx.close();
});
