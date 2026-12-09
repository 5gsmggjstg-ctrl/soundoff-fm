'use strict';
/* Owner screenshots of the whole flow, at deviceScaleFactor 2. Writes PNGs to /mnt/project-files/editor-v2/ (or argv[2]).
   Run: node scripts/flow-screenshots.js. Uses the local site and a mocked GitHub only. */
const fs = require('fs');
const path = require('path');
const { serve, closeBrowser } = require('../tests/helpers.js');
const L = require('./flow-lib.js');

const OUT = process.argv[2] || '/mnt/project-files/editor-v2';
const SF = 2;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = await serve(L.ROOT);
  const written = [];
  try {
    for (const name of ['phone', 'desktop']) {
      const env = L.ENVS[name];
      env.opts = Object.assign({}, env.opts, { deviceScaleFactor: SF });
      const s = await L.open(env, srv.url);
      const shot = async (page, file, full) => { const f = path.join(OUT, file); await page.screenshot({ path: f, fullPage: !!full }); written.push(f); };
      const settle = (page) => page.waitForTimeout(600);
      const gh = await L.runFlow(s, {
        before: async (s2) => { await s2.page.click('#tsBtn'); await s2.page.waitForSelector('#ts:not([hidden])'); await settle(s2.page);
          await shot(s2.page, name + '-editor-before.png'); await s2.page.click('#tsBtn'); },
        styles: async (s2) => { await settle(s2.page); await shot(s2.page, name + '-editor-after.png'); },
      });
      const pub = { 'design/site.css': gh.files['design/site.css'], 'design/services.css': gh.files['design/services.css'], 'services.html': gh.files['services.html'] };
      const live = await L.liveContext(Object.assign({}, env, { opts: Object.assign({}, env.opts) }), srv.url, pub, name === 'phone' ? 390 : 1280);
      await live.page.evaluate(() => { document.querySelectorAll('[data-b]').forEach((e) => e.scrollIntoView && 0); });
      await live.page.waitForTimeout(800);
      await live.page.screenshot({ path: path.join(OUT, name + '-live-after.png'), fullPage: false }); written.push(path.join(OUT, name + '-live-after.png'));
      await live.ctx.close(); await s.ctx.close();
    }
  } finally { await srv.close(); await closeBrowser(); }
  console.log(written.join('\n'));
})().catch((e) => { console.error(e); process.exit(1); });
