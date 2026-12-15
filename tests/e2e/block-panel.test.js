'use strict';
/* The inspector's Block mode (it replaced the floating block toolbar): every control group is driven by a real mouse click at screen
   coordinates, on desktop and in the phone's bottom sheet, and the page model must change. */
const test = require('node:test');
const assert = require('node:assert');
const { devices } = require('playwright');
const { serve, browser, SITE } = require('../helpers.js');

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
  return { ctx, page, fr, env };
}
/* select blocks the way a tap would (through the frame), then wait for the inspector to show them; on phone the sheet slides up */
async function pick(s, ...ids) {
  await s.fr.evaluate((i) => SOFframe.select(i), ids);
  await s.page.waitForFunction(() => document.querySelector('#kick').textContent !== 'Page');
  if (s.env === 'phone') { await s.page.waitForFunction(() => document.querySelector('#insp').classList.contains('open') && !document.querySelector('#ib').inert); await s.page.waitForTimeout(450); }
}
const state = (s) => s.fr.evaluate(() => SOFframe.state());
const sel = (s) => s.fr.evaluate(() => SOFframe.selected());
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
const A = (a) => '#ib [data-a="' + a + '"]';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

for (const env of ['desktop', 'phone']) {
  test(env + ': selecting a block shows Block mode with its kind as the title, and an empty selection brings Page back', async () => {
    const s = await open(env);
    assert.strictEqual(await s.page.textContent('#kick'), 'Page');
    await pick(s, 'process');
    assert.strictEqual(await s.page.textContent('#kick'), 'Block');
    assert.strictEqual(await s.page.textContent('#ttl'), 'Heading');
    assert.deepStrictEqual(await s.page.$$eval('#ib>.sec', (x) => x.map((d) => d.getAttribute('data-k'))), ['size', 'style', 'info', 'arrange']);
    assert.ok(!(await s.page.$('#sof-tb')) && !(await s.fr.$('#sof-tb')), 'no floating block toolbar');
    await pick(s, 'step-live');
    assert.strictEqual(await s.page.textContent('#ttl'), 'Subheading');
    await pick(s, 'process', 'start-here');
    assert.strictEqual(await s.page.textContent('#kick'), 'Selection');
    assert.ok((await s.page.textContent('#ttl')).includes('Heading') && (await s.page.textContent('#ttl')).includes('× 2'));
    await s.fr.evaluate(() => SOFframe.select([]));
    await s.page.waitForFunction(() => document.querySelector('#kick').textContent === 'Page');
    assert.ok(await s.page.$('#ib [data-style="heading"]'), 'the Page sections are back');
    await s.ctx.close();
  });

  test(env + ': Size −/+, own size, Make every, and Select every', async () => {
    const s = await open(env);
    await pick(s, 'process');
    const px = async () => (await s.page.textContent('#ib [data-r=px]')).trim();
    const base = parseInt(await px(), 10);
    assert.ok(!(await s.page.isVisible('#ib [data-r=own]')), 'no own-size hint yet');
    await tap(s, A('up'));
    assert.strictEqual(await px(), base + 1 + 'px');
    assert.strictEqual((await state(s)).page[env].process.size, base + 1);
    assert.ok(await s.page.isVisible('#ib [data-r=own]'), 'own size hint');
    assert.ok(await s.page.$eval('#ib .stp output', (e) => e.classList.contains('ov')));
    await tap(s, A('dn')); await tap(s, A('dn'));
    assert.strictEqual((await state(s)).page[env].process.size, base - 1);
    await tap(s, A('setall'));
    assert.strictEqual((await state(s)).site.styles[env].heading, base - 1);
    assert.ok(!(await s.page.isVisible('#ib [data-r=own]')), 'applied to all: back to the style size');
    await tap(s, A('all'));
    assert.deepStrictEqual((await sel(s)).sort(), ['music-curation', 'process', 'setlists', 'start-here']);
    assert.strictEqual(await s.page.textContent('#kick'), 'Selection');
    await s.ctx.close();
  });

  test(env + ': Bold, Italic and the three alignments, and Edit text', async () => {
    const s = await open(env);
    await pick(s, 'a-sound-identity-for');
    await tap(s, A('b'));
    assert.strictEqual((await state(s)).page.fmt['a-sound-identity-for'].b, true);
    assert.strictEqual(await s.page.getAttribute(A('b'), 'aria-pressed'), 'true');
    await tap(s, A('i'));
    assert.strictEqual((await state(s)).page.fmt['a-sound-identity-for'].i, true);
    await tap(s, A('al-center'));
    assert.strictEqual((await state(s)).page.fmt['a-sound-identity-for'].al, 'center');
    assert.strictEqual(await s.page.getAttribute(A('al-center'), 'aria-pressed'), 'true');
    await tap(s, A('al-right'));
    assert.strictEqual((await state(s)).page.fmt['a-sound-identity-for'].al, 'right');
    assert.strictEqual(await s.page.getAttribute(A('al-center'), 'aria-pressed'), 'false');
    await tap(s, A('al-left'));
    assert.strictEqual((await state(s)).page.fmt['a-sound-identity-for'].al, 'left');
    await tap(s, A('b'));
    assert.ok(!(await state(s)).page.fmt['a-sound-identity-for'].b, 'Bold toggles off');
    await tap(s, A('edit'));
    await s.page.waitForSelector('#ib [data-a=done]');
    assert.ok(await s.fr.evaluate(() => !!SOFframe.editing()), 'Edit text enters typing');
    await s.ctx.close();
  });

  test(env + ': Duplicate, Delete and Reset', async () => {
    const s = await open(env);
    await pick(s, 'process');
    assert.ok(await s.page.isDisabled(A('reset')), 'nothing to reset yet');
    await tap(s, A('up'));
    assert.ok(await s.page.isEnabled(A('reset')));
    await tap(s, A('reset'));
    assert.ok(!(await state(s)).page[env].process, 'Reset puts the block back');
    await tap(s, A('dup'));
    assert.deepStrictEqual(await sel(s), ['process-copy']);
    assert.strictEqual(await s.fr.evaluate(() => document.querySelectorAll('body>main#info [data-b="process-copy"]').length), 1);
    await tap(s, A('del'));
    assert.strictEqual(await s.fr.evaluate(() => document.querySelectorAll('body>main#info [data-b="process-copy"]').length), 0);
    assert.deepStrictEqual(await sel(s), []);
    await s.page.waitForFunction(() => document.querySelector('#kick').textContent === 'Page');
    await s.ctx.close();
  });

  test(env + ': Group and Ungroup, and Open / Close by default', async () => {
    const s = await open(env);
    await pick(s, 'process', 'start-here');
    assert.ok(await s.page.isVisible(A('group')) && !(await s.page.isVisible(A('ungroup'))));
    await tap(s, A('group'));
    assert.strictEqual((await state(s)).page.groups.length, 1);
    assert.ok(await s.page.isVisible(A('ungroup')) && !(await s.page.isVisible(A('group'))));
    await tap(s, A('ungroup'));
    assert.strictEqual((await state(s)).page.groups.length, 0);
    await pick(s, 'step-live');
    const label = async () => (await s.page.textContent(A('open'))).trim();
    const was = await s.fr.evaluate(() => { const e = document.querySelector('body>main#info [data-b="step-live"]'); return e.hasAttribute('data-ed-open') ? e.getAttribute('data-ed-open') === '1' : e.hasAttribute('open'); });
    assert.strictEqual(await label(), was ? 'Close by default' : 'Open by default');
    await tap(s, A('open'));
    assert.strictEqual(await s.fr.evaluate(() => document.querySelector('body>main#info [data-b="step-live"]').getAttribute('data-ed-open')), was ? '0' : '1');
    assert.strictEqual(await label(), was ? 'Open by default' : 'Close by default');
    await tap(s, A('open'));
    assert.strictEqual(await s.fr.evaluate(() => document.querySelector('body>main#info [data-b="step-live"]').getAttribute('data-ed-open')), was ? '1' : '0');
    await pick(s, 'process');
    assert.ok(!(await s.page.isVisible(A('open'))), 'only dropdowns have it');
    await s.ctx.close();
  });

  test(env + ': Replace image opens the file chooser and swaps the picture; Choose audio does the same for a player', async () => {
    const s = await open(env);
    await s.fr.evaluate(() => SOFframe.select(['step-live']));
    await s.page.click('#addBtn');
    const [fc] = await Promise.all([s.page.waitForEvent('filechooser'), s.page.click('#add [data-k="image"]')]);
    await fc.setFiles({ name: 'a.png', mimeType: 'image/png', buffer: png });
    await s.fr.waitForSelector('figure.ed-img[data-b="image"] img[src^="data:image/"]');
    await pick(s, 'image');
    assert.strictEqual(await s.page.textContent('#ttl'), 'Image');
    assert.deepStrictEqual(await s.page.$$eval('#ib>.sec', (x) => x.map((d) => d.getAttribute('data-k'))), ['media', 'info', 'arrange']);
    const before = await s.fr.$eval('[data-b="image"] img', (i) => i.src);
    const [fc2] = await Promise.all([s.page.waitForEvent('filechooser'), tap(s, A('img'))]);
    const png2 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFUlEQVR42mP8z8Dwn4EIwDiqkL4KAHFSBAFr+Hn1AAAAAElFTkSuQmCC', 'base64');
    await fc2.setFiles({ name: 'b.png', mimeType: 'image/png', buffer: png2 });
    await s.fr.waitForFunction((b) => document.querySelector('[data-b="image"] img').src !== b, before);
    await s.fr.evaluate(() => SOFframe.select(['image']));
    await s.fr.evaluate(() => SOFframe.select(['step-live']));
    await s.page.click('#addBtn');
    const [fc3] = await Promise.all([s.page.waitForEvent('filechooser'), s.page.click('#add [data-k="player"]')]);
    await fc3.setFiles({ name: 'Tune one.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('ID3fakeaudio') });
    await s.fr.waitForSelector('.mp[data-b="player"] audio[src^="data:audio/mpeg"]', { state: 'attached' });
    await pick(s, 'player');
    assert.strictEqual(await s.page.textContent('#ttl'), 'Mini player');
    const [fc4] = await Promise.all([s.page.waitForEvent('filechooser'), tap(s, A('aud'))]);
    await fc4.setFiles({ name: 'Other.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('ID3other') });
    await s.fr.waitForFunction(() => document.querySelector('.mp .mn').textContent === 'Other');
    await s.ctx.close();
  });

  test(env + ': a block with an entrance shows Delay and Duration fields and Remove', async () => {
    const s = await open(env);
    await pick(s, 'process');
    assert.ok(!(await s.page.$('#ib [data-en="d"]')), 'no Entrance section without an entrance');
    await s.fr.evaluate(() => SOFframe.setEn('process', { d: 200, t: 400 }));
    await s.page.waitForSelector('#ib [data-en="d"]');
    assert.strictEqual(await s.page.inputValue('#ib [data-en="d"]'), '200');
    assert.strictEqual(await s.page.inputValue('#ib [data-en="t"]'), '400');
    await tap(s, '#ib [data-en="d"]');
    await s.page.keyboard.press('Control+A'); await s.page.keyboard.type('350'); await s.page.keyboard.press('Tab');
    assert.deepStrictEqual((await state(s)).page.en.process, { d: 350, t: 400 });
    await tap(s, '#ib [data-en="d"]');
    await s.page.keyboard.press('Control+A'); await s.page.keyboard.press('Backspace'); await s.page.keyboard.press('Tab');
    assert.deepStrictEqual((await state(s)).page.en.process, { d: 350, t: 400 }, 'an empty field keeps the value');
    await tap(s, '#ib [data-en="t"]');
    await s.page.keyboard.press('Control+A'); await s.page.keyboard.type('10'); await s.page.keyboard.press('Tab');
    assert.deepStrictEqual((await state(s)).page.en.process, { d: 350, t: 50 }, 'duration is at least 50');
    await tap(s, '#ib [data-en="d"]');
    await s.page.keyboard.press('Control+A'); await s.page.keyboard.type('-20'); await s.page.keyboard.press('Tab');
    assert.deepStrictEqual((await state(s)).page.en.process, { d: 0, t: 50 }, 'delay is at least 0');
    await tap(s, '#ib [data-en="off"]');
    assert.ok(!(await state(s)).page.en, 'Remove drops the entrance');
    await s.page.waitForFunction(() => !document.querySelector('#ib [data-en="d"]'));
    await s.ctx.close();
  });
}

test('phone: the block stays above the sheet, and the sheet closes again when the selection is cleared', async () => {
  const s = await open('phone');
  await pick(s, 'start-here');
  const r = await s.page.evaluate(() => {
    const f = document.querySelector('#fr').getBoundingClientRect(), z = window.SOFshell.zoom;
    const e = document.querySelector('#fr').contentDocument.querySelector('[data-b="start-here"]').getBoundingClientRect();
    return { top: f.top + e.top * z, bottom: f.top + e.bottom * z, sheet: document.querySelector('#insp').getBoundingClientRect().top };
  });
  assert.ok(r.bottom <= r.sheet + 1 && r.bottom > 0, 'block bottom ' + r.bottom + ' above the sheet ' + r.sheet);
  await s.fr.evaluate(() => SOFframe.select([]));
  await s.page.waitForFunction(() => !document.querySelector('#insp').classList.contains('open'));
  await s.ctx.close();
});

test('phone: every visible button and input in Block mode is at least 40px tall, with every section open', async () => {
  const s = await open('phone');
  for (const ids of [['step-live'], ['process'], ['setlist-fine-dining']]) {
    await pick(s, ...ids);
    if (ids[0] === 'process') { await s.fr.evaluate(() => SOFframe.setEn('process', { d: 100, t: 300 })); await s.page.waitForSelector('#ib [data-en="d"]'); }
    await s.page.$$eval('#ib>.sec.closed>h3 .t', (t) => t.forEach((e) => e.click()));
    const small = await s.page.$$eval('#ib button, #ib input, #ib textarea, #ib .grip', (els) => els
      .filter((e) => e.offsetParent && e.getBoundingClientRect().height > 0)
      .map((e) => ({ n: e.tagName + '.' + e.className + '[' + (e.getAttribute('data-a') || '') + ']', h: e.getBoundingClientRect().height }))
      .filter((r) => r.h < 40 - 0.01));
    assert.deepStrictEqual(small, [], 'controls under 40px: ' + JSON.stringify(small));
  }
  await s.ctx.close();
});
