/* Inspector, Block mode (one or more blocks selected): Size, Image / Audio, Style, Arrange and, for a block with one, Entrance.
   It replaces the floating block toolbar: everything reads SOFframe.blockState() and acts through SOFframe.act(), so each change is one
   history step exactly as the toolbar's buttons were. Loads after shell.js, insp.js and page-panel.js.
   Info label (one block selected) sits between Style and Arrange. */
(function () {
'use strict';
var S = window.SOFshell, I = window.SOFinsp, M = window.SOF && window.SOF.model;
if (!S || !I || !M || !window.SOFinfo) return;
var frameApi = S.frameApi;
var ICON = {
  all: '<path d="M4 7h2M4 12h2M4 17h2M9 7h11M9 12h11M9 17h11"/>',
  l: '<path d="M4 6h16M4 12h10M4 18h13"/>', c: '<path d="M4 6h16M7 12h10M5.5 18h13"/>', r: '<path d="M4 6h16M10 12h10M7 18h13"/>',
  grp: '<rect x="3" y="3" width="18" height="18" rx="2" stroke-dasharray="3 3"/><rect x="7" y="7" width="5" height="5"/><rect x="12" y="12" width="5" height="5"/>',
  dup: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  ret: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
  img: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-9 9"/>',
  aud: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'
};
var svg = function (k) { return '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + ICON[k] + '</svg>'; };
var state = function () { var f = S.ready && frameApi(); return f ? f.blockState() : null; };
var act = function (a) { var f = frameApi(); if (f) f.act(a); };
var chip = function (a, label, cls, icon) { return '<button type="button" class="chip' + (cls ? ' ' + cls : '') + '" data-a="' + a + '">' + (icon ? svg(icon) : '') + '<span>' + label + '</span></button>'; };
var sec = function (id, title, note, build, draw) {
  return { id: id, title: title, note: note, build: build, draw: function (el) { var s = state(); if (s) draw(el, s); } };
};
var $$ = function (el, q) { return el.querySelector(q); };
var lower = function (n) { return n.toLowerCase(); };

/* Every button in the panel carries its action in data-a; one listener hands it to the frame. */
I.body.addEventListener('click', function (e) {
  var b = e.target.closest('button[data-a]');
  if (!b || b.disabled || S.mode() !== 'block') return;
  act(b.getAttribute('data-a'));
});

/* ---- Size ---- */
function buildSize(el) {
  el.innerHTML = '<div class="row"><span class="lb"><span data-r="px"></span><span class="hint" data-r="own"> · own size</span></span>' +
    '<div class="stp"><button type="button" data-a="dn" aria-label="Smaller">−</button><output></output><button type="button" data-a="up" aria-label="Bigger">+</button></div></div>' +
    '<div class="btnrow" data-r="setall"><button type="button" class="chip w ghost" data-a="setall"></button></div>' +
    '<div class="btnrow"><button type="button" class="chip w ghost" data-a="all">' + svg('all') + '<span data-r="all"></span></button></div>';
}
function drawSize(el, s) {
  var o = $$(el, 'output'); o.textContent = s.size; o.classList.toggle('ov', s.own);
  $$(el, '[data-r=px]').textContent = s.size + 'px'; $$(el, '[data-r=own]').hidden = !s.own;
  $$(el, '[data-r=setall]').hidden = !s.own;
  $$(el, '[data-a=setall]').textContent = 'Make every ' + lower(s.name) + ' ' + s.size + 'px';
  $$(el, '[data-r=all]').textContent = 'Select every ' + lower(s.name);
}

/* ---- Image / Audio ---- */
function mediaSection(kind) {
  var img = kind === 'img';
  return sec('media', img ? 'Image' : 'Audio', '', function (el) {
    el.innerHTML = '<div class="btnrow" style="margin:0">' + chip(img ? 'img' : 'aud', img ? 'Replace image' : 'Choose audio', 'w pri', img ? 'img' : 'aud') + '</div>' +
      '<p class="note">' + (img ? 'Shrunk to 1600px before it is kept. Drag the square handle to resize.' : 'The file is kept with the page when you Publish.') + '</p>';
  }, function () { /* nothing changes with the model */ });
}

/* ---- Style ---- */
function buildStyle(el) {
  el.innerHTML = '<div class="row"><div class="tg"><button type="button" class="chip" data-a="b" aria-label="Bold"><b>B</b></button><button type="button" class="chip" data-a="i" aria-label="Italic"><i style="font-family:Georgia,serif">I</i></button></div>' +
    '<span style="flex:1"></span><div class="sg" style="width:140px">' + ['left', 'center', 'right'].map(function (a) {
      return '<button type="button" data-a="al-' + a + '" aria-pressed="false" aria-label="Align ' + a + '">' + svg(a[0]) + '</button>';
    }).join('') + '</div></div>' +
    '<div class="btnrow" data-r="edit">' + chip('edit', 'Edit text', 'w', 'pen') + '</div>';
}
function drawStyle(el, s) {
  $$(el, '[data-a=b]').setAttribute('aria-pressed', String(s.b)); $$(el, '[data-a=i]').setAttribute('aria-pressed', String(s.i));
  ['left', 'center', 'right'].forEach(function (a) { $$(el, '[data-a="al-' + a + '"]').setAttribute('aria-pressed', String(s.al === a)); });
  $$(el, '[data-r=edit]').hidden = !s.editable;
}

/* ---- Info label (the text the site shows next to the pointer over this block; empty means none) ---- */
var tipBox = null;
function buildInfo(el) {
  tipBox = window.SOFinfo.box(el, 'What should this tell people?', 'Info label for this block');
  el.insertAdjacentHTML('beforeend', '<p class="note">Shows on hover, or on tap on phone. Leave empty for none. To label only some words, choose <b>Edit text</b> and highlight them.</p>');
  tipBox.ta.addEventListener('input', function () { var f = frameApi(), s = state(); if (f && s && s.tip != null) f.setTip(s.ids[0], tipBox.ta.value, true); }); // live; its release is the history step
  tipBox.ta.addEventListener('change', function () { var f = frameApi(); if (f && f.history) f.history.commit(); });
}
function drawInfo(el, s) { tipBox.set(s.tip); }

/* ---- Listen on (a setlist's links; the site turns them into the Spotify / Apple Music / TIDAL tabs) ---- */
var SERVICES = [['spotify', 'Spotify', 'https://open.spotify.com/playlist/…'], ['apple', 'Apple Music', 'https://music.apple.com/…'], ['tidal', 'TIDAL', 'https://tidal.com/playlist/…']];
/* the links the site's switcher (site.js) makes a preview tab for: its own patterns, so the editor can say when a saved link will not get one */
var TAB = { spotify: /^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(playlist|album|track)\/[A-Za-z0-9]+/, apple: /^https:\/\/music\.apple\.com\/.+$/, tidal: /^https:\/\/(?:listen\.)?tidal\.com\/(?:browse\/)?(playlist|album|track)\/[A-Za-z0-9-]+/ };
function noTab(i) { // a note under a filled field whose link is kept in the text but gets no tab
  var n = i.closest('label').nextElementSibling, v = i.value.trim(), bad = !!v && !TAB[i.getAttribute('data-ls')].test(v);
  n.hidden = !bad;
}
function buildListen(el) {
  el.innerHTML = SERVICES.map(function (v) {
    return '<label class="lsl"><span>' + v[1] + '</span><input class="fld" type="url" inputmode="url" autocomplete="off" spellcheck="false" data-ls="' + v[0] + '" placeholder="' + v[2] + '"></label>' +
      '<p class="note nt" hidden>Saved. No preview tab for this kind of link (use a playlist, album or track link).</p>';
  }).join('') + '<p class="note">Paste each service\'s link. Visitors get a tab for every link that is filled in. Empty removes it. New tabs appear after publishing.</p>';
  el.addEventListener('change', function (e) {
    var i = e.target.closest('input[data-ls]'), f = frameApi(), s = state(); if (!i || !f || !s || s.n !== 1) return;
    var ok = f.setListen(s.ids[0], i.getAttribute('data-ls'), i.value);
    i.setAttribute('aria-invalid', String(!ok));
    if (ok && f.history) f.history.commit();
    noTab(i); if (!ok) i.closest('label').nextElementSibling.hidden = true; // not saved: the red field says so, not this note
  });
}
function drawListen(el, s) {
  [].forEach.call(el.querySelectorAll('input[data-ls]'), function (i) {
    if (document.activeElement === i) return;
    i.value = s.listen[i.getAttribute('data-ls')] || ''; i.removeAttribute('aria-invalid'); noTab(i);
  });
}

/* ---- Arrange ---- */
function buildArrange(el) {
  el.innerHTML = '<div class="tg">' + chip('group', 'Group', 'w', 'grp') + chip('ungroup', 'Ungroup', 'w', 'grp') + chip('dup', 'Duplicate', 'w', 'dup') +
    chip('reset', 'Reset', 'w', 'ret') + chip('open', '', 'w', 'eye') + chip('del', 'Delete', 'w dang', 'x') + '</div>';
}
function drawArrange(el, s) {
  var q = function (a) { return $$(el, '[data-a=' + a + ']'); };
  q('group').hidden = !s.canGroup; q('ungroup').hidden = !s.grouped; q('dup').hidden = !s.canDup;
  q('reset').disabled = !s.moved; q('reset').title = 'Back to the original spot, size and format';
  q('open').hidden = !s.dropdown;
  var on = S.screen === 'phone' ? ' on phone' : ' on desktop'; // each screen has its own default
  q('open').querySelector('span').textContent = (s.open ? 'Close by default' : 'Open by default') + on;
  q('open').title = (s.open ? 'Starts open for visitors' : 'Starts closed for visitors') + on + '. The other screen keeps its own setting.';
}

/* ---- Entrance: start and length for every selected block at once, a stagger for several, and the whole timeline under them
   (Shift+click bars or names to add blocks; dragging a selected bar moves the whole selection) ---- */
function buildEntrance(el) {
  el.innerHTML = '<div class="bzn"><label>Start ms<input class="num" data-en="d" type="number" step="10" min="0"></label>' +
    '<label>Length ms<input class="num" data-en="t" type="number" step="10" min="50"></label>' +
    '<label data-r="stg">Stagger ms<input class="num" data-en="s" type="number" step="10" min="0" placeholder="100"></label></div>' +
    '<div class="btnrow"><button type="button" class="chip w" data-en="stg">' + svg('all') + '<span>Stagger in order</span></button>' +
    '<button type="button" class="chip w" data-en="play">' + svg('ret') + '<span>Play</span></button>' +
    '<button type="button" class="chip w ghost" data-en="off">' + svg('x') + '<span>Remove</span></button></div>' +
    (S.timeline ? S.timeline.html : '');
  var fade = function () { var f = frameApi(), ix = (f && f.state().site.ix) || {}; return ix.fadeMs == null ? 200 : ix.fadeMs; };
  var cur = function (f, id) { return (f.state().page.en || {})[id] || { d: 0, t: fade() }; };
  var num = function (k, min) { var raw = String($$(el, '[data-en=' + k + ']').value).trim(), n = Number(raw); return raw === '' || !isFinite(n) ? null : Math.max(min, Math.round(n)); };
  var done = function (f) { if (f.history) f.history.commit(); f.replay(); if (S.timeline) S.timeline.play(); };
  el.addEventListener('change', function (e) {
    var k = e.target.matches('input[data-en]') && e.target.getAttribute('data-en'), f = frameApi(), s = state(); if (!k || k === 's' || !f || !s) return;
    var v = num(k, k === 'd' ? 0 : 50); if (v == null) return;
    s.ids.forEach(function (id) { var c = cur(f, id), o = { d: c.d, t: c.t }; o[k] = v; f.setEn(id, o, true); });
    done(f);
  });
  el.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-en]'), f = frameApi(), s = state(); if (!b || !f || !s) return;
    var k = b.getAttribute('data-en');
    if (k === 'play') { f.replay(); if (S.timeline) S.timeline.play(); return; }
    if (k === 'off') { s.ids.forEach(function (id) { f.setEn(id, null, true); }); return done(f); }
    if (k === 'stg') { // in page order: each starts one stagger after the one before, from the first one's start
      var gap = num('s', 0); if (gap == null) gap = 100;
      var order = f.blocks().filter(function (id) { return s.ids.indexOf(id) >= 0; }), d0 = cur(f, order[0]).d;
      order.forEach(function (id, i) { f.setEn(id, { d: d0 + i * gap, t: cur(f, id).t }, true); });
      done(f);
    }
  });
  if (S.timeline) S.timeline.wire(el);
}
function drawEntrance(el, s) {
  var same = function (k) { var v = s.ens.map(function (x) { return x ? x[k] : null; }); return v.every(function (x) { return x === v[0]; }) ? v[0] : null; };
  [].forEach.call(el.querySelectorAll('input[data-en=d],input[data-en=t]'), function (n) {
    if (document.activeElement === n) return;
    var v = same(n.getAttribute('data-en')); n.value = v == null ? '' : v; n.placeholder = s.ens.some(Boolean) ? 'mixed' : 'none';
  });
  $$(el, '[data-r=stg]').hidden = s.n < 2; $$(el, '[data-en=stg]').hidden = s.n < 2;
  $$(el, '[data-en=off]').hidden = !s.ens.some(Boolean);
  if (S.timeline) S.timeline.draw();
}

function blockSections() {
  var s = state(), out = [];
  if (!s) return out;
  if (s.kind) out.push(sec('size', 'Size', '', buildSize, drawSize));
  if (s.media) out.push(mediaSection(s.media));
  else out.push(sec('style', 'Style', '', buildStyle, drawStyle));
  if (s.tip != null) out.push(sec('info', 'Info label', 'whole block', buildInfo, drawInfo));
  if (s.listen) out.push(sec('listen', 'Listen on', 'setlist', buildListen, drawListen));
  out.push(sec('arrange', 'Arrange', '', buildArrange, drawArrange));
  out.push(sec('entrance', 'Entrance', s.n > 1 ? s.n + ' blocks' : 'this block', buildEntrance, drawEntrance));
  return out;
}

S.panels.block = {
  head: function () { var s = state(); return s ? [s.n > 1 ? 'Selection' : 'Block', s.name, s.n > 1 ? '× ' + s.n : ''] : ['Block', '']; },
  key: function () { // what makes the set of sections differ: a different kind of block, or one that has or lacks an entrance
    var s = state(); return s ? [s.kind, s.media, s.editable, s.n > 1 ? 'm' : '1', s.tip != null ? 'tip' : '', s.listen ? 'ls' : ''].join(',') : '';
  },
  show: function () { I.render('block', blockSections()); }
};
S.drawPage();
})();
