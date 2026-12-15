'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { serve, browser, mockGitHub, stylesBtn } = require('../helpers.js');

const ROOT = require('../helpers').SITE;
let srv;
test.before(async () => { srv = await serve(ROOT); });
test.after(async () => { await srv.close(); });

const P = 'a-sound-identity-for';
const frameOf = (page) => page.frames().find((f) => f.url().endsWith('/services'));
async function ready(page) {
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  const fr = frameOf(page);
  await fr.waitForFunction(() => window.SOFframe && window.SOFframe.history && document.querySelector('[data-b=process]'));
  await page.waitForFunction(() => SOFshell.draftsReady, null, { timeout: 8000 });
  return fr;
}
async function open(files) {
  const b = await browser();
  const ctx = await b.newContext({ viewport: { width: 1600, height: 1100 } });
  const page = await ctx.newPage();
  const gh = await mockGitHub(page, files || { 'services.html': fs.readFileSync(path.join(ROOT, 'services.html'), 'utf8') });
  await page.goto(srv.url + '/edit/#services');
  const fr = await ready(page);
  await page.evaluate(() => SOFshell.pinch(1, 640, 400));
  return { ctx, page, fr, gh };
}
const st = (s) => s.fr.evaluate(() => SOFframe.state());
const MENU = ['all', 'reset', 'group', 'ungroup'];
/* Select all, Group, Ungroup and Reset live in the ⋯ menu (#sof-mn on phone); open it once, then look there */
const openMenu = (s, x) => MENU.includes(x) ? s.fr.evaluate(() => { if (!document.querySelector('#sof-tb .mn,#sof-mn')) { const m = document.querySelector('#sof-tb [data-a="more"]'); if (m) m.click(); } }) : null;
const act = async (s, a) => { await openMenu(s, a); return s.fr.evaluate((x) => { const b = document.querySelector('#sof-tb [data-a="' + x + '"],#sof-mn [data-a="' + x + '"]'); if (!b) return false; b.click(); return true; }, a); };
const has = async (s, a) => { await openMenu(s, a); return s.fr.evaluate((x) => !!document.querySelector('#sof-tb [data-a="' + x + '"],#sof-mn [data-a="' + x + '"]'), a); };
const ids = (s) => s.fr.evaluate(() => SOFframe.blocks());
async function toScreen(s, x, y) {
  const o = await s.page.evaluate(() => { const r = document.querySelector('#fr').getBoundingClientRect(); return { l: r.left, t: r.top, z: SOFshell.zoom }; });
  return { x: o.l + x * o.z, y: o.t + y * o.z };
}
async function centre(s, id) {
  const r = await s.fr.evaluate((id) => {
    const el = document.querySelector('[data-b="' + id + '"]'); el.scrollIntoView({ block: 'center' });
    const b = el.getBoundingClientRect(); return { x: b.left + Math.min(b.width, 200) / 2, y: b.top + b.height / 2 };
  }, id);
  return toScreen(s, r.x, r.y);
}
async function drag(s, id, dx, dy) {
  const c = await centre(s, id);
  await s.page.mouse.move(c.x, c.y); await s.page.mouse.down();
  await s.page.mouse.move(c.x + dx, c.y + dy, { steps: 8 }); await s.page.mouse.up();
}
async function resizeBy(s, dx) {
  const h = await s.fr.evaluate(() => { const r = document.querySelector('#sof-ov .rz').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const c = await toScreen(s, h.x, h.y);
  await s.page.mouse.move(c.x, c.y); await s.page.mouse.down();
  await s.page.mouse.move(c.x - dx, c.y, { steps: 8 }); await s.page.mouse.up();
}
const undo = (s) => s.page.click('#undo');
const redo = (s) => s.page.click('#redo');
const pos = (s) => s.fr.evaluate(() => { const x = SOFframe.history.export(); return [x.i, x.stack.length]; });
const draft = (s) => s.page.evaluate(() => SOF.store.getDraft('services'));
const waitDraft = (s, n, at) => s.page.evaluate(async ([n, at]) => {
  for (let k = 0; k < 120; k++) { const d = await SOF.store.getDraft('services'); if (d && d.hist.stack.length >= n && (at == null || d.hist.i === at)) return true; await new Promise((r) => setTimeout(r, 50)); }
  throw new Error('no draft saved');
}, [n, at]);
const norm = (x) => JSON.stringify(x);

test('move, resize, bold: Undo x3 returns to the original, Redo x3 restores it', async () => {
  const s = await open();
  const orig = norm(await st(s));
  await drag(s, P, 60, 40);
  await resizeBy(s, 80);
  assert.ok(await act(s, 'b'));
  const final = norm(await st(s));
  assert.notStrictEqual(final, orig);
  assert.deepStrictEqual(await pos(s), [3, 4]);
  await undo(s); await undo(s); await undo(s);
  assert.strictEqual(norm(await st(s)), orig);
  assert.strictEqual(await s.page.$eval('#undo', (b) => b.disabled), true);
  await redo(s); await redo(s); await redo(s);
  assert.strictEqual(norm(await st(s)), final);
  assert.strictEqual(await s.page.$eval('#redo', (b) => b.disabled), true);
  await s.ctx.close();
});

test('a new action after Undo drops the redo branch; history is capped at 80', async () => {
  const s = await open();
  await s.fr.evaluate(() => SOFframe.select(['process']));
  for (let i = 0; i < 90; i++) await act(s, i % 2 ? 'dn' : 'up').then(() => s.fr.evaluate(() => SOFframe.select(['process'])));
  assert.strictEqual((await pos(s))[1], 80);
  await undo(s);
  await s.fr.evaluate(() => SOFframe.select(['process']));
  await act(s, 'i');
  assert.strictEqual(await s.page.$eval('#redo', (b) => b.disabled), true);
  await s.ctx.close();
});

test('Undo restores a Delete and a Duplicate (structure, not just layout)', async () => {
  const s = await open();
  const before = await ids(s);
  await s.fr.evaluate(() => SOFframe.select(['step-live']));
  assert.ok(await act(s, 'more')); assert.ok(await act(s, 'dup'));
  const afterDup = await ids(s);
  assert.strictEqual(afterDup.length, before.length + 1);
  const copy = afterDup.find((i) => before.indexOf(i) < 0);
  assert.strictEqual(afterDup.indexOf(copy), afterDup.indexOf('step-live') + 1);
  await s.fr.evaluate(() => SOFframe.select(['step-research']));
  assert.ok(await act(s, 'more')); assert.ok(await act(s, 'del'));
  assert.strictEqual((await ids(s)).includes('step-research'), false);
  await undo(s);
  assert.deepStrictEqual(await ids(s), afterDup, 'delete undone, in place');
  await undo(s);
  assert.deepStrictEqual(await ids(s), before, 'duplicate undone');
  await redo(s);
  assert.deepStrictEqual(await ids(s), afterDup);
  // the knockout clone was rebuilt to match
  await s.fr.waitForFunction((c) => !!document.querySelector('.cl [data-b="' + c + '"]'), copy);
  // a restored block still toggles (site.js delegation intact)
  await s.fr.evaluate(() => document.querySelector('[data-b="step-live"] summary').click());
  await s.ctx.close();
});

test('Open by default is undoable', async () => {
  const s = await open();
  await s.fr.evaluate(() => SOFframe.select(['step-live']));
  await act(s, 'more'); await act(s, 'open');
  assert.strictEqual(await s.fr.evaluate(() => document.querySelector('[data-b="step-live"]').getAttribute('data-ed-open')), '0');
  await undo(s);
  assert.strictEqual(await s.fr.evaluate(() => document.querySelector('[data-b="step-live"]').hasAttribute('data-ed-open')), false);
  await redo(s);
  assert.strictEqual(await s.fr.evaluate(() => document.querySelector('[data-b="step-live"]').getAttribute('data-ed-open')), '0');
  await s.ctx.close();
});

test('Undo restores text (and Redo reapplies it)', async () => {
  const s = await open();
  const original = await s.fr.evaluate((id) => document.querySelector('[data-b="' + id + '"]').innerHTML, P);
  const c = await centre(s, P);
  await s.page.mouse.dblclick(c.x, c.y);
  await s.fr.waitForFunction((id) => SOFframe.editing() === id, P);
  await s.page.keyboard.type(' HELLO');
  await s.fr.evaluate(() => document.querySelector('#sof-tb [data-a="done"]').click());
  await s.page.waitForFunction(() => !document.querySelector('#undo').disabled);
  const edited = await s.fr.evaluate((id) => document.querySelector('[data-b="' + id + '"]').innerHTML, P);
  assert.ok(edited.includes('HELLO'));
  await undo(s);
  assert.strictEqual(await s.fr.evaluate((id) => document.querySelector('[data-b="' + id + '"]').innerHTML.replace(/ contenteditable="[^"]*"| spellcheck="[^"]*"/g, ''), P), original);
  assert.strictEqual((await st(s)).text[P], undefined);
  await redo(s);
  assert.ok((await s.fr.evaluate((id) => document.querySelector('[data-b="' + id + '"]').innerHTML, P)).includes('HELLO'));
  assert.ok((await st(s)).text[P].includes('HELLO'));
  await s.ctx.close();
});

test('slider drags are one history step', async () => {
  const s = await open();
  await stylesBtn(s.page);
  await s.page.click('#ts details:nth-of-type(2) summary');
  await s.page.waitForSelector('#ixMs');
  await s.page.evaluate(() => { const r = document.querySelector('#ixMs'); [100, 200, 300, 400].forEach((v) => { r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); }); r.dispatchEvent(new Event('change', { bubbles: true })); });
  assert.strictEqual((await st(s)).site.ix.hoverMs, 400);
  assert.deepStrictEqual(await pos(s), [1, 2]);
  await undo(s);
  assert.strictEqual(((await st(s)).site.ix || {}).hoverMs, undefined);
  await s.ctx.close();
});

test('Ctrl+Z in the frame undoes a move; Ctrl+Z while typing in a text block does not trigger editor undo', async () => {
  const s = await open();
  const orig = norm((await st(s)).page);
  await drag(s, P, 50, 30);
  assert.notStrictEqual(norm((await st(s)).page), orig);
  await s.fr.evaluate(() => document.body.focus());
  await s.page.keyboard.press('Control+z');
  assert.strictEqual(norm((await st(s)).page), orig);
  await s.page.keyboard.press('Control+Shift+z');
  assert.notStrictEqual(norm((await st(s)).page), orig);
  // typing: native text undo, editor history untouched
  const c = await centre(s, P);
  await s.page.mouse.dblclick(c.x, c.y);
  await s.fr.waitForFunction((id) => SOFframe.editing() === id, P);
  const moved = norm((await st(s)).page), before = await pos(s);
  await s.page.keyboard.type('zzz');
  await s.page.keyboard.press('Control+z');
  assert.strictEqual(norm((await st(s)).page), moved, 'layout not undone');
  assert.strictEqual(await s.fr.evaluate(() => SOFframe.editing()), P, 'still editing');
  assert.ok(!(await s.fr.evaluate((id) => document.querySelector('[data-b="' + id + '"]').textContent, P)).includes('zzz'), 'native undo removed typing');
  assert.ok((await pos(s))[0] <= before[0] + 1);
  await s.ctx.close();
});

test('reload keeps a duplicated block, the edits and the history position', async () => {
  const s = await open();
  await s.fr.evaluate(() => SOFframe.select(['step-live']));
  await act(s, 'more'); await act(s, 'dup');
  await s.fr.evaluate(() => SOFframe.select(['process']));
  await act(s, 'b');
  await s.fr.evaluate(() => SOFframe.select([]));
  await drag(s, P, 40, 20);
  await undo(s);
  const want = { state: norm(await st(s)), ids: await ids(s), p: await pos(s) };
  assert.deepStrictEqual(want.p, [2, 4]);
  await waitDraft(s, 4, 2);
  const d = await draft(s);
  assert.strictEqual(d.baseSha.length, 40);
  await s.page.reload();
  const fr = await ready(s.page);
  s.fr = fr;
  assert.deepStrictEqual(await ids(s), want.ids);
  assert.strictEqual(norm(await st(s)), want.state);
  assert.deepStrictEqual(await pos(s), want.p);
  await redo(s);
  assert.notStrictEqual(norm(await st(s)), want.state);
  await s.ctx.close();
});

test('draft with a different baseSha: card offers Restore anyway / Discard and applies nothing until chosen', async () => {
  const files = { 'services.html': fs.readFileSync(path.join(ROOT, 'services.html'), 'utf8') };
  const s = await open(files);
  await s.fr.evaluate(() => SOFframe.select(['process']));
  await act(s, 'b');
  const edited = norm(await st(s));
  await waitDraft(s, 2);
  s.gh.advance({ 'services.html': files['services.html'] + '\n<!-- changed on GitHub -->' }); // a real commit: the editor reads main's head
  await s.page.reload();
  await s.page.waitForSelector('#draftCard:not([hidden])', { timeout: 8000 });
  const fr = frameOf(s.page); s.fr = fr;
  await fr.waitForFunction(() => window.SOFframe && window.SOFframe.history);
  assert.ok((await s.page.textContent('#draftCard')).includes('Restore anyway'));
  assert.ok((await s.page.textContent('#draftCard')).includes('Discard'));
  assert.deepStrictEqual((await st(s)).page.desktop, {}, 'nothing applied yet');
  assert.deepStrictEqual(await pos(s), [0, 1]);
  assert.ok(await draft(s), 'draft kept while the card is open');
  await s.page.click('#draftRestore');
  await s.page.waitForSelector('#draftCard', { state: 'hidden' });
  assert.strictEqual(norm(await st(s)), edited);
  // the draft now belongs to the new version: no card on the next reload
  await s.page.evaluate(() => SOFshell.flushDraft());
  await s.page.reload(); await ready(s.page);
  assert.strictEqual(await s.page.$eval('#draftCard', (e) => e.hidden), true);
  await s.ctx.close();
});

test('Discard drops the stale draft', async () => {
  const files = { 'services.html': fs.readFileSync(path.join(ROOT, 'services.html'), 'utf8') };
  const s = await open(files);
  await s.fr.evaluate(() => SOFframe.select(['process']));
  await act(s, 'b');
  await waitDraft(s, 2);
  s.gh.advance({ 'services.html': files['services.html'] + '\n' });
  await s.page.reload();
  await s.page.waitForSelector('#draftCard:not([hidden])', { timeout: 8000 });
  await s.page.click('#draftDiscard');
  await s.page.waitForSelector('#draftCard', { state: 'hidden' });
  s.fr = frameOf(s.page);
  assert.deepStrictEqual((await st(s)).page.fmt, {});
  assert.strictEqual(await draft(s), null);
  await s.ctx.close();
});

test('unknown sha (offline): the draft restores silently', async () => {
  const s = await open();
  await s.fr.evaluate(() => SOFframe.select(['process']));
  await act(s, 'b');
  await waitDraft(s, 2);
  const edited = norm(await st(s));
  await s.page.unroute('https://api.github.com/**');
  await s.page.route('https://api.github.com/**', (r) => r.abort());
  await s.page.reload();
  s.fr = await ready(s.page);
  assert.strictEqual(norm(await st(s)), edited);
  assert.strictEqual(await s.page.$eval('#draftCard', (e) => e.hidden), true);
  await s.ctx.close();
});

test('no test can reach the real network: unmocked api.github.com and other hosts are aborted', async () => {
  const b = await browser();
  const ctx = await b.newContext();
  const page = await ctx.newPage();
  await page.goto(srv.url + '/edit/#services');
  const r = await page.evaluate(() => Promise.all([
    fetch('https://api.github.com/rate_limit').then(() => 'reached', () => 'blocked'),
    fetch('https://example.com/').then(() => 'reached', () => 'blocked')]));
  assert.deepStrictEqual(r, ['blocked', 'blocked']);
  await ctx.close();
});

test('hide flushes the draft at once: pending text edit, no debounce wait, localStorage mirror, survives reload', async () => {
  const s = await open();
  await s.fr.evaluate(() => SOFframe.edit('process'));
  await drag(s, P, 40, 30); // a committed step so the draft has history
  await s.fr.evaluate(() => { const e = document.querySelector('[data-b=process]'); SOFframe.edit('process'); const t = document.querySelector('[data-b=process] [contenteditable=true]') || e; t.focus(); document.execCommand('insertText', false, 'FLUSHED'); });
  // hide immediately, well inside the 400 ms debounce and the 600 ms text pause
  await s.page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const mirror = await s.page.evaluate(() => JSON.parse(localStorage.getItem('sof-edit:draft:services') || 'null'));
  assert.ok(mirror, 'localStorage mirror written synchronously');
  assert.ok(JSON.stringify(mirror.state.text).includes('FLUSHED'), 'in-progress text edit is in the mirror');
  assert.ok(mirror.hist.stack.length >= 2);
  // pagehide too, then drop the IndexedDB copy to prove the reload reads the mirror
  await s.page.evaluate(() => dispatchEvent(new Event('pagehide')));
  await s.page.evaluate(() => new Promise((res) => { const r = indexedDB.deleteDatabase('sof-edit'); r.onsuccess = r.onerror = r.onblocked = () => res(); setTimeout(res, 500); }));
  await s.page.reload();
  const fr = await ready(s.page);
  const txt = await fr.evaluate(() => SOFframe.state().text);
  assert.ok(JSON.stringify(txt).includes('FLUSHED'));
  await s.ctx.close();
});

test('Restore anyway keeps a block that is new in the file; struct.apply on the newer source keeps it too', async () => {
  const s = await open();
  const all = await ids(s);
  const NEW = all[all.length - 1], GONE = all[0];
  assert.ok(NEW !== GONE);
  // a draft made against an older file: it did not know NEW, and the person deleted GONE
  const dr = await s.fr.evaluate(([NEW, GONE]) => {
    const st = SOFframe.state();
    st.struct.base = st.struct.base.filter((i) => i !== NEW);
    st.struct.order = st.struct.order.map((c) => c.filter((i) => i !== NEW && i !== GONE));
    return st;
  }, [NEW, GONE]);
  const h = await s.fr.evaluate(() => SOFframe.history.export());
  await s.page.evaluate(([dr, h]) => SOF.store.putDraft('services', { baseSha: 'old-sha', state: dr, hist: { stack: [dr, dr], i: 1 } }), [dr, h]);
  await s.page.reload();
  await s.page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  await s.page.waitForSelector('#draftRestore', { state: 'visible', timeout: 8000 });
  await s.page.click('#draftRestore');
  await s.page.waitForFunction(() => SOFshell.draftsReady);
  const fr = frameOf(s.page);
  const now = await fr.evaluate(() => SOFframe.blocks());
  assert.ok(now.includes(NEW), 'new block still in the editor');
  assert.ok(!now.includes(GONE), 'person-deleted block is gone');
  const r = await fr.evaluate(async ([NEW, GONE]) => {
    const html = await (await fetch('/services')).text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    SOF.struct.apply(doc, SOFframe.state().struct);
    return [!!doc.querySelector('[data-b="' + NEW + '"]'), !!doc.querySelector('[data-b="' + GONE + '"]')];
  }, [NEW, GONE]);
  assert.deepStrictEqual(r, [true, false]);
  await s.ctx.close();
});

test('tapping a page link (INFO) inside the editor does not leave the page being edited', async () => {
  const s = await open();
  await s.fr.evaluate(() => SOFframe.select(['process']));
  await act(s, 'b');
  await s.fr.evaluate(() => document.querySelector('header nav a[href="/info"]').click());
  await s.page.waitForTimeout(600);
  assert.ok(s.page.frames().some((f) => f.url().endsWith('/services')), 'frame still on services');
  assert.ok(!s.page.frames().some((f) => f.url().endsWith('/info')), 'frame did not go to info');
  assert.deepStrictEqual((await st(s)).page.fmt.process, { b: true });
  await s.page.waitForFunction(() => { const el = document.querySelector('#savedLbl'); return el && !el.hidden && el.textContent === 'Saved'; }, null, { timeout: 5000 });
  await s.ctx.close();
});

test('if the framed page navigates by itself, the editor follows and the last edits are kept as a draft', async () => {
  const s = await open();
  await s.fr.evaluate(() => SOFframe.select(['process']));
  await act(s, 'b'); // no wait: the pagehide flush must save it
  await s.fr.evaluate(() => { location.href = '/info'; });
  await s.page.waitForFunction(() => location.hash === '#info', null, { timeout: 5000 });
  const d = await draft(s);
  assert.ok(d, 'draft saved');
  assert.deepStrictEqual(d.state.page.fmt.process, { b: true });
  await s.ctx.close();
});
