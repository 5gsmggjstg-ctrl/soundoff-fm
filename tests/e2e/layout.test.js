'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { devices } = require('playwright');
const { serve, browser } = require('../helpers.js');

const ROOT = require('../helpers').SITE;
let srv;
test.before(async () => { srv = await serve(ROOT); });
test.after(async () => { await srv.close(); });

const ENVS = {
  desktop: { opts: { viewport: { width: 1600, height: 1100 } }, screen: 'desktop' },
  phone: { opts: Object.assign({}, devices['iPhone 13']), screen: 'phone' },
};

async function open(env, hash) {
  const b = await browser();
  const ctx = await b.newContext(env.opts);
  const page = await ctx.newPage();
  await page.goto(srv.url + '/edit/#' + (hash || 'services'));
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  if (env.screen === 'desktop') await page.evaluate(() => SOFshell.pinch(1, 640, 400));
  const fr = page.frames().find((f) => f.url().endsWith('/' + (hash || 'services')));
  await fr.waitForFunction(() => window.SOFframe && document.querySelector('[data-b=process]'));
  const cdp = env.screen === 'phone' ? await ctx.newCDPSession(page) : null;
  return { ctx, page, fr, cdp, env, screen: env.screen };
}
// screen position of a point in frame px
const toScreen = async (s, x, y) => {
  const o = await s.page.evaluate(() => { const r = document.querySelector('#fr').getBoundingClientRect(); return { l: r.left, t: r.top, z: SOFshell.zoom }; });
  return { x: o.l + x * o.z, y: o.t + y * o.z, z: o.z };
};
const rectOf = (s, sel) => s.fr.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, sel);
const blockRect = (s, id) => rectOf(s, 'body>main#info [data-b="' + id + '"],#book>[data-b="' + id + '"]');
const cloneRect = (s, id) => rectOf(s, '.cl [data-b="' + id + '"]');
const model = (s) => s.fr.evaluate(() => SOFframe.state().page);
const colW = (s) => s.fr.evaluate(() => { const w = document.querySelector('#info .wrap'), c = getComputedStyle(w); return w.getBoundingClientRect().width - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight); });
const selected = (s) => s.fr.evaluate(() => SOFframe.selected());
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || '') + ' expected ' + b + ' got ' + a);

/* pointer abstraction: mouse on desktop, real touch (CDP) on phone */
async function down(s, p, mods) {
  if (s.cdp) { s.tp = { x: p.x, y: p.y }; await s.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y, id: 1 }] }); return; }
  for (const m of mods || []) await s.page.keyboard.down(m);
  await s.page.mouse.move(p.x, p.y); await s.page.mouse.down();
}
async function moveTo(s, p) {
  if (s.cdp) { await s.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y, id: 1 }] }); s.tp = p; return; }
  await s.page.mouse.move(p.x, p.y, { steps: 8 });
}
async function up(s, mods) {
  if (s.cdp) { await s.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); return; }
  await s.page.mouse.up();
  for (const m of mods || []) await s.page.keyboard.up(m);
}
async function tap(s, p, mods) { await down(s, p, mods); await up(s, mods); }
// drag the block's left-top corner area by (dx,dy) frame px; returns the finish function so tests can look mid-drag
async function dragBlock(s, id, dx, dy, o) {
  o = o || {};
  const r = await blockRect(s, id);
  const a = await toScreen(s, r.l + 6, r.t + Math.min(r.h / 2, 8));
  const mods = o.alt ? ['Alt'] : [];
  await down(s, a, mods);
  await moveTo(s, { x: a.x + 2, y: a.y + 1 });
  await moveTo(s, { x: a.x + dx * a.z, y: a.y + dy * a.z });
  return { finish: () => up(s, mods), a };
}
const drag = async (s, id, dx, dy, o) => { const d = await dragBlock(s, id, dx, dy, o); await d.finish(); };
const empty = (s) => toScreen(s, 6, 6);

for (const name of ['desktop', 'phone']) {
  const env = ENVS[name];

  test(name + ': dragging process moves it by the offset on this screen only, clone follows', async () => {
    const s = await open(env);
    const col = await colW(s);
    const c0 = await cloneRect(s, 'process');
    const dx = name === 'desktop' ? 120 : 30, dy = 40;
    await drag(s, 'process', dx, dy, { alt: true });
    const m = await model(s);
    const e = m[env.screen].process;
    assert.ok(e, JSON.stringify(m));
    // Touch has no Alt key so snapping may nudge the phone result by up to the 6px threshold
    const tol = name === 'desktop' ? 0.15 : 6;
    near(e.x, dx / col * 100, tol / col * 100 + 0.01, 'x%');
    near(e.y, dy, tol, 'y');
    assert.deepStrictEqual(m[name === 'desktop' ? 'phone' : 'desktop'], {});
    await s.fr.waitForFunction(() => document.querySelector('#sof-live'));
    // the clone gets rebuilt on resize; wait until it has moved
    await s.fr.waitForFunction((x) => { const q = document.querySelector('.cl [data-b="process"]'); return q && Math.abs(q.getBoundingClientRect().left - x) > 1; }, c0.l);
    const c1 = await cloneRect(s, 'process');
    const r1 = await blockRect(s, 'process');
    near(c1.l - c0.l, r1.l - (await colLeft(s)), 1.5, 'clone dx');
    near(c1.t - c0.t, e.y, 1.5, 'clone dy');
    await s.ctx.close();
  });

  test(name + ': tapping a dropdown title without moving toggles it and selects the block', async () => {
    const s = await open(env);
    const sel = 'body>main#info [data-b="step-listen"] summary .lb';
    const before = await s.fr.evaluate(() => document.querySelector('[data-b="step-listen"]').open);
    await s.fr.evaluate((q) => document.querySelector(q).scrollIntoView({ block: 'center' }), sel);
    const r = await rectOf(s, sel);
    const p = await toScreen(s, r.l + r.w / 2, r.t + r.h / 2);
    await tap(s, p);
    // site.js animates the close, so `open` settles a moment later
    await s.fr.waitForFunction((b) => document.querySelector('[data-b="step-listen"]').open === !b, before, { timeout: 3000 });
    assert.deepStrictEqual(await selected(s), ['step-listen']);
    assert.deepStrictEqual((await model(s))[env.screen], {});
    await s.ctx.close();
  });

  test(name + ': a second finger during a drag returns the block and zooms', { skip: name === 'desktop' }, async () => {
    const s = await open(env);
    const r0 = await blockRect(s, 'process');
    const a = await toScreen(s, r0.l + 6, r0.t + 8);
    const z0 = await s.page.evaluate(() => SOFshell.zoom);
    const send = (type, pts) => s.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    await send('touchStart', [{ x: a.x, y: a.y, id: 1 }]);
    await send('touchMove', [{ x: a.x + 10, y: a.y + 2, id: 1 }]);
    await send('touchMove', [{ x: a.x + 20, y: a.y + 30, id: 1 }]);
    const moving = await blockRect(s, 'process');
    assert.ok(moving.t - r0.t > 10, 'drag started');
    // fingers start (100,30) apart (screen px) and spread to (200,60): exactly 2x
    const b = { x: a.x + 120, y: a.y + 60 };
    await send('touchStart', [{ x: a.x + 20, y: a.y + 30, id: 1 }, { x: b.x, y: b.y, id: 2 }]);
    await send('touchMove', [{ x: a.x, y: a.y + 30, id: 1 }, { x: a.x + 150, y: a.y + 75, id: 2 }]);
    await send('touchMove', [{ x: a.x - 20, y: a.y + 30, id: 1 }, { x: a.x + 180, y: a.y + 90, id: 2 }]);
    await send('touchMove', [{ x: a.x - 20, y: a.y + 30, id: 1 }, { x: a.x + 180, y: a.y + 90, id: 2 }]);
    await s.page.waitForTimeout(250); // touch events are delivered asynchronously
    const zEnd = await s.page.evaluate(() => SOFshell.zoom);
    await send('touchEnd', []);
    const r1 = await blockRect(s, 'process');
    near(r1.t, r0.t, 0.6, 'top back'); near(r1.l, r0.l, 0.6, 'left back');
    assert.deepStrictEqual((await model(s)).phone, {});
    assert.ok(z0 * 2 <= 4, 'start zoom leaves room to double');
    near(zEnd / z0, 2, 0.2, 'pinch zoom ratio for doubled finger distance (z0=' + z0 + ', end=' + zEnd + ')');
    await s.ctx.close();
  });
}
const colLeft = async (s) => (await rectOf(s, '#info .wrap')).l + (await s.fr.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#info .wrap')).paddingLeft)));

test('desktop: snapping to another block edge shows a #ffd400 guide, lands exactly, Alt disables it', async () => {
  const s = await open(ENVS.desktop);
  await drag(s, 'music-curation', 300, 0, { alt: true });
  const mc = await blockRect(s, 'music-curation');
  const p0 = await blockRect(s, 'process');
  const d = await dragBlock(s, 'process', mc.l - p0.l - 3, 0);
  const g = await s.fr.evaluate(() => Array.from(document.querySelectorAll('#sof-gd .g')).map((e) => getComputedStyle(e).backgroundColor));
  assert.ok(g.includes('rgb(255, 212, 0)'), JSON.stringify(g));
  await d.finish();
  near((await blockRect(s, 'process')).l, mc.l, 0.6, 'snapped left');
  assert.strictEqual(await s.fr.evaluate(() => document.querySelectorAll('#sof-gd .g').length), 0, 'guides cleared');
  await s.ctx.close();

  const s2 = await open(ENVS.desktop);
  await drag(s2, 'music-curation', 300, 0, { alt: true });
  const p1 = await blockRect(s2, 'process');
  const mc2 = await blockRect(s2, 'music-curation');
  const d2 = await dragBlock(s2, 'process', mc2.l - p1.l - 3, 0, { alt: true });
  assert.strictEqual(await s2.fr.evaluate(() => document.querySelectorAll('#sof-gd .g').length), 0);
  await d2.finish();
  near((await blockRect(s2, 'process')).l, mc2.l - 3, 0.6, 'unsnapped');
  await s2.ctx.close();
});

test('desktop: resize handle narrows and widens in percent, never above 100', async () => {
  const s = await open(ENVS.desktop);
  const col = await colW(s);
  await drag(s, 'music-curation', 0, 0); // select only
  assert.deepStrictEqual(await selected(s), ['music-curation']);
  const handle = async () => s.page.evaluate(() => { const r = document.querySelector('#fr').getBoundingClientRect(), z = SOFshell.zoom; const f = document.querySelector('#fr').contentDocument; const h = f.querySelector('#sof-ov .rz').getBoundingClientRect(); return { x: r.left + (h.left + h.width / 2) * z, y: r.top + (h.top + h.height / 2) * z }; });
  let h = await handle();
  await s.page.keyboard.down('Alt');
  await s.page.mouse.move(h.x, h.y); await s.page.mouse.down(); await s.page.mouse.move(h.x - 300, h.y, { steps: 6 }); await s.page.mouse.up();
  let e = (await model(s)).desktop['music-curation'];
  near(e.w, (col - 300) / col * 100, 0.3, 'narrowed');
  h = await handle();
  await s.page.mouse.move(h.x, h.y); await s.page.mouse.down(); await s.page.mouse.move(h.x + 200, h.y, { steps: 6 }); await s.page.mouse.up();
  e = (await model(s)).desktop['music-curation'];
  near(e.w, (col - 100) / col * 100, 0.3, 'widened');
  h = await handle();
  await s.page.mouse.move(h.x, h.y); await s.page.mouse.down(); await s.page.mouse.move(h.x + 250, h.y + 0, { steps: 6 }); await s.page.mouse.up();
  await s.page.keyboard.up('Alt');
  e = (await model(s)).desktop['music-curation'];
  assert.ok(e.w === undefined || e.w <= 100, JSON.stringify(e));
  assert.ok((await model(s)).phone['music-curation'] === undefined);
  await s.ctx.close();
});

test('desktop: shift-click adds and removes; marquee selects three; group, drag together, ungroup', async () => {
  const s = await open(ENVS.desktop);
  const pt = async (id) => { const r = await blockRect(s, id); return toScreen(s, r.l + 6, r.t + Math.min(r.h / 2, 8)); };
  await tap(s, await pt('music-curation'));
  assert.deepStrictEqual(await selected(s), ['music-curation']);
  await tap(s, await pt('process'), ['Shift']);
  assert.deepStrictEqual((await selected(s)).sort(), ['music-curation', 'process']);
  await tap(s, await pt('process'), ['Shift']);
  assert.deepStrictEqual(await selected(s), ['music-curation']);

  // marquee over the first three blocks, from empty page area
  const mc = await blockRect(s, 'music-curation'), pr = await blockRect(s, 'process');
  const from = await toScreen(s, 10, mc.t - 4), to = await toScreen(s, 1270, pr.t + 8);
  await down(s, from); await moveTo(s, to); await up(s);
  const three = await selected(s);
  assert.strictEqual(three.length, 3, JSON.stringify(three));

  const click = async (label) => { await s.fr.evaluate(() => { if (!document.querySelector('#sof-tb .mn,#sof-mn')) document.querySelector('#sof-tb [data-a="more"]').click(); }); return s.fr.evaluate((t) => { const b = Array.from(document.querySelectorAll('#sof-tb [data-a],#sof-mn [data-a]')).find((x) => x.textContent === t); if (!b) return false; b.click(); return true; }, label); };
  assert.ok(await click('Group'));
  assert.deepStrictEqual((await model(s)).groups, [three.slice().sort()]);
  await tap(s, await empty(s));
  assert.deepStrictEqual(await selected(s), []);
  await tap(s, await pt('process'));
  assert.deepStrictEqual((await selected(s)).slice().sort(), three.slice().sort());

  await drag(s, 'process', 60, 30, { alt: true });
  const m = (await model(s)).desktop, col = await colW(s);
  for (const id of three) { near(m[id].x, 60 / col * 100, 0.1, id + ' x'); near(m[id].y, 30, 0.5, id + ' y'); }

  assert.ok(await click('Ungroup'));
  assert.deepStrictEqual((await model(s)).groups, []);
  await tap(s, await empty(s));
  await tap(s, await pt('music-curation'));
  assert.deepStrictEqual(await selected(s), ['music-curation']);
  await s.ctx.close();
});

test('desktop: Review 1 - dragging 3000px right keeps the block within the page', async () => {
  const s = await open(ENVS.desktop);
  await drag(s, 'process', 3000, 0);
  assert.ok((await model(s)).desktop.process, 'drag was committed');
  const r = await blockRect(s, 'process');
  const W = await s.fr.evaluate(() => document.documentElement.clientWidth);
  assert.ok(r.l <= W - 40 && r.r >= 40, JSON.stringify([r, W]));
  assert.ok(r.l >= 0);
  assert.strictEqual(await s.fr.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
  await s.ctx.close();
});

test('desktop: Review 2 - a 1280 move stays inside the column with no horizontal scroll at 800px', async () => {
  const s = await open(ENVS.desktop);
  await drag(s, 'process', 120, 40, { alt: true });
  const pageModel = await model(s);
  assert.ok(pageModel.desktop.process, 'drag was committed');
  await s.ctx.close();
  const b = await browser();
  const ctx = await b.newContext({ viewport: { width: 800, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(srv.url + '/services');
  await page.addScriptTag({ url: '/edit/lib/model.js' });
  await page.evaluate((m) => {
    const st = document.createElement('style');
    st.textContent = SOF.model.pageCSS(m, () => 'heading');
    document.head.appendChild(st);
  }, pageModel);
  const o = await page.evaluate(() => {
    const w = document.querySelector('#info .wrap'), c = getComputedStyle(w), wr = w.getBoundingClientRect();
    const r = document.querySelector('#info [data-b="process"]').getBoundingClientRect();
    return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, l: r.left, r: r.right, cl: wr.left + parseFloat(c.paddingLeft), cr: wr.right - parseFloat(c.paddingRight) };
  });
  assert.ok(o.sw <= o.cw, JSON.stringify(o));
  assert.ok(o.l >= o.cl - 1 && o.r <= o.cr + 1, JSON.stringify(o));
  await ctx.close();
});

test('desktop: zoom gestures over the frame are forwarded to the shell', async () => {
  const s = await open(ENVS.desktop);
  const z0 = await s.page.evaluate(() => SOFshell.zoom);
  const prevented = await s.fr.evaluate(() => { const e = new WheelEvent('wheel', { deltaY: -120, ctrlKey: true, clientX: 300, clientY: 200, bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return e.defaultPrevented; });
  assert.ok(prevented);
  const z1 = await s.page.evaluate(() => SOFshell.zoom);
  assert.ok(z1 > z0);
  await s.fr.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: '-', ctrlKey: true, bubbles: true, cancelable: true })));
  assert.ok((await s.page.evaluate(() => SOFshell.zoom)) < z1);
  await s.fr.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: '0', metaKey: true, bubbles: true, cancelable: true })));
  assert.ok((await s.page.evaluate(() => document.querySelector('#zPct').textContent)).length > 0);
  await s.ctx.close();
});

test('desktop: blocks inside the knockout clone are never selected, listed or dragged', async () => {
  const s = await open(ENVS.desktop);
  const info = await s.fr.evaluate(() => {
    const ids = SOFframe.blocks();
    return { ids, uniq: new Set(ids).size, clones: document.querySelectorAll('.cl [data-b]').length, real: document.querySelectorAll('[data-b]').length };
  });
  assert.ok(info.clones > 0, 'the knockout clone has data-b elements to exclude');
  assert.strictEqual(info.uniq, info.ids.length, 'blocks() has no duplicate ids: ' + info.ids);
  assert.ok(info.ids.length <= info.real - info.clones, 'blocks() excludes clone elements');
  const before = JSON.stringify(await model(s));
  const res = await s.fr.evaluate(() => {
    const el = document.querySelector('.cl [data-b="process"]'), r = el.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, clientX: r.left + 6, clientY: r.top + 6, pointerId: 7, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1 };
    el.dispatchEvent(new PointerEvent('pointerdown', o));
    document.dispatchEvent(new PointerEvent('pointerup', o));
    return SOFframe.selected();
  });
  assert.deepStrictEqual(res, [], 'pointerdown on the clone selects nothing');
  assert.strictEqual(JSON.stringify(await model(s)), before, 'pressing on the clone changes nothing');
  await s.ctx.close();
});
