'use strict';
/* Whole-flow driver shared by tests/e2e/flow.test.js and scripts/flow-screenshots.js.
   Drives the art-board editor against a mocked GitHub; never touches the real network. */
const fs = require('fs');
const path = require('path');
const { devices } = require('playwright');
const { browser, mockGitHub } = require('../tests/helpers.js');

const ROOT = process.env.SOF_SITE || path.join(__dirname, '..'); /* tests point this at their frozen fixture site */
const HEAD_ID = 'process', P = 'a-sound-identity-for';
const ENVS = {
  phone: { name: 'phone', opts: Object.assign({}, devices['iPhone 13']) },
  desktop: { name: 'desktop', opts: { viewport: { width: 1280, height: 800 } } },
};
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const FILES = ['index.html', 'info.html', 'services.html', 'design/index.css', 'design/index.json', 'design/info.css',
  'design/services.css', 'design/site.css', 'design/site.json'];
const realFiles = () => FILES.reduce((o, f) => { o[f] = read(f); return o; }, {});

const findFrame = (page) => page.frames().find((f) => f.url().endsWith('/services'));
async function attach(s) {
  s.fr = findFrame(s.page);
  await s.fr.waitForFunction(() => window.SOFframe && window.SOFframe.edit && document.querySelector('[data-b=process]'));
  return s.fr;
}
/* The inspector's Page panel: a phone's sheet is collapsed to its header until tapped (a no-op on desktop or when open) */
async function openInspector(page) {
  if (await page.evaluate(() => matchMedia('(max-width:600px)').matches && !document.querySelector('#insp').classList.contains('open'))) {
    await page.click('#ih'); await page.waitForFunction(() => !document.querySelector('#ib').inert); await page.waitForTimeout(450);
  }
}
async function switchTo(s, screen) {
  const cur = await s.page.evaluate(() => SOFshell.screen);
  if (cur === screen) return;
  await s.page.click(screen === 'phone' ? '#vPhone' : '#vDesk');
  await s.page.waitForFunction((sc) => SOFshell.screen === sc && SOFshell.ready, screen);
  await attach(s);
}
async function open(env, srvUrl) {
  const b = await browser();
  const ctx = await b.newContext(env.opts);
  await ctx.addInitScript(() => { try { localStorage.setItem('sof-edit-token', 'tok'); } catch (e) { /* ignore */ } });
  const page = await ctx.newPage();
  const gh = await mockGitHub(page, realFiles());
  const original = Object.assign({}, gh.files);
  await page.goto(srvUrl + '/services?edit'); // site.js redirects to /edit/#services
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  await page.waitForFunction(() => SOFshell.draftsReady, null, { timeout: 8000 });
  const s = { ctx, page, gh, original, env, cdp: env.name === 'phone' ? await ctx.newCDPSession(page) : null };
  await attach(s);
  return s;
}

/* pointer: real touch on the phone profile, mouse on desktop */
async function dragBlock(s, id, dx, dy) {
  const r = await s.fr.evaluate((id) => {
    const el = document.querySelector('body>main#info [data-b="' + id + '"]'); el.scrollIntoView({ block: 'center' });
    const b = el.getBoundingClientRect(); return { x: b.left + 6, y: b.top + Math.min(b.height / 2, 8) };
  }, id);
  const o = await s.page.evaluate(() => { const q = document.querySelector('#fr').getBoundingClientRect(); return { l: q.left, t: q.top, z: SOFshell.zoom }; });
  const a = { x: o.l + r.x * o.z, y: o.t + r.y * o.z };
  const to = { x: a.x + dx * o.z, y: a.y + dy * o.z };
  if (s.cdp) {
    const tp = (p) => [{ x: p.x, y: p.y, id: 1 }];
    await s.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(a) });
    await s.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp({ x: a.x + 2, y: a.y + 1 }) });
    await s.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(to) });
    await s.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await s.page.mouse.move(a.x, a.y); await s.page.mouse.down();
    await s.page.mouse.move(a.x + 2, a.y + 1); await s.page.mouse.move(to.x, to.y, { steps: 8 }); await s.page.mouse.up();
  }
}
/* typing buttons are the text bar's (#sof-tb); block actions are the inspector's Block panel */
const act = (s, a) => s.fr.evaluate((x) => { const b = document.querySelector('#sof-tb [data-a="' + x + '"]') || parent.document.querySelector('#ib [data-a="' + x + '"]'); if (!b) return false; b.click(); return true; }, a);
const pick = (s, id, word) => s.fr.evaluate(([id, w]) => {
  const el = document.querySelector('[data-b="' + id + '"]');
  const tw = document.createTreeWalker(el, 4); let n;
  while ((n = tw.nextNode())) {
    const i = n.nodeValue.indexOf(w);
    if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + w.length); const g = getSelection(); g.removeAllRanges(); g.addRange(r); return true; }
  }
  return false;
}, [id, word]);
const state = (s) => s.fr.evaluate(() => SOFframe.state());

/* The flow. hooks.before / hooks.after(s) run with the editor in its start / finished state (Desktop view for 'after'). */
async function runFlow(s, hooks) {
  hooks = hooks || {};
  const assertOk = require('node:assert');
  if (hooks.before) await hooks.before(s);
  // 1. Phone: move the "process" heading
  await switchTo(s, 'phone');
  await dragBlock(s, HEAD_ID, 20, 40);
  await s.fr.waitForFunction(() => SOFframe.state().page.phone.process);
  // 2. bold a word in a paragraph (text is shared, so it shows on both screens)
  await s.fr.evaluate((id) => SOFframe.select([id]), P);
  await s.fr.waitForFunction(() => parent.document.querySelector('#ib [data-a=edit]'));
  assertOk.ok(await act(s, 'edit'));
  await s.fr.waitForFunction((id) => SOFframe.editing() === id, P);
  assertOk.ok(await pick(s, P, 'Music'));
  assertOk.ok(await act(s, 'b'));
  assertOk.ok(await act(s, 'done'));
  // 3. Desktop: Body size + in the Styles card
  await switchTo(s, 'desktop');
  await s.fr.evaluate(() => SOFframe.select([])); // nothing selected: the inspector shows the Page panel
  await openInspector(s.page);
  await s.page.click('#ib [data-style="body"] [data-a="up"]');
  assertOk.strictEqual((await state(s)).site.styles.desktop.body, 17);
  if (hooks.styles) await hooks.styles(s);
  // 4. edit a word of text
  await s.fr.evaluate((id) => SOFframe.select([id]), P);
  await s.fr.waitForFunction(() => parent.document.querySelector('#ib [data-a=edit]'));
  assertOk.ok(await act(s, 'edit'));
  await s.fr.waitForFunction((id) => SOFframe.editing() === id, P);
  assertOk.ok(await pick(s, P, 'curated'));
  await s.page.keyboard.type('tailored');
  assertOk.ok(await act(s, 'done'));
  const t = (await state(s)).text[P];
  assertOk.ok(t.includes('<b>Music</b>') && t.includes('tailored') && !t.includes('curated'), t);
  if (hooks.after) await hooks.after(s);
  // 5. Publish
  await s.page.click('#publish');
  await s.page.locator('#toast a').waitFor({ timeout: 15000 });
  return s.gh;
}

/* A plain /services page (no editor) with the published design files served in place of the repo copies. */
async function liveContext(env, srvUrl, files, width) {
  const b = await browser();
  const opts = env ? Object.assign({}, env.opts) : {};
  if (width) { opts.viewport = { width, height: width === 390 ? 844 : 800 }; delete opts.isMobile; delete opts.hasTouch; delete opts.userAgent; }
  const ctx = await b.newContext(opts);
  const page = await ctx.newPage();
  for (const f of ['design/site.css', 'design/services.css', 'services.html']) {
    await page.route('**/' + (f === 'services.html' ? 'services' : f), (r) => {
      const u = new URL(r.request().url());
      if (u.pathname !== '/' + (f === 'services.html' ? 'services' : f)) return r.fallback();
      return r.fulfill({ status: 200, contentType: f.endsWith('css') ? 'text/css' : 'text/html; charset=utf-8', body: files[f] });
    });
  }
  await page.goto(srvUrl + '/services');
  await page.evaluate(() => document.fonts && document.fonts.ready);
  return { ctx, page };
}

module.exports = { ENVS, ROOT, HEAD_ID, P, realFiles, open, runFlow, liveContext, switchTo, state, openInspector };
