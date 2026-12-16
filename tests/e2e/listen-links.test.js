'use strict';
/* Setlist "Listen on" links: a selected setlist's Block panel has Spotify / Apple Music / TIDAL fields filled from its own links.
   Typing in them (real clicks and keys) adds, changes or removes the matching <a> at the end of the setlist's paragraph; Publish
   (GitHub mocked) must write exactly those anchors, nothing else (no site-made listen row). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { devices } = require('playwright');
const { serve, browser, mockGitHub, SITE } = require('../helpers.js');

let srv;
test.before(async () => { srv = await serve(SITE); });
test.after(async () => { await srv.close(); });

const SL = 'setlist-fine-dining';
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8');
const HEADER = '/* written by the soundOFF editor */\n';
const ENVS = { desktop: { viewport: { width: 1600, height: 1100 } }, phone: Object.assign({}, devices['iPhone 13']) };
const TAP = { desktop: 'click', phone: 'tap' };

async function open(env, opts) {
  const b = await browser();
  const ctx = await b.newContext(ENVS[env]);
  await ctx.addInitScript(() => { try { localStorage.setItem('sof-edit-token', 'tok'); } catch (e) { /* ignore */ } });
  const page = await ctx.newPage();
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  const gh = await mockGitHub(page, {
    'services.html': read('services.html'), 'info.html': read('info.html'),
    'design/services.css': HEADER, 'design/site.css': HEADER, 'design/site.json': '{"v":1}\n',
  });
  await page.goto(srv.url + '/edit/#services');
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  const fr = page.frames().find((f) => f.url().endsWith('/services'));
  await fr.waitForFunction(() => window.SOFframe && window.SOFframe.history && document.querySelector('[data-b=process]'));
  await page.waitForFunction(() => SOFshell.draftsReady, null, { timeout: 8000 });
  if (env === 'desktop') await page.evaluate(() => SOFshell.pinch(1, 640, 400));
  return { ctx, page, fr, gh, env, requests, original: read('services.html') };
}
const how = (s) => TAP[s.env];
/* a real pointer press at the centre of a shell element, after checking nothing covers it there */
async function press(s, q) {
  await s.page.$eval(q, (e) => e.scrollIntoView({ block: 'center' }));
  const r = await s.page.locator(q).boundingBox();
  assert.ok(r, q + ' has no box');
  const x = r.x + r.width / 2, y = r.y + r.height / 2;
  assert.ok(await s.page.evaluate(([x, y, q]) => { const e = document.elementFromPoint(x, y); return !!(e && e.closest(q)); }, [x, y, q]), q + ' is covered at its centre ' + JSON.stringify([r, await s.page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return [e && e.outerHTML.slice(0, 100), JSON.stringify(document.querySelector('#insp').getBoundingClientRect())]; }, [x, y])]));
  if (how(s) === 'tap') await s.page.touchscreen.tap(x, y); else await s.page.mouse.click(x, y);
  return r;
}
async function pick(s, id) { // select a block the way a tap would, then wait for its panel (the phone sheet slides up)
  await s.fr.evaluate((i) => SOFframe.select([i]), id);
  await s.page.waitForFunction(() => document.querySelector('#kick').textContent === 'Block');
  if (s.env === 'phone') { await s.page.waitForFunction(() => document.querySelector('#insp').classList.contains('open') && !document.querySelector('#ib').inert); await s.page.waitForTimeout(450); }
}
const state = (s) => s.fr.evaluate(() => SOFframe.state());
async function publish(s) { // one more commit on main (the toast of an earlier publish may still be showing)
  const n = s.gh.commits.length;
  await s.page.click('#publish');
  for (let i = 0; i < 100 && s.gh.commits.length === n; i++) await s.page.waitForTimeout(50);
  assert.strictEqual(s.gh.commits.length, n + 1, 'Publish made a commit');
  await s.page.waitForFunction(() => !document.querySelector('#publish').disabled);
  await s.page.evaluate(() => { document.querySelector('#toast').hidden = true; }); // the 10 s "View commit" toast sits over the phone sheet
}
/* type into a shell field: a real press to focus it, then the keyboard; leaving it (Tab) is the field's change */
async function type(s, q, text, leave) {
  await press(s, q);
  await s.page.keyboard.press('Control+A');
  if (text) await s.page.keyboard.type(text); else await s.page.keyboard.press('Backspace');
  if (leave !== false) await s.page.keyboard.press('Tab');
}

const F = (k) => '#ib>.sec[data-k=listen] input[data-ls=' + k + ']';
const A = (href, text) => '<a href="' + href + '" target="_blank" rel="noopener noreferrer">' + text + '</a>';
const SP0 = 'https://open.spotify.com/user/31xl5mr6bu62ktvg2p6vv5uovmdi/playlists';
const AP = 'https://music.apple.com/us/playlist/fine/pl.123', TD = 'https://tidal.com/playlist/1d8e0c1e-0000-4000-8000-000000000000', SP1 = 'https://open.spotify.com/playlist/37i9dQZF1DX4sWSpwq3LiO';

for (const env of ['desktop', 'phone']) {
  test(env + ': a setlist shows its links in Listen on; adding, changing and clearing them publishes exactly the anchors', async () => {
    const s = await open(env);
    await pick(s, 'process');
    assert.ok(!(await s.page.$('#ib>.sec[data-k=listen]')), 'only a setlist has Listen on');
    await pick(s, SL);
    assert.deepStrictEqual(await s.page.$$eval('#ib>.sec', (x) => x.map((d) => d.getAttribute('data-k'))), ['size', 'style', 'info', 'listen', 'arrange', 'entrance']);
    assert.strictEqual(await s.page.inputValue(F('spotify')), SP0, 'filled from the setlist');
    assert.strictEqual(await s.page.inputValue(F('apple')), '');
    assert.strictEqual(await s.page.inputValue(F('tidal')), '');
    // the existing Spotify profile link is kept, with a note that it gets no preview tab; the other fields have none
    const note = (k) => s.page.$eval(F(k), (i) => { const n = i.closest('label').nextElementSibling; return n.hidden ? '' : n.textContent; });
    assert.strictEqual(await note('spotify'), 'Saved. No preview tab for this kind of link (use a playlist, album or track link).');
    assert.strictEqual(await note('apple'), '');
    assert.ok((await s.page.textContent('#ib>.sec[data-k=listen]')).includes('New tabs appear after publishing.'));
    // add Apple Music and TIDAL
    await type(s, F('apple'), AP);
    await type(s, F('tidal'), TD);
    assert.strictEqual(await note('apple') + await note('tidal'), '', 'playlist links get a tab: no note');
    await type(s, F('tidal'), 'https://tidal.com/artist/123');
    assert.ok((await note('tidal')).startsWith('Saved. No preview tab'), 'an artist link does not');
    await type(s, F('tidal'), TD);
    assert.strictEqual(await note('tidal'), '');
    assert.ok(await s.fr.evaluate(() => SOFframe.history.canUndo()), 'a link is a history step');
    await publish(s);
    const tail0 = '<br>' + A(SP0, 'open on spotify') + '</p>';
    assert.ok(s.original.includes(tail0));
    assert.strictEqual(s.gh.files['services.html'],
      s.original.replace(tail0, '<br>' + A(SP0, 'open on spotify') + ' ' + A(AP, 'open on apple music') + ' ' + A(TD, 'open on tidal') + '</p>'));
    // change Spotify, clear TIDAL
    await pick(s, SL);
    assert.strictEqual(await s.page.inputValue(F('tidal')), TD);
    await type(s, F('spotify'), SP1);
    await type(s, F('tidal'), '');
    await publish(s);
    assert.strictEqual(s.gh.files['services.html'],
      s.original.replace(tail0, '<br>' + A(SP1, 'open on spotify') + ' ' + A(AP, 'open on apple music') + '</p>'));
    assert.ok(!/data-gen|lsn/.test(s.gh.files['services.html']), 'nothing site-made is saved');
    // an address of another service is refused, not saved
    await pick(s, SL);
    await type(s, F('apple'), 'https://example.com/x');
    assert.strictEqual(await s.page.getAttribute(F('apple'), 'aria-invalid'), 'true');
    assert.strictEqual((await state(s)).text[SL].includes('example.com'), false);
    await s.ctx.close();
  });
}

test('a bare address gets https://, and adding then clearing a link leaves the setlist as it was', async () => {
  const s = await open('desktop');
  const id = 'setlist-sunrays-on-cold-skin', before = (await state(s)).struct;
  await pick(s, id);
  assert.ok((await s.page.inputValue(F('spotify'))).includes('/playlist/73pQUpLSLflaAKnaJQe2CL'), 'a setlist with a playlist link');
  await type(s, F('apple'), 'music.apple.com/us/album/x/1');
  assert.ok((await state(s)).text[id].includes(A('https://music.apple.com/us/album/x/1', 'open on apple music')));
  await type(s, F('apple'), '');
  assert.ok(!(await state(s)).text[id].includes('apple'), 'the link is gone');
  assert.ok((await state(s)).text[id].endsWith('open on spotify</a></p>'), 'the paragraph ends as it did');
  assert.deepStrictEqual((await state(s)).struct, before);
  await s.ctx.close();
});
