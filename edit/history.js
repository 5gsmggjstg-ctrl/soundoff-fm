/* In-frame undo/redo (injected after text.js): up to 80 snapshots of SOFframe.state() per page.
   A snapshot is taken per committed change: a model change (drag end, resize end, toolbar action, slider release),
   or text after a pause. The shell stores {stack, i} in the draft so a reload restores both.
   Exposes SOFframe.history = {undo, redo, commit, canUndo, canRedo, export, restore}. */
(function () {
'use strict';
var F = window.SOFframe, SH = parent.SOFshell, d = document;
var CAP = 80, PAUSE = 600;
var stack = [F.state()], i = 0, pend = 0, busy = false;

function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function notify() { if (SH && SH.histChanged) SH.histChanged(); }
function commit() {
  clearTimeout(pend); pend = 0;
  if (busy || (F.dragging && F.dragging())) return false; // mid-drag state is not a step; the drag's end commits
  var s = F.state();
  if (same(s, stack[i])) return false;
  stack.length = i + 1; stack.push(s);
  if (stack.length > CAP) stack.shift();
  i = stack.length - 1;
  notify();
  return true;
}
function settle() { if (F.editing && F.editing()) F.endEdit(); commit(); }
function go(n) {
  busy = true;
  try { F.load(stack[n]); } finally { busy = false; }
  i = n; notify();
}
function undo() { settle(); if (i > 0) go(i - 1); }
function redo() { settle(); if (i < stack.length - 1) go(i + 1); }

F.onChange(function (kind, live) {
  if (busy) return;
  if (kind === 'text') { clearTimeout(pend); pend = setTimeout(commit, PAUSE); }
  else if (kind === 'model' && !live) commit();
});

d.addEventListener('keydown', function (e) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || (e.key || '').toLowerCase() !== 'z') return;
  if (F.previewing && F.previewing()) return; // a visitor view is not edited
  var t = e.target;
  if ((F.editing && F.editing()) || (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))) return; // native text undo
  e.preventDefault();
  if (e.shiftKey) redo(); else undo();
});
addEventListener('pagehide', function () { commit(); try { if (parent.SOFshell && parent.SOFshell.flushDraft) parent.SOFshell.flushDraft(); } catch (e) { /* shell gone */ } });

F.history = {
  undo: undo, redo: redo, commit: commit,
  canUndo: function () { return i > 0 || !!pend; },
  canRedo: function () { return i < stack.length - 1; },
  export: function () { commit(); return { stack: JSON.parse(JSON.stringify(stack)), i: i }; },
  rebase: function () { // the editor's baseline moved (a publish): older snapshots measure deletes against the new baseline
    var b = F.state().struct.base;
    stack.forEach(function (x) { if (x.struct) x.struct.base = b.slice(); });
  },
  restore: function (h) {
    if (!h || !h.stack || !h.stack.length) return false;
    if (F.editing && F.editing()) F.endEdit();
    clearTimeout(pend); pend = 0;
    stack = h.stack.slice(-CAP); i = Math.max(0, Math.min(h.i - (h.stack.length - stack.length), stack.length - 1));
    go(i); return true;
  }
};
notify();
})();
