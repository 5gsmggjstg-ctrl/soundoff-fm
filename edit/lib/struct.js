/* Structure of the editable blocks: which blocks exist, in what order, which are new, which dropdowns open by default.
   struct = { order: [[id,...] per container], added: {id: outerHTML}, open: {id: '0'|'1'}, base: [id,...] }
   - order: for each container (document order of `body>main#info .wrap`, `#book`) the ids of its [data-b] children.
   - added: blocks that are not in the original file (Duplicate, Add text below), as cleaned outerHTML.
   - base: the ids of the file's own blocks the struct was captured against. apply() deletes only blocks that are in base and
     missing from order (the person deleted them); a block that is in neither (new in the file since) is kept where it is.
   - open: details with an "Open by default" override (data-ed-open), '1' open, '0' closed.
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
  [c].concat(list(c.querySelectorAll('[contenteditable],[spellcheck],[data-ed-open]'))).forEach(function (x) {
    x.removeAttribute('contenteditable'); x.removeAttribute('spellcheck'); x.removeAttribute('data-ed-open');
  });
  list(c.querySelectorAll('.ph,[data-gen]')).forEach(function (x) { x.remove(); });
  return c;
}
function cleanOuter(el) { return cleanClone(el).outerHTML; }
function cleanInner(el) { return cleanClone(el).innerHTML; }

function capture(doc, orig) {
  var s = { order: [], added: {}, open: {} };
  if (orig) s.base = orig.slice();
  containers(doc).forEach(function (c) {
    s.order.push(kids(c).map(function (e) {
      var i = id(e);
      if (orig && orig.indexOf(i) < 0) s.added[i] = cleanOuter(e);
      if (e.tagName === 'DETAILS' && e.hasAttribute('data-ed-open')) s.open[i] = e.getAttribute('data-ed-open');
      return i;
    }));
  });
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
    });
  });
}

var api = { CONT: CONT, capture: capture, apply: apply, cleanOuter: cleanOuter, cleanInner: cleanInner };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else { window.SOF = window.SOF || {}; window.SOF.struct = api; }
})();
