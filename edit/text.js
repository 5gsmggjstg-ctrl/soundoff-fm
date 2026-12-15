/* In-frame text editing (injected after frame.js): double-tap/click or the Edit button turns a text block
   contenteditable and swaps the block toolbar for a text toolbar. Result lands in SOFframe.state().text[id]
   (innerHTML of the data-b element, editing attributes removed) for serialize.applyTextEdits.
   Output uses <b> <i> <u> <a> and span.accent only. */
(function () {
'use strict';
var F = window.SOFframe, U = F.ui, d = document, W = window;
var editId = null, el = null, tgt = null, bar = null, linking = null, range = null, last = null, down = null, rt = 0;
var ORANGE = 'orangered';

var css = d.createElement('style'); css.id = 'sof-text-css';
css.textContent =
  '[contenteditable=true]{-webkit-user-select:text!important;user-select:text!important;cursor:text!important;outline:none}' +
  '[data-b]:is([contenteditable=true],:has([contenteditable=true])){touch-action:auto!important;cursor:text!important;outline:1px solid rgba(61,139,255,.6)!important}' +
  '#sof-tb input{width:200px;min-height:40px;box-sizing:border-box;padding:0 8px;font:inherit;color:#000;background:#fff;border:1px solid #bbb;border-radius:8px;-webkit-user-select:text;user-select:text}' +
  '#sof-tb .ac{color:' + ORANGE + ';font-weight:700}';
d.head.appendChild(css);

function sel() { return W.getSelection(); }
function inside(n) { return !!(n && tgt && tgt.contains(n.nodeType === 1 ? n : n.parentNode)); }
function curRange() { var s = sel(); return s && s.rangeCount && inside(s.anchorNode) ? s.getRangeAt(0) : null; }
function selEl() { var s = sel(), n = s && s.rangeCount ? s.anchorNode : null; return n && (n.nodeType === 1 ? n : n.parentElement); }
function plain() { return !!(tgt && tgt.matches('h1,summary .lb>span')); } // Enter and line breaks not allowed

function editable(id) {
  var e = U.byId(id);
  return e && e.tagName !== 'FORM' && e.tagName !== 'FIGURE' && !e.classList.contains('mp') ? e : null; // images and players are not typed in
}
function unwrap(n) { while (n.firstChild) n.parentNode.insertBefore(n.firstChild, n); n.remove(); }

/* the block's innerHTML without editing attributes */
function cleaned() {
  var c = el.cloneNode(true);
  [].forEach.call(c.querySelectorAll('[contenteditable],[spellcheck]'), function (x) { x.removeAttribute('contenteditable'); x.removeAttribute('spellcheck'); });
  [].forEach.call(c.querySelectorAll('.ph,[data-gen]'), function (x) { x.remove(); }); // site.js helpers (dropdown animation, listen switcher)
  return c.innerHTML;
}
function commit() {
  if (!editId) return;
  [].forEach.call(el.querySelectorAll('.lb[data-t]'), function (x) { var f = x.firstElementChild; if (f) x.setAttribute('data-t', f.textContent); });
  U.setText(editId, cleaned());
  clearTimeout(rt);
  rt = setTimeout(function () { dispatchEvent(new Event('resize')); }, 150); // site.js rebuilds the knockout clone on resize
}

function edit(id, body) {
  var e = editable(id);
  if (!e || editId === id) return;
  if (editId) end();
  if (F.selected().indexOf(id) < 0) F.select([id]);
  el = e;
  tgt = e.tagName === 'DETAILS' ? ((body && e.querySelector(':scope>p')) || e.querySelector('summary .lb>span') || e.querySelector('summary')) : e;
  if (!tgt) { el = null; return; }
  [].forEach.call(tgt.querySelectorAll('button,svg,.n'), function (b) { b.setAttribute('contenteditable', 'false'); });
  tgt.setAttribute('contenteditable', 'true'); tgt.setAttribute('spellcheck', 'false');
  editId = id;
  if (U.host && U.host.typing) U.host.typing(true); // phone: the sheet gets out of the way of the text bar and the keyboard
  tgt.focus({ preventScroll: true });
  var r = d.createRange(); r.selectNodeContents(tgt); r.collapse(false);
  sel().removeAllRanges(); sel().addRange(r);
  F.redraw();
}
function end() {
  if (!editId) return;
  commit();
  [].forEach.call(el.querySelectorAll('[contenteditable],[spellcheck]'), function (x) { x.removeAttribute('contenteditable'); x.removeAttribute('spellcheck'); });
  tgt.removeAttribute('contenteditable'); tgt.removeAttribute('spellcheck');
  editId = el = tgt = bar = linking = range = null;
  if (d.activeElement && d.activeElement.blur) d.activeElement.blur();
  sel().removeAllRanges();
  F.redraw();
}

/* ---- toolbar ---- */
function state(a) {
  if (a === 'accent') { var n = selEl(); return !!(n && inside(n) && n.closest('.accent')); }
  if (a === 'link') { var m = selEl(); return !!(m && inside(m) && m.closest('a')); }
  try { return d.queryCommandState({ b: 'bold', i: 'italic', u: 'underline' }[a]); } catch (e) { return false; }
}
function textBar() {
  var al = U.fmtOf(editId).al, h;
  if (linking) {
    h = '<input type="text" inputmode="url" placeholder="' + (range ? 'https://… or name@mail' : 'Select the words first') + '" aria-label="Link address" value="' + linking.value.replace(/"/g, '&quot;') + '">' +
      U.btn('linkok', 'Apply') + U.btn('unlink', 'Remove') + U.btn('linkx', '✕', 'Cancel');
  } else {
    h = U.btn('b', '<b>B</b>', 'Bold', state('b')) + U.btn('i', '<i>I</i>', 'Italic', state('i')) + U.btn('u', '<u>U</u>', 'Underline', state('u')) +
      U.btn('accent', '<span class="ac">A</span>', 'Orange accent', state('accent')) + U.btn('link', 'Link', 'Link', state('link')) + U.btn('clear', 'Clear', 'Clear formatting') +
      '<span class="sp"></span>' + U.btn('al-left', '⇤', 'Align left', al === 'left') + U.btn('al-center', '↔', 'Centre', al === 'center') + U.btn('al-right', '⇥', 'Align right', al === 'right') +
      '<span class="sp"></span>' + U.btn('done', 'Done');
  }
  bar = d.createElement('div'); bar.id = 'sof-tb'; bar.innerHTML = h; U.ov.appendChild(bar);
  U.place(bar, U.docRect(el));
  if (linking) { var inp = bar.querySelector('input'); inp.addEventListener('input', function () { linking.value = inp.value; }); if (linking.focus) inp.focus(); }
}
function pressed() {
  if (!bar || linking) return;
  ['b', 'i', 'u', 'accent', 'link'].forEach(function (a) {
    var b = bar.querySelector('[data-a="' + a + '"]'); if (b) b.setAttribute('aria-pressed', state(a));
  });
}

/* ---- actions ---- */
function accent() {
  var r = curRange(); if (!r) return;
  var n = selEl(), a = n && n.closest('.accent');
  if (a && tgt.contains(a)) { unwrap(a); return; }
  if (r.collapsed) return;
  var sp = d.createElement('span'); sp.className = 'accent';
  try {
    try { r.surroundContents(sp); } catch (x) { sp.appendChild(r.extractContents()); r.insertNode(sp); }
    prune();
    var nr = d.createRange(); nr.selectNodeContents(sp); sel().removeAllRanges(); sel().addRange(nr);
  } catch (e) { /* keep text as it was */ }
}
function prune() { [].slice.call(tgt.querySelectorAll('b,i,u,span:not([class])')).forEach(function (x) { if (!x.textContent && !x.querySelector('br,img')) x.remove(); }); }
function clear() {
  var r = curRange(), hit = [].slice.call(tgt.querySelectorAll('.accent')).filter(function (a) { return !r || r.intersectsNode(a); });
  d.execCommand('removeFormat');
  hit.forEach(unwrap);
  prune();
}
function openLink() {
  var r = curRange(), n = selEl(), a = n && inside(n) && n.closest('a');
  range = r && (!r.collapsed || a) ? r.cloneRange() : null;
  linking = { value: a ? a.getAttribute('href') : '', focus: true };
  F.redraw();
}
function applyLink() {
  var u = (linking && linking.value || '').trim();
  if (!u || !range) { linking = null; F.redraw(); return; }
  if (!/^(https?:|mailto:|tel:|\/|#)/i.test(u)) u = (/@/.test(u) && !/\//.test(u) ? 'mailto:' : 'https://') + u;
  tgt.focus({ preventScroll: true });
  sel().removeAllRanges(); sel().addRange(range);
  var n = selEl(), a = n && n.closest('a');
  if (a && tgt.contains(a)) a.setAttribute('href', u); else d.execCommand('createLink', false, u);
  [].forEach.call(tgt.querySelectorAll('a'), function (x) {
    if (x.getAttribute('href') !== u) return;
    if (/^https?:/i.test(u)) { x.setAttribute('target', '_blank'); x.setAttribute('rel', 'noopener noreferrer'); } else { x.removeAttribute('target'); x.removeAttribute('rel'); }
  });
  linking = null; range = null; commit(); F.redraw();
}
function unlink() {
  var wasR = range; linking = null; range = null;
  tgt.focus({ preventScroll: true });
  if (wasR) { sel().removeAllRanges(); sel().addRange(wasR); }
  var r = curRange();
  [].slice.call(tgt.querySelectorAll('a')).forEach(function (a) { if (!r || r.intersectsNode(a)) unwrap(a); });
  commit(); F.redraw();
}
function act(a) {
  if (a === 'done') return end();
  if (a === 'linkx') { linking = null; range = null; tgt.focus({ preventScroll: true }); return F.redraw(); }
  if (a === 'linkok') return applyLink();
  if (a === 'unlink') return unlink();
  if (a === 'link') return openLink();
  if (a.indexOf('al-') === 0) {
    var al = a.slice(3);
    return U.setFmt([editId], { al: U.fmtOf(editId).al === al ? null : al });
  }
  tgt.focus({ preventScroll: true });
  d.execCommand('styleWithCSS', false, false);
  if (a === 'b') d.execCommand('bold'); else if (a === 'i') d.execCommand('italic'); else if (a === 'u') d.execCommand('underline');
  else if (a === 'accent') accent(); else if (a === 'clear') clear(); else return;
  commit(); F.redraw();
}

/* ---- events ---- */
U.ov.addEventListener('mousedown', function (e) { // keep the editor's selection when pressing toolbar buttons
  if (editId && e.target.closest && e.target.closest('#sof-tb') && e.target.tagName !== 'INPUT') e.preventDefault();
});
U.ov.addEventListener('click', function (e) {
  var b = editId && e.target.closest && e.target.closest('#sof-tb [data-a]');
  if (b && !b.disabled) { e.stopPropagation(); act(b.getAttribute('data-a')); }
}, true);
d.addEventListener('input', function (e) { if (editId && tgt.contains(e.target)) commit(); }, true);
d.addEventListener('selectionchange', pressed);
d.addEventListener('keydown', function (e) {
  if (!editId) return;
  if (e.target && e.target.tagName === 'INPUT') {
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); applyLink(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); act('linkx'); }
    return;
  }
  var m = e.metaKey || e.ctrlKey, k = (e.key || '').toLowerCase();
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(); return; }
  if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (!plain()) d.execCommand('insertLineBreak'); return; }
  if (e.key === ' ' && tgt.closest('summary')) { e.preventDefault(); d.execCommand('insertText', false, ' '); return; }
  if (m && !e.altKey && k === 'k') { e.preventDefault(); openLink(); return; }
  if (m && !e.altKey && (k === 'b' || k === 'i' || k === 'u')) { e.preventDefault(); act(k); }
}, true);
d.addEventListener('keyup', function (e) { if (editId && e.key === ' ' && tgt.closest('summary')) e.preventDefault(); }, true);
d.addEventListener('paste', function (e) {
  if (!editId || !tgt.contains(e.target)) return;
  e.preventDefault();
  var t = (e.clipboardData || W.clipboardData).getData('text/plain');
  if (plain()) { d.execCommand('insertText', false, t.replace(/\s*[\r\n]+\s*/g, ' ')); return; }
  t.split(/\r?\n/).forEach(function (line, i) { if (i) d.execCommand('insertLineBreak'); if (line) d.execCommand('insertText', false, line); });
}, true);
d.addEventListener('click', function (e) { // site.js closes an open dropdown on a body tap; in the editor a body tap is for editing
  if (e.target.closest && !e.target.closest('a') && e.target.closest('details[open]>p')) e.stopPropagation();
}, true);
d.addEventListener('click', function (e) { // a tap in an editing dropdown title must not toggle it
  if (editId && e.target.closest && e.target.closest('summary') && el.contains(e.target)) e.preventDefault();
}, true);
d.addEventListener('pointerdown', function (e) {
  down = null;
  if (e.target.closest && e.target.closest('#sof-ov')) return;
  if (editId) { if (!el.contains(e.target)) end(); return; }
  if (e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) { last = null; return; } // modifier taps are selection gestures
  var b = U.blockOf(e.target);
  if (b && editable(b.getAttribute('data-b')) && (e.pointerType !== 'mouse' || e.button === 0)) down = { id: b.getAttribute('data-b'), x: e.clientX, y: e.clientY, sum: !!e.target.closest('summary'), body: !!(e.target.closest && e.target.closest('details>p') && b.tagName === 'DETAILS' && b.open), el: b };
}, true);
d.addEventListener('pointerup', function (e) {
  var dn = down; down = null;
  if (!dn || editId || Math.hypot(e.clientX - dn.x, e.clientY - dn.y) > 10) { last = null; return; }
  var now = Date.now();
  if (last && last.id === dn.id && now - last.t < 500) {
    last = null;
    if (dn.sum && dn.el.tagName === 'DETAILS') dn.el.open = !dn.el.open; // the first tap already toggled it; the second is swallowed
    edit(dn.id, dn.body);
  } else last = { id: dn.id, t: now };
}, true);
F.onChange(function (k) { if (k === 'select' && editId && F.selected().indexOf(editId) < 0) end(); });

F.edit = edit;
F.endEdit = end;
F.flushEdit = function () { if (editId) commit(); }; // push the in-progress edit into the model without ending it
F.editing = function () { return editId; };
F.textBar = textBar;
})();
