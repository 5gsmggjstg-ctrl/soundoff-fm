'use strict';
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { browser } = require('../helpers');

const ROOT = path.resolve(__dirname, '../..');
const PAGES = ['index.html', 'services.html', 'info.html', 'test/index.html', 'test/services.html', 'test/info.html'];
const LIB = path.join(ROOT, 'edit/lib/serialize.js');

let page;
before(async () => {
  page = await (await browser()).newPage();
  await page.goto('about:blank');
  await page.addScriptTag({ path: LIB });
});

test('no-edit round trip is byte-identical on all six pages', async () => {
  for (const f of PAGES) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const out = await page.evaluate((s) => {
      const S = window.SOF.serialize;
      return S.splice(s, S.cleanBodyHTML(new DOMParser().parseFromString(s, 'text/html')));
    }, src);
    assert.equal(out, src, f);
  }
});

test('applyTextEdits changes only the edited block', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'services.html'), 'utf8');
  const { marked, out } = await page.evaluate((s) => {
    const S = window.SOF.serialize;
    const parse = (x) => new DOMParser().parseFromString(x, 'text/html');
    const doc = parse(s);
    doc.querySelector('.wrap>p').setAttribute('data-b', 't');
    const marked = S.splice(s, S.cleanBodyHTML(doc));
    return { marked, out: S.applyTextEdits(marked, { t: 'Hello' }, parse) };
  }, src);
  const re = /(<p\b[^>]*data-b="t"[^>]*>)[\s\S]*?(<\/p>)/;
  assert.ok(re.test(marked));
  assert.notEqual(out, marked);
  assert.equal(out, marked.replace(re, '$1Hello$2'));
});
