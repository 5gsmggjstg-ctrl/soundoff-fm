'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { serve, browser, SITE, stylesBtn } = require('../helpers.js');
process.env.SOF_SITE = SITE;
const L = require('../../scripts/flow-lib.js');

let srv;
test.before(async () => { srv = await serve(L.ROOT); });
test.after(async () => { await srv.close(); });

const ALL = ['design/services.css', 'design/services.json', 'design/site.css', 'design/site.json', 'services.html'];

async function measure(page) {
  return page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const h = q('[data-b=process]'), p = q('[data-b="a-sound-identity-for"]');
    const word = [...p.querySelectorAll('b')].find((x) => x.textContent === 'Music');
    return {
      top: h.getBoundingClientRect().top + scrollY, left: h.getBoundingClientRect().left,
      bold: word ? getComputedStyle(word).fontWeight : null,
      body: getComputedStyle(p).fontSize, text: p.textContent,
    };
  });
}

for (const name of ['phone', 'desktop']) {
  test(name + ': move heading on Phone, bold, Body size on Desktop, edit a word, Publish -> one commit; live page shows it', async () => {
    const env = L.ENVS[name];
    const s = await L.open(env, srv.url);
    /* scripts/flow-lib.js presses #tsBtn directly. It now sits inside the inspector (a collapsed sheet on phone), so open the sheet first;
       a second press, with the card open, closes it. */
    const press = s.page.click.bind(s.page);
    const wrapped = async (sel, o) => {
      if (sel !== '#tsBtn') return press(sel, o);
      if (await s.page.evaluate(() => !document.querySelector('#ts').hidden)) return s.page.evaluate(() => document.querySelector('#tsBtn').click());
      s.page.click = press; try { await stylesBtn(s.page); } finally { s.page.click = wrapped; }
    };
    s.page.click = wrapped;
    try {
      await L.runFlow(s);
      const gh = s.gh;
      assert.strictEqual(gh.commits.length, 1, JSON.stringify(gh.commits.map((c) => Object.keys(c.files))));
      const c = gh.commits[0];
      assert.deepStrictEqual(Object.keys(c.files).sort(), ALL);
      // untouched files stay byte-identical
      for (const f of Object.keys(s.original)) if (!ALL.includes(f)) assert.strictEqual(gh.files[f], s.original[f], f);
      // services.html differs only in the edited block
      const a = s.original['services.html'].split('\n'), b = gh.files['services.html'].split('\n');
      assert.strictEqual(a.length, b.length);
      const diff = a.map((l, i) => i).filter((i) => a[i] !== b[i]);
      assert.strictEqual(diff.length, 1);
      assert.ok(a[diff[0]].includes('data-b="' + L.P + '"'));
      assert.ok(b[diff[0]].includes('<b>Music</b>') && b[diff[0]].includes('tailored') && !b[diff[0]].includes('curated'), b[diff[0]]);
      // design files
      const pj = JSON.parse(gh.files['design/services.json']);
      assert.ok(pj.phone.process && pj.phone.process.y > 0);
      assert.ok(!pj.desktop || !Object.keys(pj.desktop).length);
      assert.strictEqual(JSON.parse(gh.files['design/site.json']).styles.desktop.body, 17);
      assert.ok(gh.files['design/services.css'].includes('@media (max-width:600px)'));
      assert.ok(/@media \(min-width:601px\)\{[^}]*font-size:17px/.test(gh.files['design/site.css'].replace(/\n/g, '')), gh.files['design/site.css']);

      // live page, no editor, with the published files applied
      const base = { 'design/site.css': s.original['design/site.css'], 'design/services.css': s.original['design/services.css'], 'services.html': s.original['services.html'] };
      const pub = { 'design/site.css': gh.files['design/site.css'], 'design/services.css': gh.files['design/services.css'], 'services.html': gh.files['services.html'] };
      const res = {};
      for (const w of [390, 1280]) {
        const r0 = await L.liveContext(null, srv.url, base, w), r1 = await L.liveContext(null, srv.url, pub, w);
        res[w] = { before: await measure(r0.page), after: await measure(r1.page) };
        assert.ok(!(await r1.page.evaluate(() => !!document.querySelector('#sof-tb, #sof-live'))), 'no editor on the live page');
        await r0.ctx.close(); await r1.ctx.close();
      }
      const p = res[390], d = res[1280];
      assert.ok(p.after.top - p.before.top > 20, 'phone: heading moved down ' + (p.after.top - p.before.top));
      // desktop: only text reflow from the bigger Body size (<= a couple of lines), not the 40px move
      assert.ok(Math.abs(d.after.left - d.before.left) < 1.5 && Math.abs(d.after.top - d.before.top) < 30, 'desktop: heading not moved: ' + JSON.stringify(d));
      assert.strictEqual(p.after.bold, '700'); assert.strictEqual(d.after.bold, '700');
      assert.strictEqual(p.after.body, '16px'); assert.strictEqual(p.before.body, '16px');
      assert.strictEqual(d.before.body, '16px'); assert.strictEqual(d.after.body, '17px');
      assert.ok(p.after.text.includes('tailored') && d.after.text.includes('tailored'));
    } finally { await s.ctx.close(); }
  });
}
