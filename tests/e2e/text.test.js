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
  desktop: { opts: { viewport: { width: 1600, height: 1100 } } },
  phone: { opts: Object.assign({}, devices['iPhone 13']) },
};
const P = 'a-sound-identity-for';
async function open(env) {
  const b = await browser();
  const ctx = await b.newContext(env.opts);
  const page = await ctx.newPage();
  await page.goto(srv.url + '/edit/#services');
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  const fr = page.frames().find((f) => f.url().endsWith('/services'));
  await fr.waitForFunction(() => window.SOFframe && window.SOFframe.edit && document.querySelector('[data-b=process]'));
  return { ctx, page, fr };
}
const st = (s) => s.fr.evaluate(() => SOFframe.state());
const editing = (s) => s.fr.evaluate(() => SOFframe.editing());
/* Block actions are the inspector's Block panel buttons (#ib [data-a], in the shell); while typing the Typing panel's buttons answer in the same place */
const act = (s, a) => s.fr.evaluate((x) => { const b = document.querySelector('#sof-tb [data-a="' + x + '"]') || parent.document.querySelector('#ib [data-a="' + x + '"]'); if (!b || b.disabled || b.closest('[hidden]')) return false; b.click(); return true; }, a);
const has = (s, a) => s.fr.evaluate((x) => { const b = document.querySelector('#sof-tb [data-a="' + x + '"]') || parent.document.querySelector('#ib [data-a="' + x + '"]'); return !!b && !b.disabled && !b.closest('[hidden]'); }, a);
/* select the first occurrence of `word` inside block id */
const pick = (s, id, word) => s.fr.evaluate(([id, w]) => {
  const el = document.querySelector('[data-b="' + id + '"]');
  const tw = document.createTreeWalker(el, 4); let n;
  while ((n = tw.nextNode())) {
    const i = n.nodeValue.indexOf(w);
    if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + w.length); const g = getSelection(); g.removeAllRanges(); g.addRange(r); return true; }
  }
  return false;
}, [id, word]);
/* centre of block id in shell-page coordinates */
async function centre(s, id) {
  const r = await s.fr.evaluate((id) => {
    const el = document.querySelector('[data-b="' + id + '"]'); el.scrollIntoView({ block: 'center' });
    const b = el.getBoundingClientRect(); return { x: b.left + Math.min(b.width, 200) / 2, y: b.top + b.height / 2 };
  }, id);
  const f = await s.page.evaluate(() => { const b = document.querySelector('#fr').getBoundingClientRect(); return { l: b.left, t: b.top, k: b.width / document.querySelector('#fr').offsetWidth }; });
  return { x: f.l + r.x * f.k, y: f.t + r.y * f.k };
}
async function enter(s, id) {
  const c = await centre(s, id);
  await s.page.mouse.dblclick(c.x, c.y);
  await s.fr.waitForFunction((id) => SOFframe.editing() === id, id);
}
const text = async (s, id) => (await st(s)).text[id];

test('desktop: double-click enters editing; the inspector switches to Typing; Done restores the Block panel', async () => {
  const s = await open(ENVS.desktop);
  await enter(s, P);
  assert.strictEqual(await s.fr.evaluate((id) => document.querySelector('[data-b="' + id + '"]').getAttribute('contenteditable'), P), 'true');
  for (const a of ['b', 'i', 'u', 'accent', 'linkok', 'clear', 'al-left', 'al-center', 'al-right', 'done']) assert.ok(await has(s, a), a);
  assert.deepStrictEqual(await s.page.evaluate(() => [document.querySelector('#kick').textContent, document.querySelector('#ttl').textContent]), ['Typing', 'Body text']);
  assert.strictEqual(await s.page.evaluate(() => [].map.call(document.querySelectorAll('#ib>.sec>h3 .t'), (t) => t.textContent).join()), 'Format,Link,Info label');
  assert.ok(await s.page.evaluate(() => /Highlight some words/.test(document.querySelector('#ib').textContent)), 'Info label placeholder');
  assert.ok(!(await has(s, 'up')), 'no Block panel controls while typing');
  assert.strictEqual(await s.fr.$('#sof-tb'), null, 'no floating text bar');
  assert.ok(await act(s, 'done'));
  assert.strictEqual(await editing(s), null);
  assert.strictEqual(await s.page.evaluate(() => document.querySelector('#kick').textContent), 'Block');
  assert.ok(await has(s, 'up'), 'the Block panel is still there');
  assert.strictEqual(await s.fr.evaluate((id) => document.querySelector('[data-b="' + id + '"]').hasAttribute('contenteditable'), P), false);
  await s.ctx.close();
});

test('desktop: Escape and tapping outside end editing; Edit button enters it', async () => {
  const s = await open(ENVS.desktop);
  await s.fr.evaluate((id) => SOFframe.select([id]), P);
  await s.fr.waitForFunction(() => parent.document.querySelector('#ib [data-a=edit]'));
  assert.ok(await act(s, 'edit'));
  assert.strictEqual(await editing(s), P);
  await s.page.keyboard.press('Escape');
  assert.strictEqual(await editing(s), null);
  await enter(s, P);
  const o = await s.fr.evaluate(() => { const b = document.querySelector('#info h1').getBoundingClientRect(); return { x: b.left + 5, y: b.top + 5 }; });
  const f = await s.page.evaluate(() => { const b = document.querySelector('#fr').getBoundingClientRect(); return [b.left, b.top]; });
  await s.page.mouse.click(f[0] + 2, f[1] + 2); // empty page margin
  assert.strictEqual(await editing(s), null);
  void o;
  await s.ctx.close();
});

test('bold gives <b>, accent gives span.accent (toggles off), no editing attributes leak', async () => {
  const s = await open(ENVS.desktop);
  await enter(s, P);
  await pick(s, P, 'Music');
  assert.ok(await act(s, 'b'));
  let t = await text(s, P);
  assert.ok(t.includes('<b>Music</b>'), t);
  assert.ok(!/contenteditable|spellcheck/.test(t), t);
  await pick(s, P, 'curated');
  assert.ok(await act(s, 'accent'));
  t = await text(s, P);
  assert.ok(t.includes('<span class="accent">curated</span>'), t);
  await pick(s, P, 'curated');
  assert.ok(await act(s, 'accent'));
  assert.ok(!(await text(s, P)).includes('curated</span>'));
  await pick(s, P, 'close');
  assert.ok(await act(s, 'i'));
  await pick(s, P, 'open');
  assert.ok(await act(s, 'u'));
  t = await text(s, P);
  assert.ok(t.includes('<i>close</i>') && t.includes('<u>open</u>'), t);
  await s.ctx.close();
});

test('link field: https auto-prefix with target/rel, mailto prefix without, Remove', async () => {
  const s = await open(ENVS.desktop);
  await enter(s, P);
  await pick(s, P, 'Music');
  await s.page.fill('#ib .lnkr input', 'soundoff.fm');
  assert.ok(await act(s, 'linkok'));
  let t = await text(s, P);
  assert.ok(t.includes('<a href="https://soundoff.fm" target="_blank" rel="noopener noreferrer">Music</a>'), t);
  await pick(s, P, 'curated');
  await s.page.fill('#ib .lnkr input', 'hi@soundoff.fm');
  await s.page.press('#ib .lnkr input', 'Enter');
  t = await text(s, P);
  assert.ok(t.includes('<a href="mailto:hi@soundoff.fm">curated</a>'), t);
  await pick(s, P, 'Music');
  assert.ok(await act(s, 'unlink'));
  assert.ok(!(await text(s, P)).includes('https://soundoff.fm'));
  await s.ctx.close();
});

test('Clear removes bold, link-free formatting and accent', async () => {
  const s = await open(ENVS.desktop);
  await enter(s, P);
  await pick(s, P, 'Music');
  await act(s, 'b'); await pick(s, P, 'Music'); await act(s, 'accent');
  let t = await text(s, P);
  assert.ok(t.includes('<b>') && t.includes('accent">'), t);
  await pick(s, P, 'Music');
  assert.ok(await act(s, 'clear'));
  t = await text(s, P);
  assert.ok(!t.includes('<b>'), t);
  assert.ok(t.includes('</span> Music open'), t);
  await s.ctx.close();
});

test('align centre sets shared fmt.al on both screens; heading Enter blocked, paragraph Enter inserts <br>, paste is plain', async () => {
  const s = await open(ENVS.desktop);
  await enter(s, P);
  assert.ok(await act(s, 'al-center'));
  let m = await st(s);
  assert.strictEqual(m.page.fmt[P].al, 'center');
  assert.strictEqual(await editing(s), P);
  assert.strictEqual(await s.page.getAttribute('#ib [data-a=al-center]', 'aria-pressed'), 'true');
  await pick(s, P, 'Music');
  await s.fr.evaluate(() => { const g = getSelection(); g.collapseToEnd(); });
  await s.page.keyboard.press('Enter');
  let t = await text(s, P);
  assert.ok(/Music<br>\s?open/.test(t) || t.includes('<br>'), t);
  // paste html -> plain text only
  await s.fr.evaluate((id) => {
    const dt = new DataTransfer(); dt.setData('text/html', '<b>BOLDY</b>'); dt.setData('text/plain', 'plainly');
    document.querySelector('[data-b="' + id + '"]').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, P);
  t = await text(s, P);
  assert.ok(t.includes('plainly') && !t.includes('BOLDY') && !/<b>plainly/.test(t), t);
  await act(s, 'done');
  // heading: Enter blocked (deselect so the block toolbar is not over the heading)
  await s.fr.evaluate(() => SOFframe.select([]));
  await enter(s, 'music-curation');
  const before = await s.fr.evaluate(() => document.querySelector('[data-b=music-curation]').innerHTML);
  await s.fr.evaluate(() => { const e = document.querySelector('[data-b=music-curation]'); const r = document.createRange(); r.setStart(e.firstChild, 3); r.collapse(true); const g = getSelection(); g.removeAllRanges(); g.addRange(r); });
  await s.page.keyboard.press('Enter');
  assert.strictEqual(await s.fr.evaluate(() => document.querySelector('[data-b=music-curation]').innerHTML), before);
  await s.ctx.close();
});

test('dragging inside an editing block selects text and does not move it', async () => {
  const s = await open(ENVS.desktop);
  await enter(s, P);
  const c = await centre(s, P);
  await s.page.mouse.move(c.x - 40, c.y); await s.page.mouse.down(); await s.page.mouse.move(c.x + 40, c.y + 2, { steps: 5 }); await s.page.mouse.up();
  const m = await st(s);
  assert.ok(!m.page.desktop[P]);
  assert.ok(await s.fr.evaluate(() => getSelection().toString().length > 0));
  await s.ctx.close();
});

test('duplicating an edited block gives a new unique data-b with no editing attributes', async () => {
  const s = await open(ENVS.desktop);
  await enter(s, P);
  await pick(s, P, 'Music'); await act(s, 'b');
  await act(s, 'done');
  await s.fr.evaluate((id) => SOFframe.select([id]), P);
  await s.fr.waitForFunction(() => parent.document.querySelector('#ib [data-a=dup]'));
  assert.ok(await act(s, 'dup'));
  const ids = await s.fr.evaluate(() => SOFframe.blocks());
  assert.strictEqual(new Set(ids).size, ids.length);
  const copy = (await s.fr.evaluate(() => SOFframe.selected()))[0];
  assert.notStrictEqual(copy, P);
  assert.strictEqual(await s.fr.evaluate((id) => [].filter.call(document.querySelectorAll('[data-b="' + id + '"]'), (x) => !x.closest('.cl')).length, copy), 1);
  assert.strictEqual(await s.fr.evaluate((id) => document.querySelector('[data-b="' + id + '"]').hasAttribute('contenteditable'), copy), false);
  await s.fr.evaluate((id) => SOFframe.edit(id), copy);
  await pick(s, copy, 'curated'); await act(s, 'b');
  const m = await st(s);
  assert.ok(m.text[copy].includes('<b>curated</b>') && m.text[P].includes('<b>Music</b>'));
  await s.ctx.close();
});

test('subheading label editing: Enter blocked, typing lands in state().text', async () => {
  const s = await open(ENVS.desktop);
  await s.page.mouse.dblclick(...Object.values(await pointIn(s, 'step-listen', 'summary .lb>span')));
  await s.fr.waitForFunction(() => SOFframe.editing() === 'step-listen');
  assert.strictEqual(await s.fr.evaluate(() => document.querySelector('[data-b=step-listen] .lb>span').getAttribute('contenteditable')), 'true');
  assert.strictEqual(await s.fr.evaluate(() => document.querySelector('[data-b=step-listen]').open), true);
  await s.fr.evaluate(() => { const e = document.querySelector('[data-b=step-listen] .lb>span'); const r = document.createRange(); r.selectNodeContents(e); r.collapse(false); const g = getSelection(); g.removeAllRanges(); g.addRange(r); });
  await s.page.keyboard.press('Enter');
  await s.page.keyboard.type('X');
  const t = await text(s, 'step-listen');
  assert.ok(t.includes('<span>listenX</span>') && !t.includes('<br>') && !/contenteditable/.test(t), t);
  await s.ctx.close();
});

test('phone (iPhone 13): double-tap enters editing', async () => {
  const s = await open(ENVS.phone);
  const c = await centre(s, P);
  await s.page.touchscreen.tap(c.x, c.y);
  assert.strictEqual(await editing(s), null);
  await s.page.touchscreen.tap(c.x, c.y);
  await s.fr.waitForFunction((id) => SOFframe.editing() === id, P);
  assert.ok(await has(s, 'accent'));
  assert.ok(await act(s, 'done'));
  assert.strictEqual(await editing(s), null);
  await s.ctx.close();
});

/* dropdown body text (details>p) */
async function pointIn(s, id, sel) {
  const r = await s.fr.evaluate(([id, sel]) => {
    const el = document.querySelector('[data-b="' + id + '"] ' + sel); el.scrollIntoView({ block: 'center' });
    const b = el.getBoundingClientRect(); return { x: b.left + 20, y: b.top + b.height / 2 };
  }, [id, sel]);
  const f = await s.page.evaluate(() => { const b = document.querySelector('#fr').getBoundingClientRect(); return { l: b.left, t: b.top, k: b.width / document.querySelector('#fr').offsetWidth }; });
  return { x: f.l + r.x * f.k, y: f.t + r.y * f.k };
}
async function dbl(s, env, id, sel) {
  let c = await pointIn(s, id, sel);
  if (env === 'phone') { await s.page.touchscreen.tap(c.x, c.y); await s.page.waitForTimeout(80); c = await pointIn(s, id, sel); await s.page.touchscreen.tap(c.x, c.y); }
  else await s.page.mouse.dblclick(c.x, c.y);
}
const isOpen = (s, id) => s.fr.evaluate((id) => document.querySelector('[data-b="' + id + '"]').open, id);
const ceOf = (s, id) => s.fr.evaluate((id) => [].map.call(document.querySelector('[data-b="' + id + '"]').querySelectorAll('[contenteditable=true]'), (x) => x.tagName + (x.parentNode.tagName === 'DETAILS' ? '>' : '')).join(), id);

for (const env of ['desktop', 'phone']) {
  test(env + ': dropdown body paragraph is editable; open stays open; title still editable', async () => {
    const s = await open(ENVS[env]);
    const id = 'step-listen';
    await s.fr.evaluate((id) => { const d = document.querySelector('[data-b="' + id + '"]'); if (!d.open) d.querySelector('summary').click(); document.querySelector('[data-b="' + id + '"] summary .n').setAttribute('data-keep', '1'); }, id);
    await s.page.waitForTimeout(300);
    await dbl(s, env, id, 'p');
    await s.fr.waitForFunction((id) => SOFframe.editing() === id, id);
    assert.strictEqual(await ceOf(s, id), 'P>');
    assert.ok(await isOpen(s, id));
    await s.page.keyboard.press('End');
    await s.page.keyboard.press('Enter');
    await s.page.keyboard.type('second line');
    let t = await text(s, id);
    assert.match(t, /existing sound\.<br>second line/);
    assert.ok(/<summary>|<summary /.test(t) && t.includes('data-t="listen"'));
    assert.ok(!/contenteditable/.test(t));
    assert.ok(await isOpen(s, id));
    await pick(s, id, 'second');
    assert.ok(await act(s, 'accent'));
    assert.match(await text(s, id), /<span class="accent">second<\/span>/);
    await act(s, 'done');
    // title: default target, summary text only
    await dbl(s, env, id, 'summary .lb>span');
    await s.fr.waitForFunction((id) => SOFframe.editing() === id, id);
    assert.strictEqual(await ceOf(s, id), 'SPAN');
    await s.page.keyboard.press('End');
    await s.page.keyboard.type('X');
    t = await text(s, id);
    assert.match(t, /<span>listenX<\/span>/);
    assert.ok(t.includes('data-t="listenX"'));
    assert.ok(await isOpen(s, id));
    await act(s, 'done');
    await s.ctx.close();
  });

  test(env + ': setlist track list is editable; Enter inserts br; links survive; Edit button targets title', async () => {
    const s = await open(ENVS[env]);
    const id = 'setlist-fine-dining';
    await s.fr.evaluate((id) => { const d = document.querySelector('[data-b="' + id + '"]'); if (!d.open) d.querySelector('summary').click(); }, id);
    await s.page.waitForTimeout(300);
    await dbl(s, env, id, 'p');
    await s.fr.waitForFunction((id) => SOFframe.editing() === id, id);
    assert.strictEqual(await ceOf(s, id), 'P>');
    await s.page.keyboard.press('Control+Home');
    await s.page.keyboard.type('ZZ ');
    await s.page.keyboard.press('Enter');
    const t = await text(s, id);
    assert.match(t, /<p>ZZ <br>Interlude — Saul<br>/);
    assert.ok(t.includes('<a href="https://open.spotify.com/user/31xl5mr6bu62ktvg2p6vv5uovmdi/playlists" target="_blank" rel="noopener noreferrer">open on spotify</a>'));
    assert.ok(await isOpen(s, id));
    await act(s, 'done');
    await s.fr.evaluate((id) => SOFframe.select([id]), id);
    await s.fr.waitForFunction(() => parent.document.querySelector('#ib [data-a=edit]'));
    await act(s, 'edit');
    assert.strictEqual(await ceOf(s, id), 'SPAN');
    await s.ctx.close();
  });
}
