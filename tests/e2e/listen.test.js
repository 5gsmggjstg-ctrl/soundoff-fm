'use strict';
/* Setlists link out, nothing is embedded (test/site.js): no player row or iframe is made, nothing loads from a
   streaming service, and the "open on …" links stay right after the track listing. */
const test = require('node:test');
const assert = require('node:assert');
const { serve, browser, SITE } = require('../helpers.js');

let srv;
test.before(async () => { srv = await serve(SITE); });
test.after(async () => { await srv.close(); });

const SL = '#info [data-b="setlist-sunrays-on-cold-skin"]';

test('an open setlist has no embedded player, only its link after the track listing', async () => {
  const b = await browser();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const hosts = [];
  page.on('request', (r) => { const h = new URL(r.url()).hostname; if (/spotify|apple|tidal/.test(h)) hosts.push(h); });
  await page.goto(srv.url + '/test/services');
  await page.evaluate(() => [].forEach.call(document.querySelectorAll('details.sl'), (x) => { x.open = true; }));
  await page.waitForTimeout(200);
  assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#info iframe, [data-gen="listen"]').length), 0);
  const last = await page.$eval(SL + '>p', (p) => { const a = p.querySelectorAll('a[href]'); const x = a[a.length - 1]; return [x.textContent, x.getAttribute('href'), x.target]; });
  assert.deepStrictEqual(last, ['open on spotify', 'https://open.spotify.com/playlist/73pQUpLSLflaAKnaJQe2CL', '_blank']);
  assert.deepStrictEqual(hosts, [], 'nothing loads from a streaming service');
  await ctx.close();
});
