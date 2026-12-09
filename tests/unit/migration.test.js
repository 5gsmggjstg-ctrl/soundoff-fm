'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { serve, browser } = require('../helpers');

const ROOT = path.resolve(__dirname, '../..');
const BASE = 'deef1ac'; // pre-migration commit
const PAGES = ['index.html', 'services.html', 'info.html', 'test/index.html', 'test/services.html', 'test/info.html'];
const BLOCK_PAGES = PAGES.filter((p) => !p.endsWith('index.html'));
const SEL = 'body>main#info .wrap>*, #book>h1, #book>form'; // site.js clones #info into an inert aria-hidden .cl layer, so scope to the real one

const prefix = (p) => (p.startsWith('test/') ? '/test' : '');
const stem = (p) => path.basename(p, '.html');

test('every block has a unique data-b', async () => {
  const srv = await serve(ROOT);
  const b = await browser();
  try {
    for (const p of BLOCK_PAGES) {
      const page = await b.newPage();
      await page.goto(srv.url + '/' + p.replace(/\.html$/, ''));
      const ids = await page.$$eval(SEL, (els) => els.map((e) => e.getAttribute('data-b')));
      assert.ok(ids.length > 5, p + ' has blocks');
      for (const id of ids) assert.match(id || '', /^[a-z0-9]+(-[a-z0-9]+)*$/, p + ' bad id ' + id);
      assert.strictEqual(new Set(ids).size, ids.length, p + ' ids unique: ' + ids);
      assert.ok(ids.includes('form'), p + ' form id');
      await page.close();
    }
  } finally { await srv.close(); }
});

test('design links and css files exist', () => {
  for (const p of PAGES) {
    const html = fs.readFileSync(path.join(ROOT, p), 'utf8');
    const pre = prefix(p);
    const site = `<link rel="stylesheet" href="${pre}/design/site.css">`;
    assert.ok(html.includes('<link rel="stylesheet" href="styles.css">\n' + site + '\n'), p + ' site link after styles.css');
    const pageLink = `<link rel="stylesheet" href="${pre}/design/${stem(p)}.css">`;
    assert.ok(html.includes(site + '\n' + pageLink + '\n'), p + ' page link right after the site link');
  }
  for (const d of ['design', 'test/design']) {
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(ROOT, d, 'site.json'), 'utf8')), { v: 1 });
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(ROOT, d, 'index.json'), 'utf8')), { v: 1 });
    for (const f of ['site', 'index', 'services', 'info']) {
      const css = path.join(ROOT, d, f + '.css');
      assert.strictEqual(fs.readFileSync(css, 'utf8').trim(), '/* written by the soundOFF editor */');
    }
  }
});

// Task 5 intentionally replaced the v1 `?edit` loader (/edit.js) with the /edit/ redirect; undo that so the rest still compares.
const V1_LOADER = "<script>if(/[?&]edit(=|&|$)/.test(location.search))document.head.appendChild(document.createElement('script')).src='/edit.js'</script>";
const strip = (s) => s.replace(/<script>if\(\/\[\?&\]edit[^\n]*location\.replace\('\/edit\/#'\+ep\)\}<\/script>/, () => V1_LOADER).replace(/ data-b="[^"]*"/g, '').replace(/<link rel="stylesheet" href="[^"]*\/design\/[^"]*">\n/g, '');

test('migration changes nothing but data-b attributes and design links', () => {
  for (const p of PAGES) {
    const old = execFileSync('git', ['show', BASE + ':' + p], { cwd: ROOT, encoding: 'utf8' });
    const now = fs.readFileSync(path.join(ROOT, p), 'utf8');
    assert.notStrictEqual(now, old, p + ' was migrated');
    assert.strictEqual(strip(now), old, p);
  }
});

test('pages look identical after migration', { timeout: 540000 }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'old-'));
  fs.cpSync(ROOT, tmp, { recursive: true, filter: (s) => !/[\\/](\.git|\.superpowers|tests|node_modules)([\\/]|$)/.test(s) });
  for (const p of PAGES) fs.writeFileSync(path.join(tmp, p), execFileSync('git', ['show', BASE + ':' + p], { cwd: ROOT, encoding: 'utf8' }));
  const [a, z] = await Promise.all([serve(tmp), serve(ROOT)]);
  const { devices } = require('playwright');
  const b = await browser();
  const shot = async (url, ctxOpts) => {
    const ctx = await b.newContext(ctxOpts);
    const page = await ctx.newPage();
    await page.goto(url);
    await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    const buf = await page.screenshot({ fullPage: true });
    await ctx.close();
    return buf;
  };
  try {
    for (const [name, opts] of [['desktop', { viewport: { width: 1280, height: 800 } }], ['phone', devices['iPhone 13']]]) {
      for (const p of PAGES) {
        const u = '/' + p.replace(/index\.html$/, '').replace(/\.html$/, '');
        // The page has a small pre-existing render flicker (~38x4px near the viewport bottom flips between
        // two states even old-vs-old), so accept when the sets of renders (5 each) intersect; a real change never matches.
        const hashes = async (srvUrl) => {
          const h = new Set();
          for (let n = 0; n < 5; n++) h.add(require('crypto').createHash('sha1').update(await shot(srvUrl + u, opts)).digest('hex'));
          return h;
        };
        const [ho, hn] = [await hashes(a.url), await hashes(z.url)];
        const same = [...ho].some((x) => hn.has(x));
        assert.ok(same, `${p} differs on ${name}`);
      }
    }
  } finally { await a.close(); await z.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
});
