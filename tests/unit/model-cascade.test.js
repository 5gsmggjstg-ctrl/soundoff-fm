'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const M = require('../../edit/lib/model.js');
const { serve, browser } = require('../helpers.js');

const kind = (id) => (/^setlist-|^step-/.test(id) ? 'sub' : id === 'music-curation' ? 'heading' : null);

test('generated CSS wins over styles.css in a real page', async () => {
  const srv = await serve(path.join(__dirname, '..', '..'));
  const ctx = await (await browser()).newContext({ viewport: { width: 1280, height: 800 } });
  try {
    const page = await ctx.newPage();
    await page.goto(srv.url + '/services');
    const sl = 'setlist-sunrays-on-cold-skin';
    const css = M.pageCSS({
      desktop: { 'start-here': { x: 10, w: 40 }, 'music-curation': { size: 44 } },
      fmt: { [sl]: { b: true, al: 'center' } }
    }, kind);
    await page.addStyleTag({ content: css });
    const r = await page.evaluate((sl) => {
      const cs = (el) => getComputedStyle(el);
      const sh = document.querySelector('[data-b="start-here"]');
      const sum = document.querySelector('[data-b="' + sl + '"] summary');
      return {
        shW: cs(sh).width, parentW: sh.parentElement.clientWidth - parseFloat(cs(sh.parentElement).paddingLeft) - parseFloat(cs(sh.parentElement).paddingRight), pos: cs(sh).position,
        mc: cs(document.querySelector('[data-b="music-curation"]')).fontSize,
        bold: cs(sum.querySelector('.lb>span')).fontWeight,
        ml: cs(sum).marginLeft, mr: cs(sum).marginRight
      };
    }, sl);
    assert.strictEqual(r.pos, 'relative');
    assert.notStrictEqual(r.shW, '560px');
    assert.ok(Math.abs(parseFloat(r.shW) - 0.4 * parseFloat(r.parentW)) < 2, JSON.stringify(r));
    assert.strictEqual(r.mc, '44px');
    assert.strictEqual(r.bold, '700');
    assert.strictEqual(r.ml, r.mr);
    assert.notStrictEqual(r.ml, '0px');
  } finally { await ctx.close(); await srv.close(); }
});
