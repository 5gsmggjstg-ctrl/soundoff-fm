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
