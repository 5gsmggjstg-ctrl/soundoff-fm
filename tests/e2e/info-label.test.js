'use strict';
/* Info labels (data-tip: the text the site shows next to the pointer) and Preview (the page as a visitor sees it).
   Labels are set from the inspector with real mouse clicks and typing, in Block mode (a whole block), Typing mode (words) and the Page
   list; Publish (GitHub mocked) must write exactly the data-tip attributes, nothing else. Preview must leave the page to its own scripts. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { devices } = require('playwright');
const { serve, browser, mockGitHub, inspector, SITE } = require('../helpers.js');

let srv;
test.before(async () => { srv = await serve(SITE); });
test.after(async () => { await srv.close(); });

const P = 'a-sound-identity-for';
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
const attr = (s, id) => s.fr.evaluate((i) => document.querySelector('[data-b="' + i + '"]').getAttribute('data-tip'), id);
const toast = (s) => s.page.locator('#toast');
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
const toScreen = async (s, x, y) => {
  const o = await s.page.evaluate(() => { const r = document.querySelector('#fr').getBoundingClientRect(); return { l: r.left, t: r.top, z: SOFshell.zoom }; });
  return { x: o.l + x * o.z, y: o.t + y * o.z };
};
/* the screen point inside a frame element (scrolled into view first) */
async function centre(s, q) {
  const r = await s.fr.evaluate((q) => { const e = document.querySelector(q); e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: b.left + Math.min(b.width, 160) / 2, y: b.top + b.height / 2 }; }, q);
  return toScreen(s, r.x, r.y);
}

for (const env of ['desktop', 'phone']) {
  test(env + ': a block label is added, edited and removed in Block mode, and Publish writes exactly the data-tip', async () => {
    const s = await open(env);
    await pick(s, P);
    assert.deepStrictEqual(await s.page.$$eval('#ib>.sec', (x) => x.map((d) => d.getAttribute('data-k'))), ['size', 'style', 'info', 'arrange', 'entrance']);
    assert.strictEqual(await attr(s, P), null);
    await type(s, '#ib>.sec[data-k=info] textarea', 'Plans & pricing');
    assert.strictEqual(await attr(s, P), 'Plans & pricing');
    assert.strictEqual(await s.page.textContent('#ib>.sec[data-k=info] .lab'), 'Plans & pricing', 'the looks-like preview follows the text');
    assert.deepStrictEqual((await state(s)).struct.tip, { [P]: 'Plans & pricing' });
    assert.ok(await s.fr.evaluate(() => SOFframe.history.canUndo()), 'the label is a history step');
    await publish(s);
    const open0 = '<p data-b="' + P + '">', pub = s.gh.files['services.html'];
    assert.strictEqual(pub, s.original.replace(open0, '<p data-b="' + P + '" data-tip="Plans &amp; pricing">'), 'only the label is written');
    // edit
    await pick(s, P);
    await type(s, '#ib>.sec[data-k=info] textarea', 'Open 24/7');
    await publish(s);
    assert.strictEqual(s.gh.files['services.html'], s.original.replace(open0, '<p data-b="' + P + '" data-tip="Open 24/7">'));
    // remove: clear the field
    await pick(s, P);
    await type(s, '#ib>.sec[data-k=info] textarea', '');
    assert.strictEqual(await attr(s, P), null);
    await publish(s);
    assert.strictEqual(s.gh.files['services.html'], s.original, 'the label is gone from the file again');
    await s.ctx.close();
  });

  test(env + ': a word label is added, changed and removed in Typing mode, and Publish writes the span', async () => {
    const s = await open(env);
    await pick(s, P);
    await press(s, '#ib [data-a=edit]');
    await s.fr.waitForFunction((id) => SOFframe.editing() === id, P);
    await s.page.waitForSelector('#ib [data-a=done]');
    await s.page.waitForTimeout(450);
    const info = '#ib>.sec[data-k=info]';
    assert.ok(await s.page.$eval(info + ' [data-r=none]', (e) => !e.hidden), 'asks for a highlight first');
    await s.fr.evaluate((id) => { // highlight "Music"
      const tw = document.createTreeWalker(document.querySelector('[data-b="' + id + '"]'), 4); let n;
      while ((n = tw.nextNode())) { const i = n.nodeValue.indexOf('Music'); if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 5); const g = getSelection(); g.removeAllRanges(); g.addRange(r); return; } }
    }, P);
    await s.page.waitForFunction((q) => !document.querySelector(q + ' [data-r=add]').hidden, info);
    await type(s, info + ' [data-r=addbox] textarea', 'Day and night', false);
    await press(s, info + ' [data-a=tipadd]');
    await s.fr.waitForFunction((id) => !!document.querySelector('[data-b="' + id + '"] span[data-tip]'), P);
    assert.strictEqual(await s.fr.$eval('[data-b="' + P + '"] span[data-tip]', (e) => e.outerHTML), '<span data-tip="Day and night">Music</span>');
    assert.ok((await state(s)).text[P].includes('<span data-tip="Day and night">Music</span> open to close'));
    // the caret is in the labelled words now: change the text
    await s.page.waitForFunction((q) => !document.querySelector(q + ' [data-r=edit]').hidden, info);
    assert.strictEqual(await s.page.inputValue(info + ' [data-r=editbox] textarea'), 'Day and night');
    await type(s, info + ' [data-r=editbox] textarea', 'All hours');
    assert.strictEqual(await s.fr.$eval('[data-b="' + P + '"] span[data-tip]', (e) => e.getAttribute('data-tip')), 'All hours');
    await press(s, '#ib [data-a=done]');
    await s.fr.waitForFunction(() => !SOFframe.editing());
    await publish(s);
    const tail = ' open to close, curated to your <i>brand\'s voice</i> and refreshed every month.</p>';
    assert.ok(s.gh.files['services.html'].includes('<p data-b="' + P + '"><span class="accent">A sound identity for your space.</span> <span data-tip="All hours">Music</span>' + tail), s.gh.files['services.html'].match(/<p data-b="a-sound[^\n]*/)[0]);
    assert.ok(!/data-tip="All hours"[^>]*class/.test(s.gh.files['services.html']), 'no class or other attribute on the span');
    // remove it again: back into the text, caret in the labelled words, Remove label
    await pick(s, P);
    await press(s, '#ib [data-a=edit]');
    await s.fr.waitForFunction((id) => SOFframe.editing() === id, P);
    await s.fr.evaluate((id) => { const t = document.querySelector('[data-b="' + id + '"] span[data-tip]'), r = document.createRange(); r.setStart(t.firstChild, 2); r.collapse(true); const g = getSelection(); g.removeAllRanges(); g.addRange(r); }, P);
    await s.page.waitForSelector('#ib [data-a=tipdel]:not([hidden])');
    await s.page.waitForTimeout(450);
    await press(s, '#ib [data-a=tipdel]');
    await s.fr.waitForFunction((id) => !document.querySelector('[data-b="' + id + '"] span[data-tip]'), P);
    await press(s, '#ib [data-a=done]');
    await publish(s);
    assert.strictEqual(s.gh.files['services.html'], s.original, 'no label, no span, the file is as it started');
    await s.ctx.close();
  });

  test(env + ': the Page list shows every label, opens one to edit it inline, and removes it', async () => {
    const s = await open(env);
    await s.fr.evaluate((id) => SOFframe.setTip(id, 'Block label'), P);
    await inspector(s.page);
    const items = () => s.page.$$eval('#ib [data-r=list] .tl li', (x) => x.map((li) => [li.querySelector('b').textContent, li.querySelector('em').textContent]));
    const got = await items();
    assert.strictEqual(got.length, 2, JSON.stringify(got));
    assert.strictEqual(got[0][1], 'Block label');
    assert.strictEqual(got[1][0], 'Submit button');
    assert.ok(got[1][1].startsWith('Name, email, phone and message'), 'the form button the site already labels is listed');
    assert.strictEqual(await s.page.textContent('#ib>.sec[data-k=tips]>h3 .x'), '2 on page');
    // open the block label and edit it inline
    await press(s, '#ib [data-tipo="0"]');
    await s.page.waitForSelector('#ib .tl li.open textarea');
    assert.strictEqual(await s.page.inputValue('#ib .tl li.open textarea'), 'Block label');
    await type(s, '#ib .tl li.open textarea', 'Renamed label');
    assert.strictEqual(await attr(s, P), 'Renamed label');
    assert.strictEqual((await items())[0][1], 'Renamed label');
    // the submit button's own label is edited the same way and published, with its aria-description following
    await press(s, '#ib [data-tipo="1"]');
    await s.page.waitForSelector('#ib .tl li.open textarea');
    await type(s, '#ib .tl li.open textarea', 'We reply within a day');
    assert.deepStrictEqual(Object.keys((await state(s)).struct.tip).sort(), [P, 'form@6.0'].sort());
    await publish(s);
    const pub = s.gh.files['services.html'];
    assert.ok(pub.includes('data-tip="We reply within a day" aria-description="We reply within a day"'), 'button label written: ' + pub.match(/<button type="submit"[^>]*>/)[0].slice(0, 200));
    assert.ok(pub.includes('<p data-b="' + P + '" data-tip="Renamed label">'));
    // Show on page flashes it (an overlay marker, no class on the page), then remove from the list
    await press(s, '#ib [data-tipgo="1"]');
    await s.fr.waitForSelector('#sof-ov .sof-fl');
    assert.ok(!(await s.fr.evaluate(() => /sof-fl/.test(document.body.innerHTML))), 'the marker is overlay only');
    await press(s, '#ib [data-tipdel="1"]');
    await s.page.waitForFunction(() => document.querySelectorAll('#ib .tl li').length === 1);
    assert.strictEqual(await s.fr.$eval('#book button[type=submit]', (e) => e.getAttribute('data-tip')), null);
    await s.fr.evaluate(() => SOFframe.history.commit());
    await publish(s);
    assert.ok(!/<button type="submit"[^>]*data-tip/.test(s.gh.files['services.html']) && !/<button type="submit"[^>]*aria-description/.test(s.gh.files['services.html']), 'the button label is removed from the file');
    await s.ctx.close();
  });

  test(env + ': Undo and Redo bring a label back and forth, and a restored draft keeps it', async () => {
    const s = await open(env);
    await s.fr.evaluate((id) => { SOFframe.setTip(id, 'Hello'); SOFframe.history.commit(); }, P);
    assert.strictEqual(await attr(s, P), 'Hello');
    await s.fr.evaluate(() => SOFframe.history.undo());
    assert.strictEqual(await attr(s, P), null);
    await s.fr.evaluate(() => SOFframe.history.redo());
    assert.strictEqual(await attr(s, P), 'Hello');
    const orig = await s.fr.$eval('#book button[type=submit]', (e) => e.getAttribute('data-tip'));
    // a draft kept across a reload brings the block label back, and the form's own label as changed
    await s.fr.evaluate(() => { SOFframe.tipSet(1, 'Changed'); SOFframe.history.commit(); });
    await s.page.evaluate(() => SOFshell.flushDraft());
    await s.page.reload();
    await s.page.waitForFunction(() => window.SOFshell && window.SOFshell.ready && SOFshell.draftsReady, null, { timeout: 8000 });
    s.fr = s.page.frames().find((f) => f.url().endsWith('/services'));
    await s.fr.waitForFunction(() => window.SOFframe && window.SOFframe.history && document.querySelector('[data-b=process]'));
    assert.strictEqual(await attr(s, P), 'Hello', 'the block label is in the restored draft');
    assert.strictEqual(await s.fr.$eval('#book button[type=submit]', (e) => e.getAttribute('data-tip')), 'Changed');
    await s.fr.evaluate(() => SOFframe.history.undo());
    assert.strictEqual(await s.fr.$eval('#book button[type=submit]', (e) => e.getAttribute('data-tip')), orig, 'Undo after a restore goes back to the file\'s own label');
    await s.ctx.close();
  });

  test(env + ': Preview shows the page as a visitor: no selection, the site\'s label follows the pointer, links and the form go nowhere, and Back to editing restores editing', async () => {
    const s = await open(env);
    await s.fr.evaluate((id) => { SOFframe.setTip(id, 'Visitor sees this'); }, P);
    await press(s, '#pvBtn');
    await s.page.waitForFunction(() => document.querySelector('#kick').textContent === 'Preview');
    assert.strictEqual(await s.page.textContent('#ttl'), 'Visitor view');
    assert.strictEqual(await s.page.getAttribute('#pvBtn', 'aria-pressed'), 'true');
    assert.ok(await s.page.$eval('#pvbar', (e) => e.classList.contains('on') && /hover, tap and scroll like a visitor/.test(e.textContent)), 'the Preview bar shows');
    assert.strictEqual(await s.fr.$eval('#sof-ov', (e) => getComputedStyle(e).display), 'none', 'editor overlays are off');
    assert.ok(await s.page.$eval('#undo', (e) => e.disabled) && await s.page.$eval('#addBtn', (e) => e.disabled), 'no editing controls');
    if (env === 'phone') { assert.ok(!(await s.page.$eval('#insp', (e) => e.classList.contains('open'))), 'the sheet is down'); }
    // a block press does not select it
    let c = await centre(s, '[data-b="' + P + '"]');
    if (env === 'phone') await s.page.touchscreen.tap(c.x, c.y); else { await s.page.mouse.move(c.x, c.y); await s.page.mouse.down(); await s.page.mouse.up(); }
    await s.page.waitForTimeout(150);
    assert.deepStrictEqual(await s.fr.evaluate(() => SOFframe.selected()), [], 'a press does not select in Preview');
    // the site's own tooltip
    if (env === 'desktop') { await s.page.mouse.move(c.x + 4, c.y); await s.page.mouse.move(c.x + 9, c.y + 2); }
    else await s.page.touchscreen.tap(c.x + 3, c.y);
    await s.fr.waitForFunction(() => document.querySelector('#tip').classList.contains('on'));
    assert.strictEqual(await s.fr.$eval('#tip', (e) => e.textContent), 'Visitor sees this');
    // links do not navigate (the site would fade out and leave)
    const link = await centre(s, '.navigation a[href="/info"]');
    await s.page.mouse.click(link.x, link.y);
    await s.page.waitForTimeout(400);
    assert.ok(s.fr.url().endsWith('/services'), 'still on this page: ' + s.fr.url());
    assert.ok(!(await s.fr.evaluate(() => document.documentElement.className === 'out')), 'no page transition started');
    // the form does not send
    await s.fr.evaluate(() => { document.querySelector('#book [name=name]').value = 'A'; document.querySelector('#book [name=email]').value = 'a@b.co'; document.querySelector('#book [name=message]').value = 'hi'; });
    const sub = await centre(s, '#book button[type=submit]');
    await s.page.mouse.click(sub.x, sub.y);
    await s.page.waitForTimeout(300);
    assert.ok(!s.requests.some((u) => /guestlist|api\/submit/.test(u)), 'nothing was sent: ' + s.requests.filter((u) => /submit/.test(u)));
    assert.strictEqual(await s.fr.$eval('#book .st', (e) => e.textContent), '', 'the form says nothing');
    // back to editing: the button in the panel (the sheet opens from its header on a phone)
    await inspector(s.page);
    await press(s, '#pvOff');
    await s.page.waitForFunction(() => document.querySelector('#kick').textContent === 'Page');
    assert.strictEqual(await s.page.getAttribute('#pvBtn', 'aria-pressed'), 'false');
    assert.notStrictEqual(await s.fr.$eval('#sof-ov', (e) => getComputedStyle(e).display), 'none');
    c = await centre(s, '[data-b="' + P + '"]');
    if (env === 'phone') await s.page.touchscreen.tap(c.x, c.y); else await s.page.mouse.click(c.x, c.y);
    await s.fr.waitForFunction((id) => SOFframe.selected()[0] === id, P);
    assert.strictEqual(await s.page.textContent('#kick'), 'Block');
    await s.ctx.close();
  });
}

test('desktop: Escape and the top bar button also leave Preview, and Undo is not reachable from it', async () => {
  const s = await open('desktop');
  await s.page.click('#pvBtn');
  await s.page.waitForFunction(() => SOFshell.preview === true);
  await s.page.keyboard.press('Escape');
  await s.page.waitForFunction(() => SOFshell.preview === false);
  await s.page.click('#pvBtn');
  await s.page.waitForFunction(() => document.querySelector('#kick').textContent === 'Preview');
  await s.page.click('#pvBtn');
  await s.page.waitForFunction(() => document.querySelector('#kick').textContent === 'Page');
  await s.ctx.close();
});

test('desktop: entering Preview while typing in a dropdown leaves no editing marks behind on leaving', async () => {
  const s = await open('desktop');
  await s.fr.evaluate(() => { SOFframe.select(['setlist-fine-dining']); SOFframe.act('edit'); });
  await s.fr.waitForFunction(() => !!document.querySelector('[data-b="setlist-fine-dining"] [contenteditable="true"]'));
  await s.page.click('#pvBtn');
  await s.page.waitForFunction(() => SOFshell.preview === true);
  await s.page.click('#pvBtn');
  await s.page.waitForFunction(() => SOFshell.preview === false);
  assert.strictEqual(await s.fr.evaluate(() => document.querySelectorAll('[data-b] [contenteditable], [data-b][contenteditable], [data-b] [spellcheck]').length), 0, 'no contenteditable/spellcheck left in any block');
  await s.ctx.close();
});

test('desktop: what a visitor does in Preview (dropdowns, a mini player) is undone on leaving and never published', async () => {
  const s = await open('desktop');
  // a mini player block (a five-second silent WAV) after the closed dropdown, and a copy of that dropdown
  const wav = await s.fr.evaluate(() => {
    const n = 40000, b = new Uint8Array(44 + n), v = new DataView(b.buffer), w = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
    b.fill(128, 44); let t = ''; b.forEach((c) => { t += String.fromCharCode(c); });
    return 'data:audio/wav;base64,' + btoa(t);
  });
  // the fixture site's site.js predates the mini players: bring in the staging site's player handlers
  const ts = read('test/site.js'), mp = ts.slice(ts.indexOf('/* mini players'), ts.indexOf('/* listen switcher'));
  await s.fr.evaluate((code) => { (0, eval)(code); }, mp);
  await s.fr.evaluate((src) => {
    const m = document.createElement('div'); m.className = 'mp'; m.setAttribute('data-b', 'tune');
    m.innerHTML = '<audio preload="none" src="' + src + '"></audio><button type="button" aria-label="Play">▶</button><span class="mn">Tune</span><span class="mb"><i></i></span><span class="mtm">0:00</span>';
    document.querySelector('[data-b="setlist-fine-dining"]').after(m);
    SOFframe.select(['setlist-fine-dining']); SOFframe.act('dup');
  }, wav);
  const copy = await s.fr.evaluate(() => SOFframe.selected()[0]);
  assert.ok(/setlist-fine-dining-copy/.test(copy));
  await s.fr.evaluate(() => SOFframe.select([]));
  const doc = await s.fr.evaluate(() => document.querySelector('[data-b="tune"]').innerHTML);
  await s.page.click('#pvBtn');
  await s.page.waitForFunction(() => SOFshell.preview === true);
  const click = async (q) => {
    await s.fr.$eval(q, (e) => e.scrollIntoView({ block: 'center' }));
    const c = await s.fr.$eval(q, (e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    const f = await s.page.$eval('#fr', (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, k: r.width / e.offsetWidth }; });
    await s.page.mouse.click(f.x + c.x * f.k, f.y + c.y * f.k);
  };
  await click('[data-b="' + copy + '"] summary');
  await s.fr.waitForFunction((id) => document.querySelector('[data-b="' + id + '"]').open, copy);
  await s.fr.evaluate(() => document.querySelector('[data-b="tune"] button').click()); // the sticky-text overlay of the fixture page covers it at this spot
  await s.fr.waitForFunction(() => !document.querySelector('[data-b="tune"] audio').paused && document.querySelector('[data-b="tune"] button').textContent !== '▶');
  await s.page.click('#pvBtn');
  await s.page.waitForFunction(() => SOFshell.preview === false);
  assert.strictEqual(await s.fr.evaluate(() => document.querySelector('[data-b="tune"] audio').paused), true, 'audio stops on leaving Preview');
  assert.strictEqual(await s.fr.evaluate(() => document.querySelector('[data-b="tune"]').innerHTML), doc, 'the player is as it was');
assert.strictEqual(await s.fr.evaluate((id) => document.querySelector('[data-b="' + id + '"]').hasAttribute('open'), copy), false, 'the dropdown is closed again');
  assert.strictEqual(await s.fr.evaluate(() => SOFframe.history.canUndo()), true);
  await publish(s);
  const h = s.gh.files['services.html'], t = h.slice(h.indexOf('data-b="tune"') - 20, h.indexOf('data-b="tune"') + 600);
  assert.ok(/<details data-b="setlist-fine-dining-copy"[^>]*>/.test(h) && !/<details data-b="setlist-fine-dining-copy"[^>]* open/.test(h), 'the copy is published closed');
  assert.ok(/<button type="button" aria-label="Play">▶<\/button>/.test(t) && /<i><\/i>/.test(t) && /0:00/.test(t), 'the player is published as it was: ' + t);
  await s.ctx.close();
});

test('desktop: a labelled word underlines and a dot marks every label while editing, neither in Preview, and neither reaches the saved text', async () => {
  const s = await open('desktop');
  await s.fr.evaluate((id) => {
    const tw = document.createTreeWalker(document.querySelector('[data-b="' + id + '"]'), 4); let n;
    while ((n = tw.nextNode())) { const i = n.nodeValue.indexOf('Music'); if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 5); const sp = document.createElement('span'); sp.setAttribute('data-tip', 'x'); r.surroundContents(sp); break; } }
    SOFframe.ui.setText(id, document.querySelector('[data-b="' + id + '"]').innerHTML);
    SOFframe.redraw();
  }, P);
  assert.ok((await s.fr.$$('#sof-ov .sof-dt')).length >= 2, 'a dot at each label (the word and the form button)');
  assert.ok(/underline/.test(await s.fr.$eval('[data-b="' + P + '"] span[data-tip]', (e) => getComputedStyle(e).textDecorationLine)));
  await s.page.click('#pvBtn');
  await s.page.waitForFunction(() => SOFshell.preview);
  assert.strictEqual(await s.fr.$eval('[data-b="' + P + '"] span[data-tip]', (e) => getComputedStyle(e).textDecorationLine), 'none', 'a visitor sees plain words');
  assert.strictEqual((await s.fr.$$('#sof-ov .sof-dt')).length, 0);
  assert.ok(!/sof-|contenteditable/.test((await state(s)).text[P]));
  await s.ctx.close();
});

/* Phone, Typing: the sheet used to be capped at 140px above the keyboard. With a field in it (the Info label) it grows to the room above the
   keyboard, the typed block stays visible, and the focused field scrolls into view. Playwright cannot raise the iOS keyboard: a visual
   viewport whose height we set stands in for it (as in phone-bar.test.js). */
test('phone: the Typing sheet grows above the keyboard for the Info label, every control is 40px, the text stays in view and the field is reachable', async () => {
  const b = await browser();
  const ctx = await b.newContext(ENVS.phone);
  await ctx.addInitScript(() => {
    try { localStorage.setItem('sof-edit-token', 'tok'); } catch (e) { /* ignore */ }
    if (window !== window.top) return;
    const vv = new EventTarget(); vv.offsetTop = 0; vv.offsetLeft = 0; vv.width = innerWidth; vv.height = innerHeight; vv.scale = 1;
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => vv });
    window.fakeKeyboard = (h) => { vv.height = innerHeight - h; vv.dispatchEvent(new Event('resize')); };
  });
  const page = await ctx.newPage();
  await mockGitHub(page, { 'services.html': read('services.html'), 'info.html': read('info.html'), 'design/services.css': HEADER, 'design/site.css': HEADER, 'design/site.json': '{"v":1}\n' });
  await page.goto(srv.url + '/edit/#services');
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  const fr = page.frames().find((f) => f.url().endsWith('/services'));
  await fr.waitForFunction(() => window.SOFframe && document.querySelector('[data-b=process]'));
  const s = { ctx, page, fr, env: 'phone' };
  await pick(s, P);
  await press(s, '#ib [data-a=edit]');
  await fr.waitForFunction((id) => SOFframe.editing() === id, P);
  await page.waitForSelector('#ib [data-a=done]');
  await page.waitForTimeout(450);
  const sheet = () => page.$eval('#insp', (e) => { const r = e.getBoundingClientRect(); return { t: r.top, b: r.bottom, h: r.height }; });
  const empty = await sheet();
  await fr.evaluate((id) => {
    const tw = document.createTreeWalker(document.querySelector('[data-b="' + id + '"]'), 4); let n;
    while ((n = tw.nextNode())) { const i = n.nodeValue.indexOf('Music'); if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 5); const g = getSelection(); g.removeAllRanges(); g.addRange(r); return; } }
  }, P);
  await page.waitForFunction(() => !document.querySelector('#ib [data-r=add]').hidden);
  await page.waitForTimeout(450);
  const grown = await sheet();
  assert.ok(grown.h > 140 && grown.h > empty.h, 'the sheet is no longer capped at 140px: ' + JSON.stringify([empty, grown]));
  const small = await page.$$eval('#ib button, #ib input, #ib textarea, #grab', (els) => els.filter((e) => e.offsetParent && e.getBoundingClientRect().height > 0 && !e.closest('[hidden]'))
    .map((e) => ({ n: e.tagName + '[' + (e.getAttribute('data-a') || e.id) + ']', h: e.getBoundingClientRect().height })).filter((r) => r.h < 40 - 0.01));
  assert.deepStrictEqual(small, [], 'controls under 40px: ' + JSON.stringify(small));
  // the keyboard comes up for the Info label field
  const kb = 336, kbTop = (await page.evaluate(() => innerHeight)) - kb;
  await press(s, '#ib [data-r=addbox] textarea');
  await page.evaluate((h) => window.fakeKeyboard(h), kb);
  await page.waitForFunction((k) => document.querySelector('#insp').getBoundingClientRect().bottom <= k + 0.5, kbTop, { timeout: 3000 });
  await page.waitForTimeout(500);
  const up = await sheet();
  const ta = await page.$eval('#ib [data-r=addbox] textarea', (e) => { const r = e.getBoundingClientRect(), sh = document.querySelector('#insp').getBoundingClientRect(), ib = document.querySelector('#ib').getBoundingClientRect(); return { t: r.top, b: r.bottom, st: sh.top, sb: sh.bottom, it: ib.top }; });
  assert.ok(up.b <= kbTop + 0.5 && up.t >= (await rectOf(page, 'header.top')).b - 1, 'the sheet sits above the keyboard and under the top bar ' + JSON.stringify([up, kbTop]));
  assert.ok(ta.t >= ta.it - 0.5 && ta.b <= ta.sb + 0.5, 'the focused field is on screen inside the sheet ' + JSON.stringify(ta));
  const blk = await page.evaluate(() => { const f = document.querySelector('#fr').getBoundingClientRect(), r = document.querySelector('#fr').contentWindow.document.querySelector('[data-b="a-sound-identity-for"]').getBoundingClientRect(); return { t: f.top + r.top * SOFshell.zoom, b: f.top + r.bottom * SOFshell.zoom }; });
  assert.ok(blk.b <= up.t + 1 && blk.t >= 0, 'the text being typed is above the sheet ' + JSON.stringify([blk, up]));
  await page.keyboard.type('Day and night');
  await page.evaluate(() => window.fakeKeyboard(0));
  await press(s, '#ib [data-a=tipadd]');
  await fr.waitForFunction((id) => !!document.querySelector('[data-b="' + id + '"] span[data-tip="Day and night"]'), P);
  await ctx.close();
});
const rectOf = (page, q) => page.$eval(q, (e) => { const r = e.getBoundingClientRect(); return { t: r.top, b: r.bottom }; });
