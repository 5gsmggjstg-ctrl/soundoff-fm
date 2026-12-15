'use strict';
/* The inspector's Page panel (Type, Hover, Entrance, Margins): every control group is driven by a real mouse click at screen
   coordinates, on desktop and in the phone's bottom sheet, and the design model / page CSS must change. */
const test = require('node:test');
const assert = require('node:assert');
const { devices } = require('playwright');
const { serve, browser, SITE, inspector } = require('../helpers.js');

let srv;
test.before(async () => { srv = await serve(SITE); });
test.after(async () => { await srv.close(); });

const ENVS = { desktop: { viewport: { width: 1440, height: 900 } }, phone: Object.assign({}, devices['iPhone 13']) };
async function open(env) {
  const b = await browser();
  const ctx = await b.newContext(ENVS[env]);
  const page = await ctx.newPage();
  await page.goto(srv.url + '/edit/#services');
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  const fr = page.frames().find((f) => f.url().endsWith('/services'));
  await fr.waitForFunction(() => window.SOFframe && document.querySelector('[data-b=process]'));
  await inspector(page);
  return { ctx, page, fr };
}
const site = (s) => s.fr.evaluate(() => SOFframe.state().site);
/* a real click at the centre of the element, after scrolling it into the inspector's view */
async function tap(s, q) {
  await s.page.$eval(q, (e) => e.scrollIntoView({ block: 'center' }));
  const b = await s.page.locator(q).boundingBox();
  assert.ok(b, q + ' has no box');
  const hit = await s.page.evaluate(([x, y, q]) => { const e = document.elementFromPoint(x, y); return !!(e && e.closest(q)); }, [b.x + b.width / 2, b.y + b.height / 2, q]);
  assert.ok(hit, q + ' is covered at its centre');
  await s.page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  return b;
}

for (const env of ['desktop', 'phone']) {
  test(env + ': Type steppers change the page text sizes for this screen only', async () => {
    const s = await open(env);
    await tap(s, '#ib [data-style="heading"] [data-a="up"]');
    await tap(s, '#ib [data-style="sub"] [data-a="dn"]');
    const st = (await site(s)).styles[env];
    assert.strictEqual(st.heading, 30); assert.strictEqual(st.sub, 15);
    assert.strictEqual(await s.page.textContent('#ib [data-style="heading"] output'), '30px');
    assert.ok(await s.page.$eval('#ib [data-style="heading"] output', (e) => e.classList.contains('ov')), 'a changed size is marked');
    await s.ctx.close();
  });

  test(env + ': Hover Line, None, Fill and the Speed slider', async () => {
    const s = await open(env);
    await tap(s, '#ib [data-hover="underline"]');
    assert.strictEqual((await site(s)).ix.hover, 'underline');
    assert.strictEqual(await s.page.getAttribute('#ib [data-hover="underline"]', 'aria-pressed'), 'true');
    assert.strictEqual(await s.page.getAttribute('#ib [data-hover="fill"]', 'aria-pressed'), 'false');
    await tap(s, '#ib [data-hover="none"]');
    assert.strictEqual((await site(s)).ix.hover, 'none');
    await tap(s, '#ib [data-hover="fill"]');
    assert.ok(['fill', undefined].includes((await site(s)).ix.hover));
    assert.ok(!(await s.page.$('#ib [data-hover="glow"]')), 'glow is not offered');
    const b = await tap(s, '#ixMs'); // a click on the track sets the value there
    const ms = (await site(s)).ix.hoverMs;
    assert.ok(ms > 0 && ms !== 90, 'speed changed: ' + ms);
    assert.strictEqual(await s.fr.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--in').trim()), ms + 'ms');
    assert.strictEqual(await s.page.textContent('#ixMsO'), ms + 'ms');
    assert.ok(b.width > 60);
    await s.ctx.close();
  });

  test(env + ': Entrance: curve fields, Play, fade-in slider, and a timeline bar', async () => {
    const s = await open(env);
    await s.page.$eval('#bz1', (e) => e.scrollIntoView({ block: 'center' }));
    const f = await s.page.locator('#bz1').boundingBox();
    await s.page.mouse.click(f.x + f.width / 2, f.y + f.height / 2);
    await s.page.keyboard.press('Control+A'); await s.page.keyboard.type('1.2'); await s.page.keyboard.press('Tab');
    assert.deepStrictEqual((await site(s)).ix.bez, [0.45, 1.2, 0.55, 1]);
    await tap(s, '#anReplay');
    assert.ok(await s.page.$eval('#ph', (e) => e.style.opacity === '1'), 'the play head runs');
    await tap(s, '#anFade');
    const fade = (await site(s)).ix.fadeMs;
    assert.ok(fade > 0 && fade !== 200, 'fade-in changed: ' + fade);
    const row = '#tlx .rw[data-id="process"]';
    await s.page.$eval(row, (e) => e.scrollIntoView({ block: 'center' }));
    const bar = await s.page.locator(row + ' .bar').boundingBox();
    await s.page.mouse.move(bar.x + 3, bar.y + bar.height / 2); await s.page.mouse.down();
    await s.page.mouse.move(bar.x + 43, bar.y + bar.height / 2, { steps: 5 }); await s.page.mouse.up();
    const en = (await s.fr.evaluate(() => SOFframe.state().page.en)) || {};
    assert.ok(en.process && en.process.d > 0, JSON.stringify(en));
    await s.ctx.close();
  });

  test(env + ': Margins steppers and Reset', async () => {
    const s = await open(env);
    await tap(s, '#ib [data-mg="top"] [data-a="up"]');
    await tap(s, '#ib [data-mg="side"] [data-a="up"]');
    const m = (await s.fr.evaluate(() => SOFframe.state().site.margins) || {})[env] || {};
    assert.ok(m.top > 0 && m.side > 0, JSON.stringify(m));
    assert.strictEqual(await s.page.isVisible('#ib [data-mg="width"]'), env === 'desktop', 'text width is a desktop-only margin');
    await tap(s, '#mgReset');
    const m2 = (await s.fr.evaluate(() => SOFframe.state().site.margins) || {})[env] || {};
    assert.ok(!m2.top && !m2.side, JSON.stringify(m2));
    await s.ctx.close();
  });
}

test('desktop: the curve handle keeps its pointer for the whole drag (captured on the svg, which is not rebuilt)', async () => {
  const s = await open('desktop');
  await s.page.$eval('#bz', (e) => e.scrollIntoView({ block: 'center' }));
  const h = await s.page.locator('#bz circle[data-h="0"]').elementHandle();
  const c = await h.boundingBox();
  await s.page.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await s.page.mouse.down();
  await s.page.mouse.move(c.x + 30, c.y - 20, { steps: 3 });
  assert.ok(await s.page.$eval('#bz', (e) => e.hasPointerCapture(1)), 'the svg holds the pointer mid-drag');
  await s.page.mouse.move(c.x + 40, c.y - 30, { steps: 3 });
  assert.ok(await h.evaluate((e) => e.isConnected), 'the handle is still the same element after several moves');
  await s.page.mouse.up();
  const bez = (await site(s)).ix.bez;
  assert.ok(bez[0] > 0.45 && bez[1] > 0, JSON.stringify(bez));
  await s.ctx.close();
});

test('phone: sections fold with a tap on the title inside the sheet, and the fold survives a reload', async () => {
  const s = await open('phone');
  await tap(s, '#ib>.sec[data-k="type"]>h3 .t');
  assert.ok(await s.page.$eval('#ib>.sec[data-k="type"]', (e) => e.classList.contains('closed')));
  await s.page.reload();
  await s.page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  assert.ok(await s.page.$eval('#ib>.sec[data-k="type"]', (e) => e.classList.contains('closed')));
  assert.strictEqual(await s.page.$eval('#ib>.sec[data-k="type"]>h3', (e) => e.getAttribute('aria-expanded')), 'false');
  await s.ctx.close();
});

test('phone: every visible button, input and grip in the sheet is at least 40px tall, with every Page section open', async () => {
  const s = await open('phone');
  await s.page.$$eval('#ib>.sec.closed>h3 .t', (t) => t.forEach((e) => e.click()));
  assert.strictEqual(await s.page.$$eval('#ib>.sec.closed', (x) => x.length), 0, 'all sections open');
  await s.fr.evaluate(() => SOFframe.setTip('process', 'A label')); // one open label in the Info labels list: its heading, field and buttons count too
  await s.page.waitForSelector('#ib [data-tipo="0"]');
  await s.page.$eval('#ib [data-tipo="0"]', (e) => e.click());
  await s.page.waitForSelector('#ib .tl li.open textarea');
  const small = await s.page.$$eval('#ib button, #ib input, #ib textarea, #ib .grip, #grab', (els) => els
    .filter((e) => (e.offsetParent || e.id === 'grab') && e.getBoundingClientRect().height > 0)
    .map((e) => ({ n: e.tagName + '.' + e.className + '#' + e.id, h: e.getBoundingClientRect().height }))
    .filter((r) => r.h < 40 - 0.01));
  assert.deepStrictEqual(small, [], 'controls under 40px: ' + JSON.stringify(small));
  const bar = await s.page.$eval('#ib .tlx .rw:not(.rul) .bar', (e) => { const r = getComputedStyle(e, '::before'); return parseFloat(r.height) || 0; });
  assert.ok(bar >= 40, 'timeline bar hit area is ' + bar);
  await s.ctx.close();
});

test('phone: a bar that ends at the far right does not make the timeline scroll sideways', async () => {
  const s = await open('phone');
  const m = await s.page.$eval('#ib .tlx .rw:not(.rul) .bar', (b) => { b.style.left = 'calc(100% - 6px)'; b.style.width = '6px'; const t = b.closest('#tlx'); return { sw: t.scrollWidth, cw: t.clientWidth }; });
  assert.ok(m.sw <= m.cw, 'timeline scrolls sideways: ' + JSON.stringify(m));
  await s.ctx.close();
});

test('phone: a section moves with a real drag on its grip, renumbers, and keeps the order across a reload', async () => {
  const s = await open('phone');
  const order = () => s.page.$$eval('#ib>.sec', (x) => x.map((d) => d.getAttribute('data-k')));
  const nums = () => s.page.$$eval('#ib>.sec>h3 b', (x) => x.map((d) => d.textContent));
  await s.page.$$eval('#ib>.sec:not(.closed)>h3 .t', (t) => t.forEach((e) => e.click())); // fold all so the drag stays on screen
  assert.deepStrictEqual(await order(), ['type', 'tips', 'hover', 'entrance', 'margins']);
  await s.page.$eval('#ib>.sec:first-of-type .grip', (e) => e.scrollIntoView({ block: 'center' }));
  const g = await s.page.locator('#ib>.sec:first-of-type .grip').boundingBox();
  const x = g.x + g.width / 2, y = g.y + g.height / 2;
  await s.page.mouse.move(x, y); await s.page.mouse.down();
  await s.page.mouse.move(x, y + 120, { steps: 12 }); await s.page.mouse.up();
  const after = await order();
  assert.notStrictEqual(after[0], 'type', 'the first section moved down: ' + after);
  assert.deepStrictEqual(await nums(), ['01', '02', '03', '04', '05']);
  assert.deepStrictEqual(await s.page.evaluate(() => JSON.parse(localStorage.getItem('sof-edit-sections')).order.page), after);
  await s.page.reload();
  await s.page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  assert.deepStrictEqual(await order(), after, 'order kept after a reload');
  await s.ctx.close();
});

test('desktop: a page whose hover is glow shows Fill pressed and keeps glow in the model', async () => {
  const s = await open('desktop');
  await s.fr.evaluate(() => SOFframe.setIx({ hover: 'glow' }, false));
  await s.page.evaluate(() => SOFinsp.refresh());
  assert.strictEqual(await s.page.getAttribute('#ib [data-hover="fill"]', 'aria-pressed'), 'true');
  assert.strictEqual((await site(s)).ix.hover, 'glow');
  await s.ctx.close();
});
