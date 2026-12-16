'use strict';
/* The French pages are not public yet: every one is noindex, nothing outside them links to them, there is no live /fr, and the
   editor never promotes them. Reads the real site files (not the frozen fixtures): this guards what is actually published. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const html = (dir) => fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith('.html')).map((f) => path.join(dir, f));

test('every French page is noindex', () => {
  const fr = html('test/fr');
  // the owner may delete French pages; every one that is left must be noindex
  for (const f of fr) assert.match(fs.readFileSync(path.join(ROOT, f), 'utf8'), /<meta name="robots" content="noindex">/, f);
});

test('no page outside the French ones links to them, and there is no live /fr', () => {
  assert.ok(!fs.existsSync(path.join(ROOT, 'fr')), 'a live fr/ folder would be public');
  for (const f of html('.').concat(html('test'))) {
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, f), 'utf8'), /href="(https?:\/\/soundoff\.fm)?\/(test\/)?fr(\/|")/, f);
  }
  for (const f of ['sitemap.xml', 'robots.txt']) {
    if (fs.existsSync(path.join(ROOT, f))) assert.doesNotMatch(fs.readFileSync(path.join(ROOT, f), 'utf8'), /\/fr\b/, f);
  }
});

test('the editor never promotes a French page', () => {
  const sh = fs.readFileSync(path.join(ROOT, 'edit/shell.js'), 'utf8');
  assert.match(sh, /var NO_LIVE = function \(p\) \{ return \/\^test\\\/fr\\\/\/\.test\(p \|\| ''\); \};/);
  assert.match(sh, /if \(NO_LIVE\(S\.page\)\) return;/);
});
