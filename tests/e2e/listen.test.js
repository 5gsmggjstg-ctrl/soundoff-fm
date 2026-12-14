'use strict';
/* Setlist listen switcher (test/site.js): tabs come from the setlist's own links, nothing loads until a tap,
   the pick is remembered, and the editor never saves the site-made row. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { serve, browser, mockGitHub, SITE } = require('../helpers.js');

let srv;
test.before(async () => { srv = await serve(SITE); });
test.after(async () => { await srv.close(); });

const SL = '#info [data-b="setlist-sunrays-on-cold-skin"]';
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8');
/* the sunrays setlist also links Apple Music and TIDAL */
const MORE = read('test/services.html').replace('<a href="https://open.spotify.com/playlist/73pQUpLSLflaAKnaJQe2CL"',
  '<a href="https://music.apple.com/ca/playlist/sunrays/pl.u-abc123">apple</a> <a href="https://tidal.com/browse/playlist/1a2b3c4d-0000-1111-2222-333344445555">tidal</a> <a href="https://open.spotify.com/playlist/73pQUpLSLflaAKnaJQe2CL"');

async function site(more) {
  const b = await browser();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  if (more) await page.route('**/test/services', (r) => r.fulfill({ contentType: 'text/html', body: MORE }));
  await page.goto(srv.url + '/test/services');
  await page.waitForSelector(SL + ' [data-gen="listen"]', { state: 'attached' });
  return { ctx, page };
}
const openSl = (page, sel) => page.evaluate((s) => { document.querySelector(s).open = true; }, sel);
const frame = (page, sel) => page.evaluate((s) => { const i = document.querySelector(s + ' [data-gen="listen"] iframe'); return i && i.getAttribute('src'); }, sel);

test('one tab per linked service, in Spotify, Apple Music, TIDAL order', async () => {
  const s = await site(true);
  const tabs = await s.page.$$eval(SL + ' [data-gen="listen"] button', (b) => b.filter((x) => !x.closest('.cl')).map((x) => [x.textContent, x.dataset.src]));
  assert.deepStrictEqual(tabs, [
    ['Spotify', 'https://open.spotify.com/embed/playlist/73pQUpLSLflaAKnaJQe2CL'],
    ['Apple Music', 'https://embed.music.apple.com/ca/playlist/sunrays/pl.u-abc123'],
    ['TIDAL', 'https://embed.tidal.com/playlists/1a2b3c4d-0000-1111-2222-333344445555'],
  ]);
  // a setlist that links only a Spotify profile (no playlist) gets no row
  assert.strictEqual(await s.page.$$eval('#info [data-b="setlist-ready-to-go"] [data-gen="listen"]', (b) => b.length), 0);
  await s.ctx.close();
});

test('nothing loads until a tap; the pick is remembered and opens by itself next time', async () => {
  const s = await site(true);
  await openSl(s.page, SL);
  await s.page.waitForTimeout(100);
  assert.strictEqual(await frame(s.page, SL), null);
  await s.page.evaluate((sl) => document.querySelector(sl + ' [data-gen="listen"] button[data-k="tidal"]').click(), SL);
  assert.strictEqual(await frame(s.page, SL), 'https://embed.tidal.com/playlists/1a2b3c4d-0000-1111-2222-333344445555');
  assert.strictEqual(await s.page.evaluate(() => localStorage.getItem('sof-stream')), 'tidal');
  await s.page.evaluate((sl) => document.querySelector(sl + ' [data-gen="listen"] button[data-k="spotify"]').click(), SL);
  assert.strictEqual(await frame(s.page, SL), 'https://open.spotify.com/embed/playlist/73pQUpLSLflaAKnaJQe2CL');
  assert.strictEqual(await s.page.$eval(SL + ' [aria-selected=true]', (b) => b.dataset.k), 'spotify');
  // after a reload, opening the setlist shows the remembered service at once
  await s.page.reload();
  await s.page.waitForSelector(SL + ' [data-gen="listen"]', { state: 'attached' });
  assert.strictEqual(await frame(s.page, SL), null);
  await openSl(s.page, SL);
  await s.page.waitForFunction((x) => document.querySelector(x + ' [data-gen="listen"] iframe'), SL);
  assert.strictEqual(await frame(s.page, SL), 'https://open.spotify.com/embed/playlist/73pQUpLSLflaAKnaJQe2CL');
  // the sticky-text knockout copy never holds a second player
  assert.strictEqual(await s.page.evaluate(() => document.querySelectorAll('.cl iframe').length), 0);
  await s.ctx.close();
});

test('the editor never saves the listen row', async () => {
  const b = await browser();
  const ctx = await b.newContext({ viewport: { width: 1600, height: 1100 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('sof-edit-token', 'tok'); localStorage.setItem('sof-stream', 'spotify'); } catch (e) { /* ignore */ } });
  const page = await ctx.newPage();
  const HEADER = '/* written by the soundOFF editor */\n';
  const gh = await mockGitHub(page, {
    'test/services.html': read('test/services.html'), 'test/info.html': read('test/info.html'),
    'test/design/services.css': HEADER, 'test/design/site.css': HEADER, 'test/design/site.json': '{"v":1}\n',
  });
  await page.goto(srv.url + '/edit/#test/services');
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  const fr = page.frames().find((f) => f.url().endsWith('/test/services'));
  await fr.waitForFunction(() => window.SOFframe && window.SOFframe.history && document.querySelector('[data-gen="listen"]'));
  await page.waitForFunction(() => SOFshell.draftsReady, null, { timeout: 8000 });
  await fr.evaluate((sl) => { document.querySelector(sl).open = true; }, SL);
  await fr.waitForFunction((sl) => document.querySelector(sl + ' [data-gen="listen"] iframe'), SL);
  // a structural edit makes the editor write the whole body
  await fr.evaluate(() => SOFframe.select(['step-live']));
  await fr.evaluate(() => document.querySelector('#sof-tb [data-a="more"]').click());
  await fr.evaluate(() => document.querySelector('#sof-tb [data-a="del"]').click());
  await page.click('#publish');
  await page.locator('#toast a').waitFor();
  const out = gh.files['test/services.html'];
  assert.ok(!out.includes('data-b="step-live"'));
  assert.ok(!/data-gen|class="lsn"|embed\.|<iframe/.test(out), 'site-made row leaked into the HTML');
  assert.ok(out.includes('https://open.spotify.com/playlist/73pQUpLSLflaAKnaJQe2CL'));
  await ctx.close();
});
