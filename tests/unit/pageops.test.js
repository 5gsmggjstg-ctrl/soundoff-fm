'use strict';
const test = require('node:test');
const assert = require('node:assert');
const O = require('../../edit/lib/pageops.js');

const PAGES = ['index', 'services', 'info', 'flyers', 'test/index', 'test/services', 'test/info', 'test/flyers',
  'test/fr/index', 'test/fr/services', 'test/fr/info', 'test/fr/flyers'];
const page = (nav, head) => '<!DOCTYPE html>\n<html lang="en">\n<head>\n' + (head || '') + '<meta charset="utf-8">\n</head>\n<body>\n' + nav + '\n<p><a href="/test/flyers">in the text</a></p>\n</body>\n</html>\n';
const NAV = '<header><nav class="navigation"><a href="/test/services">Services</a><a href="/test/info">Info</a><a href="/test/flyers" class="fl">Flyers<span class="eq"><i></i></span></a></nav></header>' +
  '<div class="hd"><div class="navigation" aria-hidden="true"><a href="/test/flyers" tabindex="-1">Flyers</a></div></div>';

test('group: a page links only to pages of the same site and language', () => {
  assert.deepStrictEqual(O.group('test/flyers', PAGES), ['test/index', 'test/services', 'test/info', 'test/flyers']);
  assert.deepStrictEqual(O.group('test/fr/info', PAGES), ['test/fr/index', 'test/fr/services', 'test/fr/info', 'test/fr/flyers']);
  assert.deepStrictEqual(O.group('flyers', PAGES), ['index', 'services', 'info', 'flyers']);
});

test('href: the address menus use', () => {
  assert.strictEqual(O.href('test/index'), '/test/');
  assert.strictEqual(O.href('test/fr/flyers'), '/test/fr/flyers');
  assert.strictEqual(O.href('index'), '/');
});

test('setLinks hides every menu link to the page and nothing else, and showing undoes it exactly', () => {
  const h = page(NAV);
  const hid = O.setLinks(h, 'test/flyers', true);
  assert.strictEqual((hid.match(/href="\/test\/flyers"[^>]*hidden>/g) || []).length, 2, 'both menus');
  assert.match(hid, /<a href="\/test\/flyers">in the text<\/a>/, 'a link in the text stays');
  assert.match(hid, /<a href="\/test\/info">Info<\/a>/);
  assert.strictEqual(O.linkShown(hid, 'test/flyers'), false);
  assert.strictEqual(O.setLinks(hid, 'test/flyers', true), hid, 'hiding twice changes nothing');
  assert.strictEqual(O.setLinks(hid, 'test/flyers', false), h);
  assert.strictEqual(O.linkShown(h, 'test/flyers'), true);
  assert.strictEqual(O.linkShown(h, 'test/fr/flyers'), null);
});

test('setMark: test pages keep their noindex; a hidden live page gets noindex and loses it when shown', () => {
  const t = page(NAV, '<meta name="robots" content="noindex">\n');
  const th = O.setMark(t, true, false);
  assert.ok(O.isHidden(th) && O.noindex(th));
  assert.strictEqual(O.setMark(th, false, false), t);
  const live = page(NAV);
  const lh = O.setMark(live, true, true);
  assert.ok(O.isHidden(lh) && O.noindex(lh));
  assert.strictEqual(O.setMark(lh, false, true), live);
  const own = page(NAV, '<meta name="robots" content="noindex">\n');
  assert.strictEqual(O.setMark(own, false, true), own, 'a live noindex the editor did not add is left alone');
});

test('menuOf / setMenu: reads names without the equaliser spans, renames and reorders every menu, keeps markup', () => {
  const h = page(NAV);
  assert.deepStrictEqual(O.menuOf(h).map((i) => i.label), ['Services', 'Info', 'Flyers']);
  assert.strictEqual(O.setMenu(h, O.menuOf(h)), h, 'no change, no difference');
  const m = O.setMenu(h, [{ href: '/test/flyers', label: 'Affiches & co' }, { href: '/test/services', label: 'Services' }, { href: '/test/info', label: 'Info' }]);
  assert.deepStrictEqual(O.menuOf(m).map((i) => i.href + ' ' + i.label), ['/test/flyers Affiches & co', '/test/services Services', '/test/info Info']);
  assert.match(m, /class="fl">Affiches &amp; co<span class="eq"><i><\/i><\/span><\/a>/);
  assert.match(m, /<a href="\/test\/flyers" tabindex="-1">Affiches &amp; co<\/a><\/div>/, 'the second menu follows too');
});

test('addLink adds a link once to each menu; footer reads and writes around its link', () => {
  const h = page(NAV) + '<p class="cr" tabindex="0"><span>©</span><span class="r"> 2026 soundOFF · site by <a href="mailto:x@y">me</a></span></p>';
  const a = O.addLink(h, 'test/past', 'Past', true);
  assert.strictEqual((a.match(/href="\/test\/past"/g) || []).length, 2);
  assert.match(a, /<a href="\/test\/past" tabindex="-1" hidden>Past<\/a><\/div>/, 'the aria-hidden copy is not tabbable');
  assert.strictEqual(O.addLink(a, 'test/past', 'Past', true), a);
  assert.deepStrictEqual(O.footerOf(h), { text: ' 2026 soundOFF · site by ', link: 'me' });
  assert.deepStrictEqual(O.footerOf(O.setFooter(h, { text: ' 2027 · ', link: 'us' })), { text: ' 2027 · ', link: 'us' });
});

test('slug, duplicate and redirects', () => {
  assert.strictEqual(O.slug('  Past Événements! '), 'past-evenements');
  const src = '<!DOCTYPE html>\n<html>\n<head>\n<title>soundOFF · services</title>\n<link rel="stylesheet" href="/test/design/fr/services.css">\n<meta property="og:url" content="https://soundoff.fm/info">\n</head>\n<body></body>\n</html>\n';
  const d = O.duplicate(src, 'test/fr/services', 'test/fr/passe', 'Passé');
  assert.match(d, /<title>soundOFF · passé<\/title>/);
  assert.match(d, /href="\/test\/design\/fr\/passe\.css"/);
  assert.match(d, /content="https:\/\/soundoff\.fm\/fr\/passe"/);
  assert.ok(O.isHidden(d));
  assert.strictEqual(O.setRedirect(null, '/a', null), null);
  assert.deepStrictEqual(JSON.parse(O.setRedirect('{"/x":"/y"}', '/a', '/b')), { '/x': '/y', '/a': '/b' });
});
