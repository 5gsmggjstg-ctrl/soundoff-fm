/* Inspector, Typing mode (a block's text is being edited): Format, Link and Info label, and a Done button. It replaces the floating text bar:
   the commands live in text.js (SOFframe.textAct / textState), this file only draws them. Loads after shell.js, insp.js and block-panel.js.
   Info label: label the highlighted words (a span with data-tip), or change or remove the label the caret is in.
   Pressing a button here must not take the text's focus or selection away: buttons cancel their mousedown, and the Link field
   (which does take focus) works on the selection text.js saved. */
(function () {
'use strict';
var S = window.SOFshell, I = window.SOFinsp;
if (!S || !I || !window.SOFinfo) return;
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
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); inp.blur(); run('focus'); }
  });
}
function drawLink(el, s) {
  var inp = $$(el, 'input');
  inp.placeholder = s.words || s.link ? 'https://… or name@mail' : 'Select the words first';
  if (document.activeElement !== inp) inp.value = s.href || '';
  $$(el, '[data-r=rm]').hidden = !s.link;
}

/* ---- Info label: on the highlighted words (a new label), or on the labelled words the caret is in (change or remove it) ---- */
var addBox = null, editBox = null;
function buildInfo(el) {
  el.innerHTML = '<div data-r="none" class="empty">Highlight some words in the page to give them their own label.</div>' +
    '<div data-r="add"><div data-r="addbox"></div><p class="note" data-r="nest" hidden>These words already hold a label. Pick words without one, or remove that label first.</p><div class="btnrow"><button type="button" class="chip w pri" data-a="tipadd">Add label to words</button></div></div>' +
    '<div data-r="edit"><div data-r="editbox"></div><div class="btnrow"><button type="button" class="chip w dang" data-a="tipdel"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>Remove label</button></div></div>';
  addBox = window.SOFinfo.box($$(el, '[data-r=addbox]'), 'What should these words explain?', 'Info label for the highlighted words');
  editBox = window.SOFinfo.box($$(el, '[data-r=editbox]'), 'Label text', 'Info label of these words');
  addBox.ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $$(el, '[data-a=tipadd]').click(); } });
  editBox.ta.addEventListener('input', function () { run('tipset', editBox.ta.value); }); // live, as the words are typed
}
function drawInfo(el, s) {
  var edit = s.tip != null, add = !edit && s.words;
  $$(el, '[data-r=nest]').hidden = !s.nested; $$(el, '[data-a=tipadd]').disabled = !!s.nested;
  $$(el, '[data-r=none]').hidden = edit || add; $$(el, '[data-r=add]').hidden = !add; $$(el, '[data-r=edit]').hidden = !edit;
  if (edit) editBox.set(s.tip);
}

function sections() {
  return [
    sec('format', 'Format', '', buildFormat, drawFormat),
    sec('link', 'Link', '', buildLink, drawLink),
    sec('info', 'Info label', 'on words', buildInfo, drawInfo)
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
  else if (a === 'tipadd') { if (run('tipadd', addBox.ta.value)) addBox.clear(); }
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
