/* In-frame text editing (injected after frame.js): double-tap/click or the Edit button turns a text block
   contenteditable and the inspector switches to Typing mode (edit/text-panel.js; this file has the commands, the panel only draws them
   and calls F.textAct / F.textState). Result lands in SOFframe.state().text[id]
   (innerHTML of the data-b element, editing attributes removed) for serialize.applyTextEdits.
   Output uses <b> <i> <u> <a> and span.accent only. */
(function () {
'use strict';
var F = window.SOFframe, U = F.ui, d = document, W = window;
var editId = null, el = null, tgt = null, saved = null, last = null, down = null, rt = 0;

var css = d.createElement('style'); css.id = 'sof-text-css';
css.textContent =
  '[contenteditable=true]{-webkit-user-select:text!important;user-select:text!important;cursor:text!important;outline:none}' +
  '[data-b]:is([contenteditable=true],:has([contenteditable=true])){touch-action:auto!important;cursor:text!important;outline:1px solid rgba(61,139,255,.6)!important}';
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
  saved = null;
  if (U.host && U.host.typing) U.host.typing(true); // the shell's inspector switches to Typing mode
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
  editId = el = tgt = saved = null;
  if (d.activeElement && d.activeElement.blur) d.activeElement.blur();
  sel().removeAllRanges();
  if (U.host && U.host.typing) U.host.typing(false);
  F.redraw();
}

/* ---- state for the inspector ---- */
function state(a) {
  if (a === 'accent') { var n = selEl(); return !!(n && inside(n) && n.closest('.accent')); }
  if (a === 'link') { var m = selEl(); return !!(m && inside(m) && m.closest('a')); }
  try { return d.queryCommandState({ b: 'bold', i: 'italic', u: 'underline' }[a]); } catch (e) { return false; }
}
/* A plain snapshot for the Typing panel (null when not typing). The panel's own field takes focus while a link is typed, so the last
   selection made in the text is kept (saved) and the commands that need it use that. */
function textState() {
  if (!editId) return null;
  var r = curRange() || saved, n = selEl(), a = n && inside(n) && n.closest('a'), bs = F.blockState && F.blockState(), tp = tipAtSel();
  return {
    id: editId, name: bs ? bs.name : 'Block', al: U.fmtOf(editId).al || null,
    b: state('b'), i: state('i'), u: state('u'), accent: state('accent'), link: !!a, href: a ? a.getAttribute('href') : '',
    words: !!(r && !r.collapsed), nested: nestsTip(r), tip: tp ? tp.getAttribute('data-tip') : null // tip: the Info label of the words the caret or selection is in
  };
}
/* the highlighted words already hold (all or part of) a label: a second label there would nest one in the other */
function nestsTip(r) { return !!(r && !r.collapsed && r.cloneContents().querySelector('[data-tip]')); }
/* the labelled words (a span with data-tip inside the text) that hold the selection, or null */
function tipAtSel() {
  var r = curRange() || saved; if (!r || !tgt) return null;
  var n = r.commonAncestorContainer, e = n.nodeType === 1 ? n : n.parentElement, t = e && e.closest('[data-tip]');
  return t && t !== tgt && tgt.contains(t) ? t : null;
}
function pressed() {
  if (!editId) return;
  var r = curRange(); if (r) saved = r.cloneRange();
  if (U.host && U.host.textChanged) U.host.textChanged();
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
/* Info label on the selected words: they are wrapped in <span data-tip="...">; a label on words that already have one is changed or removed */
function tipAdd(v) {
  v = String(v || '').trim();
  var r = curRange() || saved;
  if (!v || !r || r.collapsed || tipAtSel() || nestsTip(r)) return false;
  tgt.focus({ preventScroll: true }); sel().removeAllRanges(); sel().addRange(r);
  var sp = d.createElement('span'); sp.setAttribute('data-tip', v);
  try { try { r.surroundContents(sp); } catch (x) { sp.appendChild(r.extractContents()); r.insertNode(sp); } } catch (e) { return false; }
  prune();
  var nr = d.createRange(); nr.selectNodeContents(sp); sel().removeAllRanges(); sel().addRange(nr); saved = nr.cloneRange();
  commit(); F.redraw();
  return true;
}
function tipSet(v) { // v: the new text; empty changes nothing (Remove label is its own button)
  var t = tipAtSel(); v = String(v || '').trim();
  if (!t || !v) return false;
  t.setAttribute('data-tip', v); commit(); F.redraw();
  return true;
}
function tipDel() {
  var t = tipAtSel(); if (!t) return false;
  var r = d.createRange(), a = t.firstChild, z = t.lastChild;
  unwrap(t); tgt.normalize();
  if (a && z && a.isConnected && z.isConnected) { try { r.setStartBefore(a); r.setEndAfter(z); saved = r; tgt.focus({ preventScroll: true }); sel().removeAllRanges(); sel().addRange(r); } catch (e) { /* keep the caret where it is */ } }
  commit(); F.redraw();
  return true;
}
function restore() { // back in the text with the selection the writer had made there
  tgt.focus({ preventScroll: true });
  if (!curRange() && saved) { sel().removeAllRanges(); sel().addRange(saved); }
}
function openLink() { var r = curRange(); if (r) saved = r.cloneRange(); if (U.host && U.host.focusLink) U.host.focusLink(); } // Ctrl/Cmd+K: the panel's address field takes over
function applyLink(u) {
  u = (u || '').trim();
  var r = curRange() || saved;
  if (!u || !r || (r.collapsed && !(selEl() && selEl().closest('a')))) return false;
  if (!/^(https?:|mailto:|tel:|\/|#)/i.test(u)) u = (/@/.test(u) && !/\//.test(u) ? 'mailto:' : 'https://') + u;
  tgt.focus({ preventScroll: true });
  sel().removeAllRanges(); sel().addRange(r);
  var n = selEl(), a = n && n.closest('a');
  if (a && tgt.contains(a)) a.setAttribute('href', u); else d.execCommand('createLink', false, u);
  [].forEach.call(tgt.querySelectorAll('a'), function (x) {
    if (x.getAttribute('href') !== u) return;
    if (/^https?:/i.test(u)) { x.setAttribute('target', '_blank'); x.setAttribute('rel', 'noopener noreferrer'); } else { x.removeAttribute('target'); x.removeAttribute('rel'); }
  });
  commit(); F.redraw();
  return true;
}
function unlink() {
  restore();
  var r = curRange();
  [].slice.call(tgt.querySelectorAll('a')).forEach(function (a) { if (!r || r.intersectsNode(a)) unwrap(a); });
  commit(); F.redraw();
}
/* The commands the Typing panel (and the keyboard shortcuts) run. 'link' takes the address in v. */
function act(a, v) {
  if (!editId) return false;
  if (a === 'done') { end(); return true; }
  if (a === 'link') return applyLink(v);
  if (a === 'unlink') { unlink(); return true; }
  if (a === 'tipadd') return tipAdd(v);
  if (a === 'tipset') return tipSet(v);
  if (a === 'tipdel') return tipDel();
  if (a.indexOf('al-') === 0) {
    var al = a.slice(3);
    U.setFmt([editId], { al: U.fmtOf(editId).al === al ? null : al });
    return true;
  }
  if (a === 'focus') { restore(); return true; } // Escape in the panel's Link field: back to the text with its selection
  restore();
  d.execCommand('styleWithCSS', false, false);
  if (a === 'b') d.execCommand('bold'); else if (a === 'i') d.execCommand('italic'); else if (a === 'u') d.execCommand('underline');
  else if (a === 'accent') accent(); else if (a === 'clear') clear(); else return false;
  commit(); F.redraw();
  return true;
}

/* ---- events ---- */
d.addEventListener('input', function (e) { if (editId && tgt.contains(e.target)) commit(); }, true);
d.addEventListener('selectionchange', pressed);
d.addEventListener('keydown', function (e) {
  if (!editId) return;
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
d.addEventListener('click', function (e) { // site.js closes an open dropdown on a body tap; in the editor a body tap is for editing (not in Preview: that is the site's own)
  if (F.previewing && F.previewing()) return;
  if (e.target.closest && !e.target.closest('a') && e.target.closest('details[open]>p')) e.stopPropagation();
}, true);
d.addEventListener('click', function (e) { // a tap in an editing dropdown title must not toggle it
  if (editId && e.target.closest && e.target.closest('summary') && el.contains(e.target)) e.preventDefault();
}, true);
d.addEventListener('pointerdown', function (e) {
  down = null;
  if (F.previewing && F.previewing()) { last = null; return; }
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
F.textState = textState;
F.textAct = act;
})();
