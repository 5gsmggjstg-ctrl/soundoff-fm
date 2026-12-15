'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { devices } = require('playwright');
const { serve, browser, inspector } = require('../helpers.js');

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
  const fr = page.frames().find((f) => f.url().endsWith('/' + (hash || 'services')));
  await fr.waitForFunction(() => window.SOFframe && document.querySelector('[data-b=process]'));
  return { ctx, page, fr, screen: env.screen };
}
const st = (s) => s.fr.evaluate(() => SOFframe.state());
const sel = (s, ids) => s.fr.evaluate((i) => SOFframe.select(i), ids);
const MENU = ['all', 'reset', 'group', 'ungroup'];
/* Select all, Group, Ungroup and Reset live in the ⋯ menu (#sof-mn on phone); open it once, then look there */
const openMenu = (s, x) => MENU.includes(x) ? s.fr.evaluate(() => { if (!document.querySelector('#sof-tb .mn,#sof-mn')) { const m = document.querySelector('#sof-tb [data-a="more"]'); if (m) m.click(); } }) : null;
const act = async (s, a) => { await openMenu(s, a); return s.fr.evaluate((x) => { const b = document.querySelector('#sof-tb [data-a="' + x + '"],#sof-mn [data-a="' + x + '"]'); if (!b) return false; b.click(); return true; }, a); };
const has = async (s, a) => { await openMenu(s, a); return s.fr.evaluate((x) => !!document.querySelector('#sof-tb [data-a="' + x + '"],#sof-mn [data-a="' + x + '"]'), a); };
const addText = async (s) => { await s.page.click('#addBtn'); await s.page.click('#add [data-k=text]'); };
const cs = (s, q, prop) => s.fr.evaluate(([q, p]) => getComputedStyle(document.querySelector(q))[p], [q, prop]);
const B = (id) => 'body>main#info [data-b="' + id + '"]';
const openStyles = (s) => inspector(s.page); // the Page panel of the inspector (on a phone: the sheet, opened)

test('desktop: + twice on a heading overrides to 31 for desktop only; Apply to all sets the site style and clears overrides', async () => {
  const s = await open(ENVS.desktop);
  await sel(s, ['music-curation']);
  await s.fr.waitForSelector('#sof-tb');
  assert.ok(await act(s, 'up')); assert.ok(await act(s, 'up'));
  let m = await st(s);
  assert.strictEqual(m.page.desktop['music-curation'].size, 31);
  assert.deepStrictEqual(m.page.phone, {});
  assert.strictEqual(await cs(s, B('music-curation'), 'fontSize'), '31px');
  assert.strictEqual(await s.fr.evaluate(() => getComputedStyle(document.querySelector('#sof-tb [data-a=val]')).color), 'rgb(61, 139, 255)');
  assert.ok(await has(s, 'setall'));
  assert.ok(await act(s, 'setall'));
  m = await st(s);
  assert.strictEqual(m.site.styles.desktop.heading, 31);
  assert.strictEqual(m.page.desktop['music-curation'], undefined);
  assert.strictEqual(await cs(s, B('process'), 'fontSize'), '31px');
  assert.ok(!(await has(s, 'setall')));
  await s.ctx.close();
});

test('phone: inspector Body + changes the phone body size only', async () => {
  const s = await open(ENVS.phone);
  await openStyles(s);
  await s.page.click('#ib [data-style="body"] [data-a="up"]');
  const m = await st(s);
  assert.strictEqual(m.site.styles.phone.body, 17);
  assert.strictEqual(m.site.styles.desktop, undefined);
  assert.strictEqual(await cs(s, B('public-playlists-of-your'), 'fontSize'), '17px');
  assert.strictEqual(await s.page.textContent('#ib [data-style="body"] output'), '17px');
  await s.ctx.close();
});

test('desktop: Bold on three blocks sets fmt.b on all and shows on both screens', async () => {
  const s = await open(ENVS.desktop);
  const ids = ['a-sound-identity-for', 'public-playlists-of-your', 'step-live'];
  await sel(s, ids);
  assert.ok(!(await has(s, 'up')), 'mixed styles hide size');
  assert.ok((await s.fr.textContent('#sof-tb')).includes('3 selected'));
  assert.ok(await act(s, 'b'));
  const m = await st(s);
  ids.forEach((i) => assert.strictEqual(m.page.fmt[i].b, true));
  assert.strictEqual(await cs(s, B('a-sound-identity-for'), 'fontWeight'), '700');
  assert.strictEqual(await cs(s, B('step-live') + ' summary .lb>span', 'fontWeight'), '700');
  await s.page.click('#vPhone');
  await s.page.waitForFunction(() => SOFshell.screen === 'phone' && SOFshell.ready);
  const fr = s.page.frames().find((f) => f.url().endsWith('/services'));
  await fr.waitForFunction(() => window.SOFframe);
  s.fr = fr;
  assert.strictEqual(await cs(s, B('public-playlists-of-your'), 'fontWeight'), '700');
  await s.ctx.close();
});

test('desktop: centre on a dropdown centres its summary', async () => {
  const s = await open(ENVS.desktop);
  await sel(s, ['setlist-fine-dining']);
  assert.ok(await act(s, 'al-center'));
  assert.strictEqual((await st(s)).page.fmt['setlist-fine-dining'].al, 'center');
  assert.strictEqual(await cs(s, B('setlist-fine-dining') + ' summary', 'marginLeft'), await cs(s, B('setlist-fine-dining') + ' summary', 'marginRight'));
  assert.notStrictEqual(await cs(s, B('setlist-fine-dining') + ' summary', 'marginLeft'), '0px');
  await s.ctx.close();
});

test('desktop: hover look, easing, hover speed and fade-in in the inspector', async () => {
  const s = await open(ENVS.desktop);
  await openStyles(s);
  await s.page.click('#ib [data-hover="underline"]');
  assert.strictEqual(await s.page.getAttribute('#ib [data-hover="underline"]', 'aria-pressed'), 'true');
  assert.strictEqual((await st(s)).site.ix.hover, 'underline');
  await s.fr.hover(B('setlist-fine-dining') + ' summary');
  await s.fr.waitForFunction((q) => getComputedStyle(document.querySelector(q)).textDecorationLine.includes('underline'), B('setlist-fine-dining') + ' summary');
  await s.page.fill('#bz1', '1.56');
  await s.page.$eval('#bz1', (e) => e.dispatchEvent(new Event('change', { bubbles: true })));
  assert.deepStrictEqual((await st(s)).site.ix.bez, [0.45, 1.56, 0.55, 1]);
  assert.strictEqual(await s.fr.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ez').trim()), 'cubic-bezier(0.45,1.56,0.55,1)');
  await s.page.$eval('#ixMs', (e) => { e.value = 300; e.dispatchEvent(new Event('input', { bubbles: true })); });
  assert.strictEqual(await s.fr.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--in').trim()), '300ms');
  await s.page.$eval('#anFade', (e) => { e.value = 600; e.dispatchEvent(new Event('input', { bubbles: true })); });
  assert.strictEqual((await st(s)).site.ix.fadeMs, 600);
  assert.strictEqual(await cs(s, '#info .wrap', 'animationDuration'), '0.6s');
  await s.fr.evaluate(() => { window.__t0 = document.timeline.currentTime; });
  await s.page.waitForTimeout(150);
  await s.page.click('#anReplay');
  const restarted = await s.fr.evaluate(() => { const a = document.querySelector('#info .wrap').getAnimations().filter((x) => x.animationName); return a.length > 0 && a.some((x) => x.currentTime < 120); });
  assert.ok(restarted, 'animation restarted');
  await s.ctx.close();
});

test('desktop: curve handle drag and entrance timeline bars', async () => {
  const s = await open(ENVS.desktop);
  await openStyles(s);
  await s.page.$eval('#bz', (e) => e.scrollIntoView({ block: 'center' }));
  const c = await (await s.page.$('#bz circle[data-h="1"]')).boundingBox();
  await s.page.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await s.page.mouse.down();
  await s.page.mouse.move(c.x - 20, c.y + 30, { steps: 4 }); await s.page.mouse.up();
  const bez = (await st(s)).site.ix.bez;
  assert.ok(Array.isArray(bez) && bez.length === 4 && bez[2] < 0.55, 'second handle moved: ' + JSON.stringify(bez));
  const row = '#tlx .rw[data-id="process"]';
  await s.page.$eval(row, (e) => e.scrollIntoView({ block: 'center' }));
  const b = await (await s.page.$(row + ' .bar')).boundingBox();
  await s.page.mouse.move(b.x + 3, b.y + b.height / 2); await s.page.mouse.down();
  await s.page.mouse.move(b.x + 63, b.y + b.height / 2, { steps: 5 }); await s.page.mouse.up();
  const en = (await st(s)).page.en;
  assert.ok(en && en.process && en.process.d > 0, 'delay set: ' + JSON.stringify(en));
  assert.strictEqual(await cs(s, B('process'), 'animationName'), 'sofIn');
  await s.page.dblclick(row + ' .bar');
  assert.ok(!((await st(s)).page.en || {}).process, 'double-tap removes the entrance');
  await s.ctx.close();
});

test('desktop: inspector sections move with the grip, renumber, fold, and keep both across a reload', async () => {
  const s = await open(ENVS.desktop);
  await openStyles(s);
  const order = () => s.page.$$eval('#ib>.sec', (x) => x.map((d) => d.getAttribute('data-k')));
  const nums = () => s.page.$$eval('#ib>.sec>h3 b', (x) => x.map((d) => d.textContent));
  assert.deepStrictEqual(await order(), ['type', 'hover', 'entrance', 'margins']);
  assert.deepStrictEqual(await nums(), ['01', '02', '03', '04']);
  const g = await (await s.page.$('#ib>.sec:first-of-type .grip')).boundingBox();
  await s.page.mouse.move(g.x + 4, g.y + 4); await s.page.mouse.down();
  await s.page.mouse.move(g.x + 4, g.y + 300, { steps: 12 }); await s.page.mouse.up();
  const after = await order();
  assert.notDeepStrictEqual(after, ['type', 'hover', 'entrance', 'margins']);
  assert.notStrictEqual(after[0], 'type');
  assert.deepStrictEqual(await nums(), ['01', '02', '03', '04'], 'numbers follow the position');
  assert.deepStrictEqual(await s.page.evaluate(() => JSON.parse(localStorage.getItem('sof-edit-sections')).order.page), after);
  await s.page.click('#ib>.sec[data-k="hover"]>h3 .t'); // a real click on a title folds it
  assert.ok(await s.page.$eval('#ib>.sec[data-k="hover"]', (e) => e.classList.contains('closed')));
  assert.ok(!(await s.page.isVisible('#ib [data-hover="fill"]')));
  await s.page.reload();
  await s.page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  assert.deepStrictEqual(await order(), after, 'order kept after a reload');
  assert.ok(await s.page.$eval('#ib>.sec[data-k="hover"]', (e) => e.classList.contains('closed')), 'fold kept after a reload');
  assert.ok(await s.page.$eval('#ib>.sec[data-k="type"]', (e) => !e.classList.contains('closed')));
  await s.page.click('#ib>.sec[data-k="hover"]>h3 .t');
  assert.ok(await s.page.isVisible('#ib [data-hover="fill"]'));
  await s.ctx.close();
});

test('desktop: an old Styles-card order in sof-edit-sections is ignored, not fatal', async () => {
  const s = await open(ENVS.desktop);
  await s.page.evaluate(() => localStorage.setItem('sof-edit-sections', JSON.stringify(['Margins', 'Text sizes'])));
  await s.page.reload();
  await s.page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  assert.deepStrictEqual(await s.page.$$eval('#ib>.sec', (x) => x.map((d) => d.getAttribute('data-k'))), ['type', 'hover', 'entrance', 'margins']);
  await s.ctx.close();
});

test('desktop: Reset clears box, size and fmt for the selection; overflow actions', async () => {
  const s = await open(ENVS.desktop);
  await sel(s, ['public-playlists-of-your']);
  assert.ok(!(await has(s, 'reset')));
  await s.fr.evaluate(() => { const f = SOFframe.state(); f.page.desktop['public-playlists-of-your'] = { x: 5, y: 20, w: 50, size: 20 }; f.page.fmt['public-playlists-of-your'] = { i: true }; SOFframe.load(f); SOFframe.select(['public-playlists-of-your']); });
  assert.ok(await has(s, 'reset'));
  assert.ok(await act(s, 'reset'));
  const m = await st(s);
  assert.strictEqual(m.page.desktop['public-playlists-of-your'], undefined);
  assert.strictEqual(m.page.fmt['public-playlists-of-your'], undefined);
  assert.ok(!(await has(s, 'reset')));
  await s.ctx.close();
});

test('desktop: Duplicate, + Add text, Delete and Open by default', async () => {
  const s = await open(ENVS.desktop);
  const count = () => s.fr.evaluate(() => SOFframe.blocks().length);
  const n0 = await count();
  await sel(s, ['step-live']);
  assert.ok(await act(s, 'more'));
  assert.ok(await act(s, 'dup'));
  const ids = await s.fr.evaluate(() => SOFframe.blocks());
  assert.strictEqual(ids.length, n0 + 1);
  assert.strictEqual(new Set(ids).size, ids.length, 'ids unique');
  const copy = (await s.fr.evaluate(() => SOFframe.selected()))[0];
  assert.notStrictEqual(copy, 'step-live');
  await addText(s);
  assert.strictEqual(await count(), n0 + 2);
  const nid = (await s.fr.evaluate(() => SOFframe.selected()))[0];
  assert.strictEqual(await s.fr.evaluate((i) => document.querySelector('[data-b="' + i + '"]').textContent, nid), 'New text');
  await sel(s, ['step-research']);
  assert.ok(await act(s, 'more')); assert.ok(await act(s, 'open'));
  assert.strictEqual(await s.fr.evaluate(() => document.querySelector('[data-b=step-research]').getAttribute('data-ed-open')), '0');
  assert.ok(await act(s, 'more')); assert.ok(await act(s, 'del'));
  assert.strictEqual(await count(), n0 + 1);
  assert.deepStrictEqual(await s.fr.evaluate(() => SOFframe.selected()), []);
  await s.ctx.close();
});

test('desktop: toolbar sits above the selection, readable at any zoom, and Group/Ungroup live in it', async () => {
  const s = await open(ENVS.desktop);
  await s.page.evaluate(() => SOFshell.pinch(0.5, 640, 400));
  await sel(s, ['music-curation', 'process']);
  assert.ok(await has(s, 'group'));
  const r = await s.page.evaluate(() => { const fr = document.querySelector('#fr'); const f = fr.contentDocument; const t = f.querySelector('#sof-tb').getBoundingClientRect(); return { h: t.height * SOFshell.zoom, z: SOFshell.zoom, w: t.width * SOFshell.zoom }; });
  assert.ok(r.h > 30 && r.h < 140, JSON.stringify(r));
  assert.ok(await act(s, 'group'));
  assert.strictEqual((await st(s)).page.groups.length, 1);
  assert.ok(await has(s, 'ungroup'));
  assert.ok(await act(s, 'ungroup'));
  assert.strictEqual((await st(s)).page.groups.length, 0);
  await s.ctx.close();
});

const flip = async (s, to) => {
  await s.page.click(to === 'phone' ? '#vPhone' : '#vDesk');
  await s.page.waitForFunction((t) => SOFshell.screen === t && SOFshell.ready && document.querySelector('#fr').contentWindow.innerWidth === (t === 'phone' ? 390 : 1280), to);
};
const orphans = (s) => s.fr.evaluate(() => {
  const m = SOFframe.state().page, ids = SOFframe.blocks(), seen = new Set();
  [m.desktop, m.phone, m.fmt].forEach((o) => Object.keys(o).forEach((k) => seen.add(k)));
  return [...seen].filter((k) => ids.indexOf(k) < 0);
});

test('desktop->phone->desktop keeps a duplicate, its model entries, and its unique id', async () => {
  const s = await open(ENVS.desktop);
  await sel(s, ['step-live']);
  assert.ok(await act(s, 'b'));
  assert.ok(await act(s, 'more')); assert.ok(await act(s, 'dup'));
  const copy = (await s.fr.evaluate(() => SOFframe.selected()))[0];
  assert.ok(await act(s, 'b'), 'copy bold toggles (gives it an fmt entry)');
  assert.ok(await act(s, 'up'));
  const n0 = await s.fr.evaluate(() => SOFframe.blocks().length);
  await flip(s, 'phone'); await flip(s, 'desktop');
  const ids = await s.fr.evaluate(() => SOFframe.blocks());
  assert.strictEqual(ids.length, n0);
  assert.ok(ids.indexOf(copy) >= 0, 'duplicate still in DOM');
  assert.strictEqual(new Set(ids).size, ids.length);
  assert.ok(await s.fr.evaluate((c) => !!document.querySelector('[data-b="' + c + '"]'), copy));
  assert.deepStrictEqual(await orphans(s), []);
  assert.ok((await st(s)).page.desktop[copy], 'copy keeps its size entry');
  await s.ctx.close();
});

test('a deleted block stays deleted across a screen switch', async () => {
  const s = await open(ENVS.desktop);
  await sel(s, ['step-research']);
  assert.ok(await act(s, 'more')); assert.ok(await act(s, 'del'));
  await flip(s, 'phone');
  assert.strictEqual(await s.fr.evaluate(() => SOFframe.blocks().indexOf('step-research')), -1);
  await flip(s, 'desktop');
  assert.strictEqual(await s.fr.evaluate(() => SOFframe.blocks().indexOf('step-research')), -1);
  assert.deepStrictEqual(await orphans(s), []);
  await s.ctx.close();
});

test('Open by default and Add text survive a screen switch', async () => {
  const s = await open(ENVS.desktop);
  await sel(s, ['step-research']);
  assert.ok(await act(s, 'more')); assert.ok(await act(s, 'open'));
  const was = await s.fr.evaluate(() => document.querySelector('[data-b=step-research]').getAttribute('data-ed-open'));
  await addText(s);
  const nid = (await s.fr.evaluate(() => SOFframe.selected()))[0];
  await flip(s, 'phone');
  assert.strictEqual(await s.fr.evaluate(() => document.querySelector('[data-b=step-research]').getAttribute('data-ed-open')), was);
  assert.ok(await s.fr.evaluate((i) => !!document.querySelector('[data-b="' + i + '"]'), nid));
  await s.ctx.close();
});

test('a phone-only size change made after switching applies to the phone media query only', async () => {
  const s = await open(ENVS.desktop);
  await flip(s, 'phone');
  const before = await cs(s, B('public-playlists-of-your'), 'fontSize');
  await sel(s, ['public-playlists-of-your']);
  assert.ok(await act(s, 'up'));
  const m = await st(s);
  assert.strictEqual(m.page.phone['public-playlists-of-your'].size, parseFloat(before) + 1);
  assert.strictEqual(m.page.desktop['public-playlists-of-your'], undefined);
  assert.strictEqual(await cs(s, B('public-playlists-of-your'), 'fontSize'), parseFloat(before) + 1 + 'px');
  assert.ok((await s.fr.evaluate(() => document.getElementById('sof-live').textContent)).includes('max-width:600px'));
  await openStyles(s);
  assert.strictEqual(await s.page.textContent('#ib [data-style="body"] output'), '16px');
  await flip(s, 'desktop');
  assert.strictEqual(await cs(s, B('public-playlists-of-your'), 'fontSize'), before);
  await s.ctx.close();
});

for (const env of ['desktop', 'phone']) {
  test(env + ': the bar holds Type but not Select all / Group / Reset until ⋯ is open; the menu lists them first', async () => {
    const s = await open(ENVS[env]);
    await sel(s, ['music-curation', 'process']);
    const bar = () => s.fr.evaluate(() => Array.from(document.querySelectorAll('#sof-tb > [data-a]')).map((b) => b.getAttribute('data-a')));
    assert.ok(!(await bar()).some((a) => MENU.includes(a)), 'closed bar');
    assert.ok(!(await s.fr.evaluate(() => !!document.querySelector('#sof-tb .mn,#sof-mn'))));
    await sel(s, ['public-playlists-of-your']);
    await s.fr.evaluate(() => { const f = SOFframe.state(); f.page.desktop['public-playlists-of-your'] = { x: 5, y: 20, w: 50, size: 20 }; f.page.phone['public-playlists-of-your'] = { x: 5, y: 20, w: 50, size: 20 }; SOFframe.load(f); SOFframe.select(['public-playlists-of-your']); });
    const b = await bar();
    assert.ok(b.includes('edit') && b.includes('more') && !b.some((a) => MENU.includes(a)), JSON.stringify(b));
    assert.strictEqual(await s.fr.evaluate(() => { const e = document.querySelector('#sof-tb [data-a=edit]'); return e.textContent + '|' + e.title; }), 'Type|Type in this block (or double-tap)');
    await s.fr.evaluate(() => document.querySelector('#sof-tb [data-a=more]').click());
    const items = await s.fr.evaluate(() => Array.from(document.querySelectorAll('#sof-tb .mn [data-a],#sof-mn [data-a]')).map((x) => x.getAttribute('data-a')));
    assert.deepStrictEqual(items.slice(0, 2), ['all', 'reset'], JSON.stringify(items));
    assert.ok(items.includes('dup') && items.includes('del'));
    assert.ok(await act(s, 'reset'));
    await s.ctx.close();
  });

  test(env + ': Group and Ungroup work from the ⋯ menu', async () => {
    const s = await open(ENVS[env]);
    await sel(s, ['music-curation', 'process']);
    assert.ok(await act(s, 'group'));
    assert.strictEqual((await st(s)).page.groups.length, 1);
    assert.ok(await act(s, 'ungroup'));
    assert.strictEqual((await st(s)).page.groups.length, 0);
    await s.ctx.close();
  });
}
