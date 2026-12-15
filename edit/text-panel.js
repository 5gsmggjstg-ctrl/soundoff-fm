/* Inspector, Typing mode (a block's text is being edited): Format, Link and Info label, and a Done button. It replaces the floating text bar:
   the commands live in text.js (SOFframe.textAct / textState), this file only draws them. Loads after shell.js, insp.js and block-panel.js.
   The Info label section is a placeholder until a later task fills it.
   Pressing a button here must not take the text's focus or selection away: buttons cancel their mousedown, and the Link field
   (which does take focus) works on the selection text.js saved. */
(function () {
'use strict';
var S = window.SOFshell, I = window.SOFinsp;
if (!S || !I) return;
var frameApi = S.frameApi;
var state = function () { var f = S.ready && frameApi(); return f && f.textState ? f.textState() : null; };
var run = function (a, v) { var f = frameApi(); return f && f.textAct ? f.textAct(a, v) : false; };
var $$ = function (el, q) { return el.querySelector(q); };
var ICON = {
  l: '<path d="M4 6h16M4 12h10M4 18h13"/>', c: '<path d="M4 6h16M7 12h10M5.5 18h13"/>', r: '<path d="M4 6h16M10 12h10M7 18h13"/>'
};
var svg = function (k) { return '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + ICON[k] + '</svg>'; };
var sec = function (id, title, note, build, draw) {
  return { id: id, title: title, note: note, build: build, draw: function (el) { var s = state(); if (s && draw) draw(el, s); } };
};

/* ---- Format ---- */
function buildFormat(el) {
  el.innerHTML = '<div class="tg"><button type="button" class="chip" data-a="b" aria-label="Bold"><b>B</b></button>' +
    '<button type="button" class="chip" data-a="i" aria-label="Italic"><i style="font-family:Georgia,serif">I</i></button>' +
    '<button type="button" class="chip" data-a="u" aria-label="Underline"><u>U</u></button>' +
    '<button type="button" class="chip acc" data-a="accent" aria-label="Orange accent">Accent</button>' +
    '<button type="button" class="chip ghost" data-a="clear" aria-label="Clear formatting">Clear</button></div>' +
    '<div class="sg" style="margin-top:10px">' + ['left', 'center', 'right'].map(function (a) {
      return '<button type="button" data-a="al-' + a + '" aria-pressed="false" aria-label="Align ' + a + '">' + svg(a[0]) + '</button>';
    }).join('') + '</div>';
}
function drawFormat(el, s) {
  ['b', 'i', 'u', 'accent'].forEach(function (a) { $$(el, '[data-a=' + a + ']').setAttribute('aria-pressed', String(!!s[a])); });
  ['left', 'center', 'right'].forEach(function (a) { $$(el, '[data-a="al-' + a + '"]').setAttribute('aria-pressed', String(s.al === a)); });
}

/* ---- Link ---- */
function buildLink(el) {
  el.innerHTML = '<div class="lnkr"><input class="fld" type="text" inputmode="url" autocomplete="off" aria-label="Link address">' +
    '<button type="button" class="chip" data-a="linkok">Add</button></div>' +
    '<div class="btnrow" data-r="rm"><button type="button" class="chip w dang" data-a="unlink">Remove link</button></div>';
  var inp = $$(el, 'input');
  S.focusLinkField = function () { if (S.mode() === 'typing' && document.body.contains(inp)) { inp.focus(); inp.select(); } };
  inp.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); $$(el, '[data-a=linkok]').click(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); inp.blur(); }
  });
}
function drawLink(el, s) {
  var inp = $$(el, 'input');
  inp.placeholder = s.words || s.link ? 'https://… or name@mail' : 'Select the words first';
  if (document.activeElement !== inp) inp.value = s.href || '';
  $$(el, '[data-r=rm]').hidden = !s.link;
}

/* ---- Info label (placeholder) ---- */
function buildInfo(el) { el.innerHTML = '<div class="empty">Highlight some words in the page to give them their own label.</div>'; }

function sections() {
  return [
    sec('format', 'Format', '', buildFormat, drawFormat),
    sec('link', 'Link', '', buildLink, drawLink),
    sec('info', 'Info label', '', buildInfo)
  ];
}

/* Buttons keep the text's focus and selection: a pressed button would otherwise blur the editable (the field is the one control that takes focus). */
I.body.addEventListener('mousedown', function (e) {
  if (S.mode() === 'typing' && e.target.closest('button')) e.preventDefault();
});
I.body.addEventListener('click', function (e) {
  var b = e.target.closest('button[data-a]');
  if (!b || b.disabled || S.mode() !== 'typing') return;
  var a = b.getAttribute('data-a');
  if (a === 'linkok') { var inp = $$(I.body, '.lnkr input'); if (run('link', inp.value)) inp.blur(); }
  else run(a);
});

S.panels.typing = {
  head: function () { var s = state(); return ['Typing', s ? s.name : 'Block', 'text']; },
  key: function () { var s = state(); return s ? s.id : ''; },
  show: function () {
    I.render('typing', sections());
    var d = document.createElement('div'); d.className = 'done';
    d.innerHTML = '<button type="button" class="chip pri" data-a="done">Done</button>';
    I.body.appendChild(d);
  }
};
S.drawPage();
})();
