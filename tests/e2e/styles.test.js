'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { devices } = require('playwright');
const { serve, browser } = require('../helpers.js');

const ROOT = path.join(__dirname, '..', '..');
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
const act = (s, a) => s.fr.evaluate((x) => { const b = document.querySelector('#sof-tb [data-a="' + x + '"]'); if (!b) return false; b.click(); return true; }, a);
const has = (s, a) => s.fr.evaluate((x) => !!document.querySelector('#sof-tb [data-a="' + x + '"]'), a);
const cs = (s, q, prop) => s.fr.evaluate(([q, p]) => getComputedStyle(document.querySelector(q))[p], [q, prop]);
const B = (id) => 'body>main#info [data-b="' + id + '"]';
const openStyles = async (s) => { await s.page.click('#tsBtn'); await s.page.waitForSelector('#ts:not([hidden])'); };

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

test('phone: Styles card Body + changes the phone body size only', async () => {
  const s = await open(ENVS.phone);
  await openStyles(s);
  await s.page.click('#ts [data-style="body"] [data-a="up"]');
  const m = await st(s);
  assert.strictEqual(m.site.styles.phone.body, 17);
  assert.strictEqual(m.site.styles.desktop, undefined);
  assert.strictEqual(await cs(s, B('public-playlists-of-your'), 'fontSize'), '17px');
  assert.strictEqual(await s.page.textContent('#ts [data-style="body"] output'), '17px');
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

test('desktop: hover look, easing, hover speed and fade-in in the Styles card', async () => {
  const s = await open(ENVS.desktop);
  await openStyles(s);
  await s.page.click('#ts summary:has-text("Interactions")');
  await s.page.selectOption('#ixHov', 'underline');
  assert.strictEqual((await st(s)).site.ix.hover, 'underline');
  await s.fr.hover(B('setlist-fine-dining') + ' summary');
  await s.fr.waitForFunction((q) => getComputedStyle(document.querySelector(q)).textDecorationLine.includes('underline'), B('setlist-fine-dining') + ' summary');
  await s.page.selectOption('#ixEz', 'bouncy');
  assert.strictEqual(await s.fr.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ez').trim()), 'cubic-bezier(.34,1.56,.64,1)');
  await s.page.$eval('#ixMs', (e) => { e.value = 300; e.dispatchEvent(new Event('input', { bubbles: true })); });
  assert.strictEqual(await s.fr.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--in').trim()), '300ms');
  await s.page.click('#ts summary:has-text("Animations")');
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

test('desktop: Duplicate, Add text below, Delete and Open by default', async () => {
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
  assert.ok(await act(s, 'more'));
  assert.ok(await act(s, 'add'));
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
