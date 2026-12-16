/* Serialiser: turns a parsed page back into the HTML file's text.
   Browser: window.SOF.serialize. Node: module.exports. */
(function () {
'use strict';
var BOOL = / (open|required|defer|async|hidden|disabled|crossorigin|novalidate|readonly|checked|selected|multiple|autofocus|playsinline|muted|loop|controls|inert|reversed)=""/g;
var SVGVOID = /<(path|use|circle|rect|line|polyline|polygon|ellipse|stop|image)(\s[^<>]*)?><\/\1>/g;

function each(list, fn) { [].forEach.call(list, fn); }

function clean(root) {
  each(root.querySelectorAll('[contenteditable],[spellcheck]'), function (x) { x.removeAttribute('contenteditable'); x.removeAttribute('spellcheck'); });
  each(root.querySelectorAll('details[data-ed-open]'), function (x) { x.open = x.getAttribute('data-ed-open') === '1'; x.removeAttribute('data-ed-open'); });
  each(root.querySelectorAll('[data-sof-open]'), function (x) { x.removeAttribute('data-sof-open'); }); // site.js's note of the file's own state
  each(root.querySelectorAll('details[data-ed-ph]'), function (x) { x.setAttribute('data-ph-open', x.getAttribute('data-ed-ph')); x.removeAttribute('data-ed-ph'); }); // phone's own default
  each(root.querySelectorAll('[data-gen]'), function (x) { x.remove(); }); // made by site.js on load, never saved
  each(root.querySelectorAll('[style=""]'), function (x) { x.removeAttribute('style'); });
  var tw = root.ownerDocument.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */), n;
  while ((n = tw.nextNode())) {
    if (n.nodeValue.indexOf('\u00a0') >= 0 && !(n.parentElement && n.parentElement.closest('pre,code')))
      n.nodeValue = n.nodeValue.replace(/(\S)\u00a0(?=\S)/g, '$1 ').replace(/\u00a0(?= )|(?: )\u00a0/g, ' ');
  }
  each(root.querySelectorAll('.lb[data-t]'), function (x) { var s = x.firstElementChild; if (s) x.setAttribute('data-t', s.textContent); });
  return root;
}

/* Body inner HTML of a Document, cleaned of editor artefacts. */
function cleanBodyHTML(doc) {
  return clean(doc.body.cloneNode(true)).innerHTML.replace(BOOL, ' $1').replace(SVGVOID, function (m, t, a) { return '<' + t + (a || '') + '/>'; });
}

/* Replace the body contents of the source file text with html. */
function splice(src, html) {
  var o = /<body\b[^>]*>/i.exec(src), c = src.lastIndexOf('</body>');
  if (!o || c < 0) throw new Error('This file has no <body>.');
  var tail = /\s*$/.exec(src.slice(0, c))[0]; /* the parser moves text after </body> into the body; keep the file's own spacing */
  return src.slice(0, o.index + o[0].length) + html.replace(/\s+$/, '') + tail + src.slice(c);
}

/* Set innerHTML of [data-b=id] for each edit, return the new file text. */
function applyTextEdits(src, edits, parse) {
  var doc = parse(src);
  Object.keys(edits).forEach(function (id) {
    var el = doc.querySelector('[data-b="' + String(id).replace(/["\\]/g, '\\$&') + '"]');
    if (el) el.innerHTML = edits[id];
  });
  return splice(src, cleanBodyHTML(doc));
}

var api = { cleanBodyHTML: cleanBodyHTML, splice: splice, applyTextEdits: applyTextEdits };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else { window.SOF = window.SOF || {}; window.SOF.serialize = api; }
})();
