'use strict';
const test = require('node:test');
const assert = require('node:assert');
const M = require('../../edit/lib/model.js');
const HDR = '/* written by the soundOFF editor */\n';
const kind = (id) => ({ h: 'heading', s: 'sub', b: 'body' }[id] || null);

test('empty models compile to the header only', () => {
  assert.strictEqual(M.pageCSS(M.emptyPage(), kind), HDR);
  assert.strictEqual(M.siteCSS(M.emptySite()), HDR);
});

test('box rule', () => {
  const css = M.pageCSS({ desktop: { process: { x: 12.5, y: -8, w: 50 } } }, kind);
  assert.ok(css.includes('@media (min-width:601px){:is(#info,#book) [data-b="process"][data-b="process"]{position:relative;left:12.5%;top:-8px;width:50%;max-width:100%}}'));
  assert.ok(!css.includes('max-width:600px'));
});

test('size overrides by kind', () => {
  const sub = M.pageCSS({ phone: { s: { size: 22 } } }, kind);
  assert.ok(sub.includes('@media (max-width:600px){[data-b="s"] summary .lb{font-size:22px}}'));
  const h = M.pageCSS({ phone: { h: { size: 22 } } }, kind);
  assert.ok(h.includes('height:auto;line-height:1.1'));
  assert.ok(h.includes('@media (max-width:600px){'));
  const b = M.pageCSS({ desktop: { b: { size: 18 } } }, kind);
  assert.ok(b.includes('[data-b="b"]') && b.includes('font-size:18px'));
});

test('fmt is outside media queries', () => {
  const css = M.pageCSS({ fmt: { id: { b: true, al: 'center' } } }, kind);
  assert.ok(css.includes('\n:is(#info,#book) [data-b="id"][data-b="id"]{font-weight:700;text-align:center}\n'));
  assert.ok(!css.includes('@media'));
});

test('fmt on sub blocks targets the summary', () => {
  const css = M.pageCSS({ fmt: { s: { b: true, i: true, al: 'center' } } }, kind);
  const H = ':is(#info,#book) [data-b="s"][data-b="s"]';
  assert.ok(css.includes(H + ' summary .lb>span{font-weight:700;font-style:italic}'));
  assert.ok(css.includes(H + ' summary{margin-left:auto;margin-right:auto}'));
  assert.ok(M.pageCSS({ fmt: { s: { al: 'left' } } }, kind).includes('summary{margin-left:0;margin-right:auto}'));
  assert.ok(M.pageCSS({ fmt: { s: { al: 'right' } } }, kind).includes('summary{margin-left:auto;margin-right:0}'));
});

test('siteCSS interactions', () => {
  let css = M.siteCSS({ ix: { hoverMs: 200, ease: 'bouncy' } });
  assert.ok(css.includes(':root{--in:200ms;--ez:cubic-bezier(.34,1.56,.64,1)}'));
  css = M.siteCSS({ ix: { hover: 'underline' } });
  assert.ok(css.includes('#info a:hover,#info summary:hover,#info details[open] summary,.navigation a:hover,#info .ca:hover{background:none!important;box-shadow:none!important;color:orangered!important;text-decoration:underline!important;text-underline-offset:4px}'));
  assert.ok(M.siteCSS({ ix: { hover: 'glow' } }).includes('text-shadow:0 0 8px orangered,0 0 18px orangered'));
  assert.ok(M.siteCSS({ ix: { hover: 'none' } }).includes('color:inherit!important'));
  assert.strictEqual(M.siteCSS({ ix: { hover: 'fill', fadeMs: 200, hoverMs: 90, ease: 'smooth' } }), HDR);
  assert.ok(M.siteCSS({ ix: { fadeMs: 600 } }).includes('#info .wrap,#book h1,.qf{animation-duration:600ms}'));
});

test('site styles', () => {
  const css = M.siteCSS({ styles: { phone: { heading: 22 }, desktop: { sub: 18, body: 16 } } });
  assert.ok(css.includes('@media (max-width:600px){#info h1,#book h1{font-size:22px;height:auto;line-height:1.1}}'));
  assert.ok(css.includes('@media (min-width:601px){:where(#info) summary .lb{font-size:18px}}'));
  assert.ok(!css.includes('font-size:16px'));
});

test('determinism', () => {
  const a = { desktop: { b: { w: 1, x: 2 }, a: { y: 3, x: 1 } }, fmt: { z: { i: true, b: true } } };
  const b = { fmt: { z: { b: true, i: true } }, desktop: { a: { x: 1, y: 3 }, b: { x: 2, w: 1 } } };
  assert.strictEqual(M.pageCSS(a, kind), M.pageCSS(b, kind));
  assert.strictEqual(M.stringify(a), M.stringify(b));
  assert.ok(M.stringify(a).endsWith('}\n'));
});

test('immutability and operations', () => {
  const m = M.emptyPage();
  const snap = JSON.stringify(m);
  const m2 = M.setBox(m, 'desktop', 'p', { x: 1.005, y: 3.6, w: 40 });
  assert.strictEqual(JSON.stringify(m), snap);
  assert.deepStrictEqual(m2.desktop.p, { x: 1.01, y: 4, w: 40 });
  let m3 = M.setSize(m2, 'phone', ['p', 'q'], 20);
  assert.strictEqual(m3.phone.q.size, 20);
  m3 = M.clearSize(m3, 'phone', ['p', 'q']);
  assert.deepStrictEqual(m3.phone, {});
  m3 = M.setFmt(m3, ['p'], { b: true, al: 'right' });
  assert.deepStrictEqual(m3.fmt.p, { b: true, al: 'right' });
  m3 = M.setFmt(m3, ['p'], { b: false, al: null });
  assert.deepStrictEqual(m3.fmt, {});
  let g = M.group(m, ['a', 'b']);
  g = M.group(g, ['b', 'c']);
  assert.deepStrictEqual(M.groupOf(g, 'a'), ['a', 'b', 'c']);
  assert.strictEqual(M.groupOf(g, 'z'), null);
  assert.deepStrictEqual(M.ungroup(g, 'c').groups, []);
  let r = M.setFmt(M.setSize(m2, 'desktop', ['p'], 30), ['p'], { i: true });
  r = M.resetBlocks(r, 'desktop', ['p']);
  assert.deepStrictEqual(r, M.emptyPage());
});

test('site operations', () => {
  const s = M.emptySite();
  let s2 = M.setStyle(s, 'phone', 'heading', 22);
  assert.deepStrictEqual(s2.styles, { phone: { heading: 22 } });
  assert.strictEqual(JSON.stringify(s), JSON.stringify(M.emptySite()));
  assert.deepStrictEqual(M.setStyle(s2, 'phone', 'heading', 29).styles, {});
  s2 = M.setIx(s2, { hoverMs: 90, hover: 'glow' });
  assert.deepStrictEqual(s2.ix, { hover: 'glow' });
  const page = M.setSize(M.emptyPage(), 'phone', ['a', 'b'], 12);
  const out = M.applyToAll(page, s, 'phone', 'sub', 20, ['a']);
  assert.strictEqual(out.site.styles.phone.sub, 20);
  assert.strictEqual(out.page.phone.a, undefined);
  assert.strictEqual(out.page.phone.b.size, 12);
});

/* three-way merge of design models: take theirs (main), apply only what the editor changed since it loaded */
test('merge3: GitHub moved block A, editor moved block B: both kept', () => {
  const base = { v: 1, desktop: { a: { x: 1, y: 2 }, b: { x: 5 } } };
  const mine = { v: 1, desktop: { a: { x: 1, y: 2 }, b: { x: 9 } } };
  const theirs = { v: 1, desktop: { a: { x: 40, y: 2 }, b: { x: 5 } } };
  assert.deepStrictEqual(M.merge3(base, mine, theirs), { v: 1, desktop: { a: { x: 40, y: 2 }, b: { x: 9 } } });
});
test('merge3: both moved the same leaf: the editor wins; other leaves of the block follow their own side', () => {
  const base = { v: 1, desktop: { a: { x: 1, y: 2 } } };
  const mine = { v: 1, desktop: { a: { x: 7, y: 2 } } };
  const theirs = { v: 1, desktop: { a: { x: 40, y: 99 } } };
  assert.deepStrictEqual(M.merge3(base, mine, theirs), { v: 1, desktop: { a: { x: 7, y: 99 } } });
});
test('merge3: the editor cleared a size: it is cleared, GitHub keeps its other change', () => {
  const base = { v: 1, phone: { a: { size: 20, y: 1 } } };
  const mine = { v: 1, phone: { a: { y: 1 } } };
  const theirs = { v: 1, phone: { a: { size: 20, y: 5 }, c: { x: 3 } } };
  assert.deepStrictEqual(M.merge3(base, mine, theirs), { v: 1, phone: { a: { y: 5 }, c: { x: 3 } } });
  const m2 = M.merge3(base, { v: 1, phone: { a: { y: 1 } } }, { v: 1, phone: { a: { size: 20, y: 1 } } });
  assert.deepStrictEqual(m2, { v: 1, phone: { a: { y: 1 } } });
});
test('merge3: site styles changed on GitHub, hover changed in the editor: both kept', () => {
  const base = M.emptySite();
  const mine = M.setIx(base, { hover: 'glow' });
  const theirs = M.setStyle(base, 'desktop', 'heading', 33);
  const m = M.merge3(base, mine, theirs);
  assert.strictEqual(m.ix.hover, 'glow');
  assert.strictEqual(m.styles.desktop.heading, 33);
  const css = M.siteCSS(m);
  assert.ok(css.includes('font-size:33px') && css.includes('text-shadow'));
});
test('merge3: with an unchanged editor model the result is main; an array (groups) changed by the editor wins whole', () => {
  const b = { v: 1, groups: [['a', 'b']], desktop: { a: { x: 1 } } };
  assert.deepStrictEqual(M.merge3(b, b, { v: 1, groups: [], desktop: { a: { x: 2 } } }), { v: 1, groups: [], desktop: { a: { x: 2 } } });
  assert.deepStrictEqual(M.merge3(b, { v: 1, groups: [['a', 'c']], desktop: b.desktop }, { v: 1, groups: [['b']], desktop: { a: { x: 2 } } }).groups, [['a', 'c']]);
});

test('margins: per screen, defaults dropped, compiled to #info .wrap', () => {
  let s = M.setMargin(M.emptySite(), 'desktop', 'width', 1100);
  s = M.setMargin(s, 'phone', 'side', 12);
  assert.deepStrictEqual(s.margins, { desktop: { width: 1100 }, phone: { side: 12 } });
  assert.strictEqual(M.marginOf(s, 'desktop', 'top'), 100);
  const css = M.siteCSS(s);
  assert.ok(css.includes('@media (min-width:601px){#info .wrap.wrap{max-width:1100px}}'));
  assert.ok(css.includes('@media (max-width:600px){#info .wrap.wrap{padding-left:12px;padding-right:12px}}'));
  s = M.setMargin(M.setMargin(s, 'desktop', 'width', 960), 'phone', 'side', null);
  assert.strictEqual(s.margins, undefined);
  assert.strictEqual(M.siteCSS(s), M.siteCSS(M.emptySite()));
});

test('entrance: setEn stores rounded delay and duration, pageCSS animates the block, null removes it', () => {
  let p = M.setEn(M.emptyPage(), 'intro', { d: 120.4, t: 20 });
  assert.deepStrictEqual(p.en, { intro: { d: 120, t: 50 } });
  const css = M.pageCSS(p);
  assert.ok(css.includes('@keyframes sofIn'));
  assert.ok(css.includes('[data-b="intro"][data-b="intro"]{animation:sofIn 50ms var(--ez,ease) 120ms both}'));
  p = M.setEn(p, 'intro', null);
  assert.strictEqual(p.en, undefined);
  assert.ok(!M.pageCSS(p).includes('sofIn'));
});

test('curve: a valid bez wins over the ease preset; an invalid one is ignored', () => {
  assert.ok(M.siteCSS(M.setIx(M.emptySite(), { ease: 'bouncy', bez: [0.2, 1.4, 0.3, 1] })).includes('--ez:cubic-bezier(0.2,1.4,0.3,1)'));
  assert.ok(M.siteCSS(M.setIx(M.emptySite(), { ease: 'bouncy', bez: [1.5, 0, 0, 1] })).includes('--ez:cubic-bezier(.34,1.56,.64,1)'));
  assert.strictEqual(M.bezOf([0, 0, 1]), null);
});

test('site pages: hidden and deleted pages compile to nav rules; home can never be hidden or deleted', () => {
  let s = M.setPage(M.emptySite(), 'flyers', 'hidden');
  assert.deepStrictEqual(s.pages, { flyers: 'hidden' });
  const css = M.siteCSS(s);
  assert.ok(css.includes('.navigation a[href="/test/flyers"],.navigation a[href="/flyers"]{display:none}'), css);
  s = M.setPage(s, 'fr/flyers', 'deleted');
  assert.ok(M.siteCSS(s).includes('.navigation a[href="/test/fr/flyers"],.navigation a[href="/fr/flyers"]{display:none}'));
  s = M.setPage(s, 'flyers', null);
  assert.deepStrictEqual(s.pages, { 'fr/flyers': 'deleted' });
  s = M.setPage(s, 'fr/flyers', null);
  assert.strictEqual(s.pages, undefined, 'an empty pages map is dropped');
  ['index', 'fr/index'].forEach((n) => {
    const t = M.setPage(M.emptySite(), n, 'hidden');
    assert.strictEqual(t.pages, undefined, n + ' stays');
    assert.ok(!M.siteCSS({ v: 1, pages: { [n]: 'deleted' } }).includes('display:none'), 'no rule for ' + n);
  });
  assert.strictEqual(M.setPage(M.emptySite(), 'flyers', 'weird').pages, undefined);
  assert.strictEqual(M.siteCSS(M.emptySite()), HDR);
});

test('site pages merge per page', () => {
  const base = { v: 1, pages: { flyers: 'hidden' } };
  const mine = { v: 1 };                       // un-hid flyers
  const theirs = { v: 1, pages: { flyers: 'hidden', info: 'hidden' } };
  assert.deepStrictEqual(M.merge3(base, mine, theirs).pages, { info: 'hidden' });
});
