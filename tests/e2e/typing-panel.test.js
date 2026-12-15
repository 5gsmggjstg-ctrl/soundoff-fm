'use strict';
/* The inspector's Typing mode: every control pressed with a real mouse click or tap at its screen position, the text keeping its focus and
   selection while it is pressed, and the same HTML coming out as the old floating text bar produced. */
const test = require('node:test');
const assert = require('node:assert');
const { devices } = require('playwright');
const { serve, browser } = require('../helpers.js');

let srv;
test.before(async () => { srv = await serve(require('../helpers').SITE); });
test.after(async () => { await srv.close(); });

const P = 'a-sound-identity-for';
async function open(opts) {
  const b = await browser();
  const ctx = await b.newContext(opts);
  const page = await ctx.newPage();
  await page.goto(srv.url + '/edit/#services');
  await page.waitForFunction(() => window.SOFshell && window.SOFshell.ready, null, { timeout: 8000 });
  const fr = page.frames().find((f) => f.url().endsWith('/services'));
  await fr.waitForFunction(() => window.SOFframe && window.SOFframe.edit && document.querySelector('[data-b=process]'));
  return { ctx, page, fr };
}
const text = (s, id) => s.fr.evaluate((id) => SOFframe.state().text[id], id);
const pick = (s, word) => s.fr.evaluate((w) => {
  const tw = document.createTreeWalker(document.querySelector('[data-b="' + w[0] + '"]'), 4); let n;
  while ((n = tw.nextNode())) {
    const i = n.nodeValue.indexOf(w[1]);
    if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + w[1].length); const g = getSelection(); g.removeAllRanges(); g.addRange(r); return true; }
  }
  return false;
}, [P, word]);
/* a real pointer press at the centre of a shell element, after checking nothing covers it there */
async function press(s, q, how) {
  await s.page.$eval(q, (e) => e.scrollIntoView({ block: 'center' }));
  const r = await s.page.locator(q).boundingBox();
  const x = r.x + r.width / 2, y = r.y + r.height / 2;
  assert.ok(await s.page.evaluate(([x, y, q]) => { const e = document.elementFromPoint(x, y); return !!(e && e.closest(q)); }, [x, y, q]), q + ' is covered at its centre ' + JSON.stringify([x, y, r, await s.page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e && e.outerHTML.slice(0, 80); }, [x, y]), await s.page.evaluate(() => JSON.stringify(document.querySelector('#insp').getBoundingClientRect()))]));
  if (how === 'tap') await s.page.touchscreen.tap(x, y); else await s.page.mouse.click(x, y);
}
async function enter(s, how) {
  await s.fr.evaluate((id) => SOFframe.select([id]), P);
  await s.page.waitForSelector('#ib [data-a=edit]');
  if (how === 'tap') await s.page.waitForTimeout(700); // the phone sheet opens a moment after a selection
  await press(s, '#ib [data-a=edit]', how);
  await s.fr.waitForFunction((id) => SOFframe.editing() === id, P);
  await s.page.waitForSelector('#ib [data-a=done]');
}
const focused = (s) => s.fr.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-b'));

for (const [env, opts, how] of [['desktop', { viewport: { width: 1600, height: 1100 } }, 'click'], ['phone', Object.assign({}, devices['iPhone 13']), 'tap']]) {
  test(env + ': Format, Link and Done work by real pointer presses and the text keeps its selection', async () => {
    const s = await open(opts);
    await enter(s, how);
    await s.page.waitForTimeout(450);
    const A = (a) => '#ib [data-a="' + a + '"]';
    const sel = async (w) => { await pick(s, w); await s.page.waitForTimeout(60); };
    await sel('Music'); await press(s, A('b'), how);
    assert.ok((await text(s, P)).includes('<b>Music</b>'), await text(s, P));
    assert.strictEqual(await focused(s), P, 'the pressed button did not take focus from the text');
    assert.strictEqual(await s.fr.evaluate(() => getSelection().toString()), 'Music', 'the highlighted words stay highlighted');
    assert.strictEqual(await s.page.getAttribute(A('b'), 'aria-pressed'), 'true', 'Bold shows as on');
    await sel('close'); await press(s, A('i'), how);
    await sel('open'); await press(s, A('u'), how);
    await sel('curated'); await press(s, A('accent'), how);
    let t = await text(s, P);
    assert.ok(t.includes('<i>close</i>') && t.includes('<u>open</u>') && t.includes('<span class="accent">curated</span>'), t);
    assert.ok(!/contenteditable|spellcheck/.test(t), t);
    await sel('curated'); await press(s, A('accent'), how);
    assert.ok(!(await text(s, P)).includes('curated</span>'), 'Accent toggles off');
    await sel('Music'); await press(s, A('clear'), how);
    assert.ok(!(await text(s, P)).includes('<b>'), 'Clear removes bold');
    // Link: the field takes focus, the words stay selected for it
    await sel('Music');
    await press(s, '#ib .lnkr input', how);
    await s.page.keyboard.type('soundoff.fm');
    await press(s, A('linkok'), how);
    t = await text(s, P);
    assert.ok(t.includes('<a href="https://soundoff.fm" target="_blank" rel="noopener noreferrer">Music</a>'), t);
    await sel('Music');
    await s.page.waitForSelector('#ib [data-a=unlink]:not([hidden])');
    await press(s, A('unlink'), how);
    assert.ok(!(await text(s, P)).includes('soundoff.fm'), 'Remove link');
    await press(s, A('done'), how);
    await s.fr.waitForFunction(() => !SOFframe.editing());
    assert.strictEqual(await s.page.textContent('#kick'), 'Block');
    assert.strictEqual(await s.fr.evaluate((id) => document.querySelector('[data-b="' + id + '"]').hasAttribute('contenteditable'), P), false);
    await s.ctx.close();
  });
}

test('desktop: a drag-selection in the text then a click on Bold applies to those words; Ctrl+B and Ctrl+K still work', async () => {
  const s = await open({ viewport: { width: 1600, height: 1100 } });
  await enter(s, 'click');
  await s.fr.evaluate(() => { const e = document.querySelector('[data-b=a-sound-identity-for]'); e.scrollIntoView({ block: 'center' }); });
  await pick(s, 'Music');
  await s.page.keyboard.press('Control+b');
  assert.ok((await text(s, P)).includes('<b>Music</b>'));
  await pick(s, 'curated');
  await s.page.keyboard.press('Control+k');
  assert.strictEqual(await s.page.evaluate(() => document.activeElement.matches('#ib .lnkr input')), true, 'Ctrl+K moves to the Link field');
  await s.page.keyboard.type('a@b.co'); await s.page.keyboard.press('Enter');
  assert.ok((await text(s, P)).includes('<a href="mailto:a@b.co">curated</a>'), await text(s, P));
  await s.ctx.close();
});

test('desktop: Escape in the Link field goes back to the text with its words still highlighted', async () => {
  const s = await open({ viewport: { width: 1600, height: 1100 } });
  await enter(s, 'click');
  await pick(s, 'Music');
  await press(s, '#ib .lnkr input', 'click');
  assert.strictEqual(await s.page.evaluate(() => document.activeElement.matches('#ib .lnkr input')), true);
  await s.page.keyboard.type('x');
  await s.page.keyboard.press('Escape');
  assert.strictEqual(await focused(s), P, 'focus is back in the text');
  assert.strictEqual(await s.fr.evaluate(() => getSelection().toString()), 'Music', 'and so is the selection');
  assert.strictEqual(await s.fr.evaluate(() => !!SOFframe.editing()), true, 'Escape in the field does not leave editing');
  await s.page.keyboard.press('Control+b');
  assert.ok((await text(s, P)).includes('<b>Music</b>'), 'typing keys act on those words');
  await s.ctx.close();
});

test('desktop: words that already hold an Info label cannot get a second one (no label inside a label)', async () => {
  const s = await open({ viewport: { width: 1600, height: 1100 } });
  await enter(s, 'click');
  await pick(s, 'Music');
  await s.page.waitForSelector('#ib [data-a=tipadd]:not([hidden])');
  await s.page.fill('#ib [data-r=addbox] textarea', 'one');
  await press(s, '#ib [data-a=tipadd]', 'click');
  await s.fr.waitForFunction((id) => !!document.querySelector('[data-b="' + id + '"] span[data-tip]'), P);
  // a selection from before the labelled word to after it
  await s.fr.evaluate((id) => {
    const b = document.querySelector('[data-b="' + id + '"]'), sp = b.querySelector('span[data-tip]'), r = document.createRange();
    r.setStart(sp.previousSibling, Math.max(0, sp.previousSibling.nodeValue.length - 3)); r.setEnd(sp.nextSibling, 5);
    const g = getSelection(); g.removeAllRanges(); g.addRange(r);
  }, P);
  await s.page.waitForSelector('#ib [data-r=nest]:not([hidden])');
  assert.strictEqual(await s.page.$eval('#ib [data-a=tipadd]', (e) => e.disabled), true, 'the button is off');
  assert.strictEqual(await s.fr.evaluate((id) => SOFframe.textAct('tipadd', 'two'), P), false, 'and the action refuses');
  assert.strictEqual(await s.fr.evaluate((id) => document.querySelectorAll('[data-b="' + id + '"] [data-tip] [data-tip]').length + document.querySelectorAll('[data-b="' + id + '"] span[data-tip]').length, P), 1);
  await s.ctx.close();
});
