/* Structure of the editable blocks: which blocks exist, in what order, which are new, which dropdowns open by default.
   struct = { order: [[id,...] per container], added: {id: outerHTML}, open: {id: '0'|'1'}, base: [id,...] }
   - order: for each container (document order of `body>main#info .wrap`, `#book`) the ids of its [data-b] children.
   - added: blocks that are not in the original file (Duplicate, Add text below), as cleaned outerHTML.
   - base: the ids of the file's own blocks the struct was captured against. apply() deletes only blocks that are in base and
     missing from order (the person deleted them); a block that is in neither (new in the file since) is kept where it is.
   - open: details with an "Open by default" override (data-ed-open), '1' open, '0' closed: the desktop (and published `open`) state.
   - ph: the same on phone (data-ed-ph), published as data-ph-open. A dropdown without one starts on phone as site.js decides.
   - tip: Info labels (data-tip) set or cleared on a block itself, or on an element inside a form block (text inside other blocks is saved
     with the block's text instead). {key: text} with key = block id, or id@path for a form's inner element (path: child indexes, e.g. "2.0");
     '' means the label was removed. Only labels that differ from the file's own (the editor's start) are listed.
   Editor use: capture(document, originalIds) and apply(document, struct, pool). Publish: apply(parsedSource, struct)
   before serialize.applyTextEdits (original blocks in base but missing from order are deleted, added ones inserted after their predecessor).
   Browser: window.SOF.struct. Node: module.exports. */
(function () {
'use strict';
var CONT = 'body>main#info .wrap,#book';

function list(x) { return [].slice.call(x); }
function containers(doc) { return list(doc.querySelectorAll(CONT)).filter(function (c) { return !c.closest('.cl'); }); }
function kids(c) { return list(c.children).filter(function (e) { return e.hasAttribute('data-b'); }); }
function id(e) { return e.getAttribute('data-b'); }
function find(c, i) { return kids(c).filter(function (e) { return id(e) === i; })[0] || null; }

/* a clone of el without editing artefacts (and site.js's dropdown helper) */
function cleanClone(el) {
  var c = el.cloneNode(true);
  [c].concat(list(c.querySelectorAll('[contenteditable],[spellcheck],[data-ed-open],[data-ed-ph],[data-sof-open]'))).forEach(function (x) {
    x.removeAttribute('contenteditable'); x.removeAttribute('spellcheck'); x.removeAttribute('data-ed-open'); x.removeAttribute('data-ed-ph'); x.removeAttribute('data-sof-open');
  });
  list(c.querySelectorAll('.ph,[data-gen]')).forEach(function (x) { x.remove(); });
  return c;
}
function cleanOuter(el) { return cleanClone(el).outerHTML; }
function cleanInner(el) { return cleanClone(el).innerHTML; }

/* ---- Info labels (data-tip) ---- */
function skipEl(e) { return e.hasAttribute('data-gen') || e.classList.contains('ph'); } // site.js helpers do not count in a path
function pathOf(b, el) {
  var p = [];
  while (el && el !== b) {
    var par = el.parentElement; if (!par) return null;
    p.unshift(list(par.children).filter(function (x) { return !skipEl(x); }).indexOf(el)); el = par;
  }
  return p.join('.');
}
function atPath(b, path) {
  var el = b, ix = path === '' ? [] : path.split('.');
  for (var i = 0; i < ix.length && el; i++) el = list(el.children).filter(function (x) { return !skipEl(x); })[+ix[i]] || null;
  return el;
}
function tipKey(b, el) { var p = pathOf(b, el); return p == null ? null : id(b) + (p ? '@' + p : ''); }
function blockList(doc) { var out = []; containers(doc).forEach(function (c) { kids(c).forEach(function (e) { out.push(e); }); }); return out; }
/* every labelled element this module saves: [{key, el}] */
function tipTargets(doc) {
  var out = [];
  blockList(doc).forEach(function (b) {
    if (b.hasAttribute('data-tip')) out.push({ key: id(b), el: b });
    if (b.tagName === 'FORM') list(b.querySelectorAll('[data-tip]')).forEach(function (e) { var k = tipKey(b, e); if (k) out.push({ key: k, el: e }); });
  });
  return out;
}
function tipsOf(doc) { var m = {}; tipTargets(doc).forEach(function (t) { m[t.key] = t.el.getAttribute('data-tip'); }); return m; }
function tipEl(doc, key) {
  var at = key.indexOf('@'), bid = at < 0 ? key : key.slice(0, at), b = blockList(doc).filter(function (e) { return id(e) === bid; })[0];
  return b ? (at < 0 ? b : atPath(b, key.slice(at + 1))) : null;
}
function putTip(el, v) { // an aria-description that repeated the label (the form's button) follows it
  var same = el.hasAttribute('aria-description') && el.getAttribute('aria-description') === el.getAttribute('data-tip');
  if (v) { el.setAttribute('data-tip', v); if (same) el.setAttribute('aria-description', v); }
  else { el.removeAttribute('data-tip'); if (same) el.removeAttribute('aria-description'); }
}
/* Make doc's labels match tip ({key: text|''}). base: the labels the file started with: a key it lists that tip does not goes back to it
   (the editor's Undo); without base such keys are left alone (a publish on the file's current text). */
function setTips(doc, tip, base) {
  var keys = {};
  Object.keys(tip || {}).forEach(function (k) { keys[k] = 1; });
  if (base) { Object.keys(base).forEach(function (k) { keys[k] = 1; }); tipTargets(doc).forEach(function (t) { keys[t.key] = 1; }); }
  Object.keys(keys).forEach(function (k) {
    var want = tip && Object.prototype.hasOwnProperty.call(tip, k) ? tip[k] : base ? (base[k] == null ? '' : base[k]) : undefined;
    var el = want === undefined ? null : tipEl(doc, k);
    if (el && (el.getAttribute('data-tip') || '') !== want) putTip(el, want);
  });
}

function capture(doc, orig, tips0) {
  var s = { order: [], added: {}, open: {}, ph: {} };
  if (orig) s.base = orig.slice();
  containers(doc).forEach(function (c) {
    s.order.push(kids(c).map(function (e) {
      var i = id(e);
      if (orig && orig.indexOf(i) < 0) s.added[i] = cleanOuter(e);
      if (e.tagName === 'DETAILS' && e.hasAttribute('data-ed-open')) s.open[i] = e.getAttribute('data-ed-open');
      if (e.tagName === 'DETAILS' && e.hasAttribute('data-ed-ph')) s.ph[i] = e.getAttribute('data-ed-ph');
      return i;
    }));
  });
  if (tips0) { // labels that differ from the start
    var now = tipsOf(doc), t = {}, any = false;
    Object.keys(now).concat(Object.keys(tips0)).forEach(function (k) {
      var a = now[k] == null ? '' : now[k], b = tips0[k] == null ? '' : tips0[k];
      if (a !== b) { t[k] = a; any = true; }
    });
    if (any) s.tip = t;
  }
  return s;
}

/* Make doc's blocks match s. gone: extra ids to delete when absent from order (the editor's own duplicates). pool: optional {id: outerHTML} for blocks to bring back that are not in s.added. */
function apply(doc, s, pool, gone) {
  if (!s || !s.order) return;
  containers(doc).forEach(function (c, n) {
    var want = s.order[n]; if (!want) return;
    kids(c).forEach(function (e) {
      if (want.indexOf(id(e)) >= 0) return;
      if (!s.base || s.base.indexOf(id(e)) >= 0 || (gone && gone.indexOf(id(e)) >= 0)) e.remove(); // else: new in the file since the draft, not the person's to delete
    });
    var prev = null;
    want.forEach(function (i) {
      var e = find(c, i);
      if (!e) {
        var html = (s.added && s.added[i]) || (pool && pool[i]);
        if (!html) return;
        var t = doc.createElement('template'); t.innerHTML = html;
        e = t.content.firstElementChild; if (!e) return;
        if (prev) prev.after(e);
        else { var f = kids(c)[0]; if (f) f.before(e); else c.appendChild(e); }
      }
      prev = e;
    });
    kids(c).forEach(function (e) {
      if (e.tagName !== 'DETAILS') return;
      var v = s.open && s.open[id(e)];
      if (v != null) e.setAttribute('data-ed-open', v); else e.removeAttribute('data-ed-open');
      var w = s.ph && s.ph[id(e)];
      if (w != null) e.setAttribute('data-ed-ph', w); else e.removeAttribute('data-ed-ph');
    });
  });
  if (s.tip) setTips(doc, s.tip);
}

var api = { CONT: CONT, capture: capture, apply: apply, cleanOuter: cleanOuter, cleanInner: cleanInner, tipKey: tipKey, tipsOf: tipsOf, setTips: setTips };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else { window.SOF = window.SOF || {}; window.SOF.struct = api; }
})();
