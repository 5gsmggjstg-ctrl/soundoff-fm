/* In-frame editor (injected by /edit/ after model.js and snap.js): selection, groups, drag, resize, guides.
   Exposes window.SOFframe = {state, load, select, selected, group, ungroup, onChange, blocks, render}.
   Positions are written to the page model (x,w in % of the column, y in px) and compiled to #sof-live. */
(function () {
'use strict';
var d = document, M = window.SOF.model, SN = window.SOF.snap, ST = window.SOF.struct, SH = parent.SOFshell;
var BLOCKS = 'body>main#info .wrap>*,#book>h1,#book>form';
var BLUE = '#3d8bff', YELLOW = '#ffd400', MIN_W = 10, KEEP = 40, STEP = 4;

var st = { page: M.emptyPage(), site: M.emptySite(), text: {} };
var orig = [], origOuter = {}, origInner = {}; // the file's own blocks: ids, and their HTML to bring back after a Delete or text change
var sel = [], listeners = [], drag = null, mq = null, blockClick = false;
var touches = {}, nTouch = 0, pinch = null, raf = 0;
var pv = false, flashEl = null, flashT = 0, origTip = {}; // pv: Preview (the page as a visitor sees it); origTip: the file's own Info labels
var hov = null, hovT = 0, addFor = null; // desktop: the block under the pointer; addFor: the block whose + menu is open
var NAMES = { heading: 'Heading', sub: 'Subheading', body: 'Body' };

function clone(o) { return JSON.parse(JSON.stringify(o)); }
function scr() { return (SH && SH.screen) || (innerWidth <= 600 ? 'phone' : 'desktop'); }
function zoom() { return (SH && SH.zoom) || 1; }
function blocks() { return [].filter.call(d.querySelectorAll(BLOCKS), function (e) { return e.hasAttribute('data-b'); }); }
function byId(id) { return blocks().filter(function (e) { return e.getAttribute('data-b') === id; })[0] || null; }
function idOf(el) { return el.getAttribute('data-b'); }
function blockOf(t) {
  var list = blocks(), el = t && t.closest ? t.closest('[data-b]') : null;
  while (el && list.indexOf(el) < 0) el = el.parentElement && el.parentElement.closest('[data-b]');
  return el;
}
function kindOf(id) {
  var e = byId(id), t = e && e.tagName;
  return t === 'H1' ? 'heading' : t === 'DETAILS' ? 'sub' : t === 'P' ? 'body' : null;
}
function docRect(el) {
  var r = el.getBoundingClientRect();
  return { l: r.left + scrollX, t: r.top + scrollY, r: r.right + scrollX, b: r.bottom + scrollY };
}
function union(rs) {
  return rs.reduce(function (a, q) { return a ? { l: Math.min(a.l, q.l), t: Math.min(a.t, q.t), r: Math.max(a.r, q.r), b: Math.max(a.b, q.b) } : q; }, null);
}
function content(el) { // content box of an element, doc px
  var r = docRect(el), c = getComputedStyle(el);
  var l = r.l + parseFloat(c.borderLeftWidth) + parseFloat(c.paddingLeft), rr = r.r - parseFloat(c.borderRightWidth) - parseFloat(c.paddingRight);
  return { l: l, r: rr, w: rr - l };
}
function entry(id) { return (st.page[scr()] || {})[id] || {}; }

/* ---- live CSS ---- */
var base = d.createElement('style'); base.id = 'sof-base'; // stays on in Preview: a pinch moves the board, not the page's own zoom
base.textContent = 'html{touch-action:pan-x pan-y}';
d.head.appendChild(base);
var edit = d.createElement('style'); edit.id = 'sof-edit';
edit.textContent =
  'body>main#info [data-b],#book>[data-b]{touch-action:none;cursor:grab;-webkit-user-select:none;user-select:none}' +
  'body>main#info [data-b]:hover,#book>[data-b]:hover{outline:1px dashed rgba(255,255,255,.45);outline-offset:3px}' +
  '#book>[data-b]:hover{outline-color:rgba(0,0,0,.5)}' +
  '#sof-ov,#sof-gd{position:absolute;left:0;top:0;width:0;height:0;z-index:2147483000;pointer-events:none}' +
  '#sof-ov .sb{position:absolute;border:2px solid ' + BLUE + ';box-sizing:border-box}' +
  '#sof-ov .gp{position:absolute;border:1px dashed ' + BLUE + ';box-sizing:border-box}' +
  '#sof-ov .mq{position:absolute;border:1px solid ' + BLUE + ';background:rgba(61,139,255,.12)}' +
  '#sof-ov .rz{position:absolute;width:44px;height:44px;margin:-22px 0 0 -22px;pointer-events:auto;cursor:ew-resize;touch-action:none}' +
  '#sof-ov .rz::after{content:"";position:absolute;left:15px;top:15px;width:10px;height:10px;background:' + BLUE + ';border:2px solid #fff}' +
  '#sof-ad{position:absolute;box-sizing:border-box;padding:0;display:flex;align-items:center;justify-content:center;pointer-events:auto;font:700 18px/1 "Courier Prime",monospace;color:#000;background:orangered;border:0;border-radius:50%;box-shadow:0 2px 8px rgba(0,0,0,.5);cursor:pointer;touch-action:manipulation;-webkit-user-select:none;user-select:none}' +
  '#sof-ad.sof-ph::after{content:"";position:absolute;inset:calc(-8px / var(--z,1))}' +
  '#sof-am{position:absolute;display:flex;flex-direction:column;box-sizing:border-box;padding:4px;pointer-events:auto;transform-origin:0 0;font:14px/1 "Courier Prime",monospace;color:#000;background:#fff;border-radius:12px;box-shadow:0 4px 16px rgba(0,0,0,.5);-webkit-user-select:none;user-select:none;touch-action:manipulation}' +
  '#sof-am button{flex:none;min-height:40px;padding:0 12px;font:inherit;text-align:left;white-space:nowrap;color:#000;background:none;border:0;border-radius:8px;cursor:pointer}#sof-am button:hover{background:#e8e8e8}#sof-am.sof-ph{height:auto;overflow-y:auto;touch-action:pan-y}#sof-am.sof-ph button{min-height:44px}' +
  '#sof-gd .g{position:absolute;background:' + YELLOW + '}' +
  '#info span[data-tip]{text-decoration:underline dotted currentColor 2px}' + // a labelled word: seen only while editing (this sheet is off in Preview)
  '#sof-ov .sof-dt{position:absolute;width:9px;height:9px;margin:-4px 0 0 -4px;border-radius:50%;background:orangered;box-shadow:0 0 0 2px #000}' +
  '#sof-ov .sof-fl{position:absolute;box-sizing:border-box;border-radius:3px;animation:sof-fl 1.2s ease-out both}@keyframes sof-fl{0%,40%{box-shadow:0 0 0 6px rgba(255,69,0,.55)}100%{box-shadow:0 0 0 14px rgba(255,69,0,0)}}';
d.head.appendChild(edit);
var live = d.createElement('style'); live.id = 'sof-live';
d.head.appendChild(live);
var ov = d.createElement('div'); ov.id = 'sof-ov';
var gd = d.createElement('div'); gd.id = 'sof-gd';
d.documentElement.appendChild(ov); d.documentElement.appendChild(gd);

function render() {
  live.textContent = M.siteCSS(st.site) + M.pageCSS(st.page, kindOf);
  if (d.head.lastElementChild !== live) d.head.appendChild(live);
  draw();
}
function emit(kind, live) { // live: an in-progress gesture (slider drag) that history waits to see settle
  if (kind === 'select' && SH && SH.selChanged) SH.selChanged(); // the inspector switches between Page and Block mode
  if (kind === 'text') { if (SH && SH.changed) SH.changed(); }
  if (kind === 'model') {
    render();
    dispatchEvent(new Event('resize'));
    if (SH && SH.changed) SH.changed();
  }
  listeners.slice().forEach(function (fn) { try { fn(kind, live); } catch (e) { /* listener errors must not break editing */ } });
}

/* ---- selection ---- */
function expand(ids) {
  var out = [];
  ids.forEach(function (id) { (M.groupOf(st.page, id) || [id]).forEach(function (j) { if (out.indexOf(j) < 0 && byId(j)) out.push(j); }); });
  return out;
}
function revealSel() {
  var rs = sel.map(byId).filter(Boolean).map(docRect);
  if (rs.length && SH && SH.reveal) {
    var u = union(rs);
    if (SH.visible && SH.visible()) { // phone: the page scrolls inside the frame too, so bring the block into the frame first
      if (u.b - scrollY > innerHeight || u.t - scrollY < 0) scrollTo(scrollX, Math.max(0, u.t - 16 / zoom()));
      u.b += 40 / zoom(); // room for the + under the block
    }
    SH.reveal({ l: u.l - scrollX, r: u.r - scrollX, t: u.t - scrollY, b: u.b - scrollY }); // the shell measures in frame-window px
  }
}
function select(ids) { sel = expand(ids || []); addFor = null; revealSel(); draw(); emit('select'); }
function isGroupSel() {
  var g = sel.length > 1 && M.groupOf(st.page, sel[0]);
  return !!g && g.length === sel.length && sel.every(function (i) { return g.indexOf(i) >= 0; });
}
function group() { if (sel.length < 2) return; st.page = M.group(st.page, sel); sel = expand(sel); emit('model'); }
function ungroup() { if (!sel.length) return; st.page = M.ungroup(st.page, sel[0]); emit('model'); }

/* ---- overlay ---- */
function box(cls, r, pad) {
  var b = d.createElement('i'); b.className = cls;
  b.style.cssText = 'left:' + (r.l - pad) + 'px;top:' + (r.t - pad) + 'px;width:' + (r.r - r.l + 2 * pad) + 'px;height:' + (r.b - r.t + 2 * pad) + 'px';
  ov.appendChild(b); return b;
}
function schedule() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; draw(); }); }
function draw() {
  ov.textContent = '';
  if (pv) return; // Preview: no selection, handles or markers over the page
  tipEls().forEach(function (t) { // a dot after every Info label
    var rs = t.getClientRects(); if (!rs.length) return;
    var q = rs[rs.length - 1], x = d.createElement('i'); x.className = 'sof-dt';
    x.style.left = q.right + scrollX + 5 / zoom() + 'px'; x.style.top = rs[0].top + scrollY + 2 / zoom() + 'px'; ov.appendChild(x);
  });
  if (flashEl && flashEl.isConnected) { var fb = box('sof-fl', docRect(flashEl), 3); fb.style.cssText += ';border:2px solid ' + BLUE; }
  (st.page.groups || []).forEach(function (g) {
    var rs = g.map(byId).filter(Boolean).map(docRect);
    if (rs.length > 1) box('gp', union(rs), 8);
  });
  var rects = sel.map(byId).filter(Boolean).map(docRect);
  rects.forEach(function (r) { box('sb', r, 3); });
  if (drag && drag.moved) return;
  var u = rects.length && union(rects);
  if (window.SOFframe.editing && window.SOFframe.editing()) { return; } // typing: the inspector's Typing panel has the commands
  if (rects.length && sel.length === 1) {
    var h = d.createElement('i'); h.className = 'rz';
    h.style.left = u.r + 3 + 'px'; h.style.top = (u.t + u.b) / 2 + 'px';
    ov.appendChild(h);
  }
  plus(u);
}
/* ---- + insert point: on desktop under the hovered block, on phone under the selected one; opens the Text / Heading / Image / Player menu ---- */
var KINDS = { text: 'add', heading: 'addh', image: 'addimg', player: 'addmp' };
var ITEMS = [['text', 'Text'], ['heading', 'Heading'], ['image', 'Image'], ['player', 'Player']];
function inInfo(el) { return !!el && !!el.closest('#info'); }
function plus(u) {
  var v = SH && SH.visible && SH.visible(), id = v ? (sel.length === 1 ? sel[0] : null) : (addFor || hov), el = id && byId(id);
  if (!el || !inInfo(el)) { addFor = null; return; }
  var z = zoom(), r = docRect(el), nx = el.nextElementSibling, s = 24 / z;
  var gap = nx && nx.hasAttribute('data-b') ? Math.max(0, Math.min(40 / z, docRect(nx).t - r.b)) : 12 / z;
  var cx = r.l, cy = r.b + gap / 2;
  if (v) { // phone: inside the visible part, above the inspector sheet; no room there: the visible part's bottom left
    cy = r.b + s / 2 + 2 / z; // wholly below the block, so a tap on the block's corner still hits the block
    var max = v.b - 4 / z - s / 2;
    cx = Math.max(cx, v.l + 8 / z + s / 2);
    if (cy > max || cy < v.t + s / 2) { cx = v.l + 8 / z + s / 2; cy = max; }
  } else cx = Math.max(cx, scrollX + s / 2);
  var b = d.createElement('button'); b.type = 'button'; b.id = 'sof-ad'; if (v) b.className = 'sof-ph'; // phone: a finger needs more than 24px to hit
   b.setAttribute('data-for', id); b.setAttribute('aria-label', 'Add below'); b.title = 'Add below'; b.textContent = '+';
  b.style.cssText = 'left:' + (cx - s / 2) + 'px;top:' + (cy - s / 2) + 'px;width:' + s + 'px;height:' + s + 'px;font-size:' + 18 / z + 'px;--z:' + z;
  ov.appendChild(b);
  if (addFor !== id) return;
  var m = d.createElement('div'); m.id = 'sof-am'; m.setAttribute('data-for', id);
  m.innerHTML = ITEMS.map(function (i) { return '<button type="button" data-k="' + i[0] + '">' + i[1] + '</button>'; }).join('');
  ov.appendChild(m);
  if (v) { // phone: a sheet docked at the bottom of the visible part, with the + moved above it
    m.classList.add('sof-ph'); placeTb(m, u);
    var mt = parseFloat(m.style.top) - 4 / z - s / 2;
    if (cy > mt) { b.style.top = mt - s / 2 + 'px'; b.style.left = v.l + 8 / z + 'px'; }
    return;
  }
  m.style.transform = 'scale(' + 1 / z + ')';
  var W = d.documentElement.clientWidth;
  m.style.left = Math.max(scrollX + 8 / z, Math.min(cx - s / 2, scrollX + W - m.offsetWidth / z - 8 / z)) + 'px';
  m.style.top = cy + s / 2 + 4 / z + 'px';
}
function setHover(id) {
  if (addFor || id === hov) return;
  hov = id; draw();
}
/* ---- block toolbar ---- */
function sizeOf(id) {
  var e = byId(id), t = e && (e.tagName === 'DETAILS' ? e.querySelector('summary .lb') : e);
  return t ? Math.round(parseFloat(getComputedStyle(t).fontSize)) : null;
}
function ofKind(k) { return blocks().map(idOf).filter(function (i) { return kindOf(i) === k; }); }
function fmtOf(id) { return st.page.fmt[id] || {}; }
function hasMods(id) { return !!(st.page[scr()][id] || st.page.fmt[id]); }
function btn(a, label, title, on) {
  return '<button type="button" data-a="' + a + '"' + (title ? ' title="' + title + '" aria-label="' + title + '"' : '') + (on != null ? ' aria-pressed="' + on + '"' : '') + '>' + label + '</button>';
}
function placeTb(t, u) {
  var z = zoom(), W = d.documentElement.clientWidth, v = SH && SH.visible && SH.visible();
  if (v) { // phone: a bar docked at the bottom of the visible part of the board, 8 screen px in from each side; it scrolls sideways if it is wider
    var vw = (v.r - v.l) * z, m = 8 / z;
    t.classList.add('sof-ph');
    t.style.width = Math.max(100, vw - 16) + 'px'; t.style.transform = 'scale(' + 1 / z + ')';
    var h = t.offsetHeight / z, lf = v.l + m, tp = v.b - h - 4 / z;
    t.style.left = lf + 'px'; t.style.top = tp + 'px';
    return;
  }
  t.style.maxWidth = Math.max(160, W * z - 16) + 'px';
  t.style.transform = 'scale(' + 1 / z + ')';
  var left = Math.max(scrollX + 8 / z, Math.min(u.l, scrollX + W - t.offsetWidth / z - 8 / z)), top = u.t - t.offsetHeight / z - 12 / z;
  t.style.left = left + 'px'; t.style.top = (top < scrollY + 4 / z ? u.b + 12 / z : top) + 'px';
}
/* What the inspector's Block mode shows: a plain snapshot of the selection (no elements), re-read on every change. */
function blockState() {
  if (!sel.length) return null;
  var ks = sel.map(kindOf), k = ks.every(function (x) { return x && x === ks[0]; }) ? ks[0] : null, one = sel.length === 1, e0 = byId(sel[0]), tag = e0.tagName;
  var media = tag === 'FIGURE' ? 'img' : e0.classList.contains('mp') ? 'audio' : null;
  var name = k ? NAMES[k] : sel.length > 1 ? 'Mixed' : media === 'img' ? 'Image' : media === 'audio' ? 'Mini player' : tag === 'FORM' ? 'Form' : 'Block';
  var fm = function (key) { return sel.every(function (i) { return fmtOf(i)[key]; }); };
  return {
    ids: sel.slice(), n: sel.length, kind: k, name: name, media: media,
    size: k ? sizeOf(sel[0]) : null, own: sel.some(function (i) { return entry(i).size != null; }),
    b: fm('b'), i: fm('i'), al: fmtOf(sel[0]).al || null,
    editable: one && tag !== 'FORM' && tag !== 'FIGURE' && !media,
    grouped: isGroupSel(), canGroup: sel.length > 1 && !isGroupSel(),
    moved: sel.some(hasMods), canDup: tag !== 'FORM',
    dropdown: one && k === 'sub', open: one && k === 'sub' ? openNow(sel[0]) : false,
    en: one ? (st.page.en && st.page.en[sel[0]]) || null : null,
    ens: sel.map(function (i) { return (st.page.en && st.page.en[i]) || null; }), // every selected block's entrance (null: none)
    listen: one ? listenOf(e0) : null, // a setlist's service links {spotify, apple, tidal} (null: not one setlist)
    tip: one ? e0.getAttribute('data-tip') || '' : null // the block's own Info label (null: more than one block selected)
  };
}
/* ---- Listen on: a setlist's own links to a streaming service, kept as <a> at the end of its paragraph (the site's switcher reads them) ---- */
var LISTEN = {
  spotify: { re: /^https?:\/\/open\.spotify\.com\//i, text: 'open on spotify' },
  apple: { re: /^https?:\/\/music\.apple\.com\//i, text: 'open on apple music' },
  tidal: { re: /^https?:\/\/(?:[\w-]+\.)?tidal\.com\//i, text: 'open on tidal' }
};
function listenP(e) { return e && e.tagName === 'DETAILS' && e.classList.contains('sl') ? e.querySelector(':scope>p') : null; }
function listenA(p, key) { return [].filter.call(p.querySelectorAll('a[href]'), function (a) { return LISTEN[key].re.test(a.getAttribute('href')); })[0] || null; }
function listenOf(e) {
  var p = listenP(e); if (!p) return null;
  var o = {}; Object.keys(LISTEN).forEach(function (k) { var a = listenA(p, k); o[k] = a ? a.getAttribute('href') : ''; });
  return o;
}
/* Set (or, with '', remove) one service's link. Returns false when the address is not one of that service's. One text edit of the setlist. */
function setListen(id, key, url) {
  var b = byId(id), p = listenP(b), sv = LISTEN[key]; if (!p || !sv) return false;
  url = String(url == null ? '' : url).trim();
  if (url && !/^[a-z][a-z0-9+.-]*:/i.test(url)) url = 'https://' + url;
  if (url && !sv.re.test(url)) return false;
  var a = listenA(p, key);
  if (!url) {
    if (!a) return true;
    var pv = a.previousSibling, nx = a.nextSibling;
    if (pv && pv.nodeType === 3 && pv.nodeValue === ' ') pv.remove();
    else if (nx && nx.nodeType === 3 && nx.nodeValue === ' ') nx.remove();
    else if (!nx && pv && pv.nodeName === 'BR') pv.remove();
    a.remove();
  } else if (a) {
    if (a.getAttribute('href') === url) return true;
    a.setAttribute('href', url);
  } else {
    a = d.createElement('a'); a.setAttribute('href', url); a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); a.textContent = sv.text;
    var last = p.lastChild;
    if (last && last.nodeType === 1 && last.tagName === 'A') p.appendChild(d.createTextNode(' '));
    else if (last && last.nodeName !== 'BR') p.appendChild(d.createElement('br'));
    p.appendChild(a);
  }
  st.text[idOf(b)] = ST.cleanInner(b); emit('text');
  return true;
}
/* ---- Info labels: data-tip on a block, on words inside its text (a span), or on a form's button. The site shows the text in #tip. ---- */
function tipEls() { return [].filter.call(d.querySelectorAll('[data-tip]'), function (t) { return !t.closest('.cl') && !t.closest('#sof-ov') && !!blockOf(t); }); }
function unwrapEl(n) { while (n.firstChild) n.parentNode.insertBefore(n.firstChild, n); n.remove(); }
/* Set (or, with '', remove) an element's label. On a block or inside a form it is a struct change (saved as struct.tip); inside text it is part
   of the block's text, so the block's text is saved again. live: still typing in the field (history settles on its release). */
function setTipEl(el, v, live) {
  var b = el && blockOf(el); if (!b) return false;
  v = String(v == null ? '' : v).trim();
  if (el === b || b.tagName === 'FORM') { var k = ST.tipKey(b, el); if (!k) return false; ST.setTips(d, (function (o) { o[k] = v; return o; })({})); emit('model', live); return true; }
  if (v) el.setAttribute('data-tip', v);
  else if (el.tagName === 'SPAN' && el.attributes.length === 1) unwrapEl(el); // a label's own wrapper goes with it
  else el.removeAttribute('data-tip');
  st.text[idOf(b)] = ST.cleanInner(b); emit('text');
  return true;
}
function blockLabel(id) { var e = byId(id); if (!e) return id; var t = (e.innerText || e.textContent || '').trim().replace(/\s+/g, ' '); return t ? (t.length > 24 ? t.slice(0, 23) + '…' : t) : e.tagName === 'FORM' ? 'form' : id; }
function labelOf(t) {
  var b = blockOf(t), s = t.tagName === 'BUTTON' && t.type === 'submit' ? 'Submit button' : (t.innerText || t.textContent || '').trim().replace(/\s+/g, ' ');
  if (!s && b) s = t === b ? blockLabel(idOf(b)) : t.tagName.toLowerCase();
  return s.length > 34 ? s.slice(0, 33) + '…' : s;
}
function flash(el) { flashEl = el; clearTimeout(flashT); flashT = setTimeout(function () { flashEl = null; draw(); }, 1300); draw(); }
function openDesk(e) { return e.hasAttribute('data-ed-open') ? e.getAttribute('data-ed-open') === '1' : e.hasAttribute('data-sof-open') ? e.getAttribute('data-sof-open') === '1' : e.hasAttribute('open'); }
/* the default of the screen being edited: phone has its own (data-ed-ph / data-ph-open); without one, process steps start closed on phone and the rest as on desktop (as site.js does) */
function openNow(id) {
  var e = byId(id); if (scr() !== 'phone') return openDesk(e);
  var v = e.getAttribute('data-ed-ph') || e.getAttribute('data-ph-open'); return v != null ? v === '1' : e.classList.contains('pr') ? false : openDesk(e);
}
function uniq(base) {
  var n = 1, id = base;
  while (d.querySelector('[data-b="' + id + '"]')) id = base + '-' + (++n);
  return id;
}
/* images and audio: picked on the device, held as data: URLs until Publish turns them into files under media/ (lib/github.js) */
function pick(accept, cb) {
  var i = d.createElement('input'); i.type = 'file'; i.accept = accept; i.style.display = 'none'; d.body.appendChild(i);
  i.onchange = function () { var f = i.files && i.files[0]; i.remove(); if (f) cb(f); };
  i.click();
}
function readURL(file, cb) { var r = new FileReader(); r.onload = function () { cb(r.result); }; r.readAsDataURL(file); }
function shrink(file, cb) { // at most 1600px on the long side, WebP
  var img = new Image(), u = URL.createObjectURL(file);
  img.onload = function () {
    var k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = d.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(u); cb(c.toDataURL('image/webp', 0.82));
  };
  img.onerror = function () { URL.revokeObjectURL(u); readURL(file, cb); };
  img.src = u;
}
function playerInner(src, name) {
  var t = String(name || 'Audio').replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  return '<audio preload="none" src="' + src + '"></audio><button type="button" aria-label="Play">▶</button><span class="mn">' + t + '</span><span class="mb"><i></i></span><span class="mtm">0:00</span>';
}
function dropId(id) {
  ['desktop', 'phone'].forEach(function (s) { delete st.page[s][id]; });
  delete st.page.fmt[id];
  delete st.text[id]; // its text edit goes with it (Undo brings both back from the snapshot)
  st.page.groups = st.page.groups.map(function (g) { return g.filter(function (j) { return j !== id; }); }).filter(function (g) { return g.length > 1; });
}
/* Insert a new block of a kind (text, heading, image, player) right below a block of #info, and select it. */
function insertBelow(kind, el0) {
  var a = KINDS[kind];
  addFor = null;
  if (a === 'add' || a === 'addh') {
    var n = d.createElement(a === 'addh' ? 'h1' : 'p'); n.setAttribute('data-b', uniq(a === 'addh' ? 'new-heading' : 'new-text')); n.textContent = a === 'addh' ? 'NEW HEADING' : 'New text'; el0.after(n);
    sel = [idOf(n)]; emit('model'); select([idOf(n)]); return;
  }
  draw();
  pick(a === 'addmp' ? 'audio/*' : 'image/*', function (file) {
    (a === 'addmp' ? readURL : shrink)(file, function (url) {
      var n2 = d.createElement(a === 'addmp' ? 'div' : 'figure');
      if (a === 'addmp') { n2.className = 'mp'; n2.setAttribute('data-b', uniq('player')); n2.innerHTML = playerInner(url, file.name.replace(/\.[^.]+$/, '')); }
      else { n2.className = 'ed-img'; n2.setAttribute('data-b', uniq('image')); n2.innerHTML = '<img src="' + url + '" alt="">'; }
      el0.after(n2);
      sel = [idOf(n2)]; emit('text'); emit('model'); select([idOf(n2)]);
    });
  });
}
/* Where the shell's + Add inserts: below the one selected block of #info, else after the last block of #info .wrap. */
function insertKind(kind) {
  var el = sel.length === 1 && byId(sel[0]);
  if (!el || !inInfo(el)) { var all = blocks().filter(function (e) { return e.parentNode.matches('#info .wrap'); }); el = all[all.length - 1]; }
  if (!el || !KINDS[kind]) return false;
  insertBelow(kind, el); return true;
}
function act(a) {
  var s = scr(), k = kindOf(sel[0]), id0 = sel[0], el0 = byId(id0);
  if (!sel.length) return;
  if (a === 'edit') { if (SOFframe.edit) SOFframe.edit(id0); draw(); return; }
  if (a === 'all') { select(ofKind(k)); return; }
  if (a === 'group') return group();
  if (a === 'ungroup') return ungroup();
  if (a === 'up' || a === 'dn') {
    var v = Math.max(8, Math.min(120, sizeOf(id0) + (a === 'up' ? 1 : -1)));
    st.page = M.setSize(st.page, s, sel, v);
  } else if (a === 'setall') {
    var r = M.applyToAll(st.page, st.site, s, k, sizeOf(id0), ofKind(k)); st.page = r.page; st.site = r.site;
  } else if (a === 'b' || a === 'i') {
    var on = sel.every(function (i) { return fmtOf(i)[a]; }), p = {}; p[a] = !on;
    st.page = M.setFmt(st.page, sel, p);
  } else if (a.indexOf('al-') === 0) {
    var al = a.slice(3), same = sel.every(function (i) { return fmtOf(i).al === al; });
    st.page = M.setFmt(st.page, sel, { al: same ? null : al });
  } else if (a === 'reset') {
    st.page = M.resetBlocks(st.page, s, sel);
  } else if (a === 'open') {
    el0.setAttribute(scr() === 'phone' ? 'data-ed-ph' : 'data-ed-open', openNow(id0) ? '0' : '1');
  } else if (a === 'img' || a === 'aud') {
    pick(a === 'aud' ? 'audio/*' : 'image/*', function (file) {
      (a === 'aud' ? readURL : shrink)(file, function (url) {
        var im = a === 'img' && el0.querySelector('img');
        if (im) im.setAttribute('src', url); // keep the link and caption around it (flyers)
        else el0.innerHTML = a === 'aud' ? playerInner(url, file.name.replace(/\.[^.]+$/, '')) : '<img src="' + url + '" alt="">';
        st.text[id0] = el0.innerHTML; // the file's own block: its new inside is a text edit
        sel = [id0]; emit('text'); emit('model'); emit('select');
      });
    });
    return;
  } else if (a === 'dup') {
    var n = el0.cloneNode(true);
    n.setAttribute('data-b', uniq(id0 + '-copy'));
    [].forEach.call(n.querySelectorAll('[contenteditable],[spellcheck]'), function (x) { x.removeAttribute('contenteditable'); x.removeAttribute('spellcheck'); });
    el0.after(n);
    if (st.text[id0] != null) st.text[idOf(n)] = st.text[id0];
    sel = [idOf(n)]; emit('model'); emit('select'); return;
  } else if (a === 'del') {
    var ids = sel.slice(); sel = [];
    ids.forEach(function (i) { var e = byId(i); if (e) e.remove(); dropId(i); });
    emit('model'); emit('select'); return;
  } else return;
  emit('model');
}
ov.addEventListener('click', function (e) {
  var t = e.target.closest ? e.target : null, k = t && t.closest('#sof-am [data-k]');
  if (t && t.closest('#sof-ad')) {
    var id = t.closest('#sof-ad').getAttribute('data-for'); addFor = addFor === id ? null : id;
    if (addFor && SH && SH.closeCards) SH.closeCards(); // one menu at a time: the shell's card would sit over this one on phone
    draw();
  }
  else if (k) { var el = byId(k.parentNode.getAttribute('data-for')); if (el) insertBelow(k.getAttribute('data-k'), el); }
});
function guides(xs, ys) {
  gd.textContent = '';
  var H = d.documentElement.scrollHeight, W = d.documentElement.clientWidth;
  xs.forEach(function (x) { var g = d.createElement('i'); g.className = 'g'; g.style.cssText = 'left:' + x + 'px;top:0;width:1px;height:' + H + 'px'; gd.appendChild(g); });
  ys.forEach(function (y) { var g = d.createElement('i'); g.className = 'g'; g.style.cssText = 'top:' + y + 'px;left:0;height:1px;width:' + W + 'px'; gd.appendChild(g); });
}

/* ---- drag and resize ---- */
function begin(e, el, resize) {
  var ids = resize ? [idOf(el)] : sel.slice(), s = scr();
  var members = ids.map(function (id) {
    var n = byId(id), en = entry(id), c = content(n.parentElement), r = docRect(n);
    return { id: id, x0: en.x || 0, y0: en.y || 0, w0: en.w == null ? null : en.w, eff: (r.r - r.l) / c.w * 100, rect: r, col: c };
  });
  var others = blocks().filter(function (b) { return ids.indexOf(idOf(b)) < 0 && getComputedStyle(b).display !== 'none'; }).map(docRect);
  drag = {
    pid: e.pointerId, x: e.clientX, y: e.clientY, resize: resize, moved: false, s: s, members: members, others: others,
    start: clone(st.page), docH: d.documentElement.scrollHeight, u: union(members.map(function (m) { return m.rect; }))
  };
}
function threshold() { return 6 / zoom(); }
function targets(m0) {
  var c = m0.col, wl = { l: c.l, r: c.r };
  return SN.targets(drag.others, d.documentElement.clientWidth, wl);
}
function dragMove(e) {
  var dx = e.clientX - drag.x, dy = e.clientY - drag.y, m0 = drag.members[0], gx = [], gy = [], T = threshold();
  if (drag.resize) {
    var nw = m0.rect.r - m0.rect.l + dx;
    if (!e.altKey) {
      var s = SN.snapResize({ r: m0.rect.l + nw }, targets(m0), T);
      if (s.gx != null) { nw += s.dw; gx.push(s.gx); }
    }
    var wp = nw / m0.col.w * 100, hi = Math.min(100, 100 - Math.max(m0.x0, 0));
    wp = Math.max(MIN_W, Math.min(wp, hi));
    st.page = M.setBox(drag.start, drag.s, m0.id, { w: wp });
  } else {
    var u = drag.u;
    if (!e.altKey) {
      var sn = SN.snapMove({ l: u.l + dx, t: u.t + dy, r: u.r + dx, b: u.b + dy }, targets(m0), T);
      dx += sn.dx; dy += sn.dy;
      if (sn.gx != null) gx.push(sn.gx);
      if (sn.gy != null) gy.push(sn.gy);
    }
    // keep every block inside its column (as % so it holds at any page width) and KEEP px inside the page
    var xlo = -Infinity, xhi = Infinity, ylo = -Infinity, yhi = Infinity;
    drag.members.forEach(function (m) {
      xlo = Math.max(xlo, -m.x0 * m.col.w / 100); xhi = Math.min(xhi, (100 - MIN_W - m.x0) * m.col.w / 100);
      ylo = Math.max(ylo, -m.rect.t); yhi = Math.min(yhi, drag.docH - KEEP - m.rect.t);
    });
    dx = Math.max(Math.min(xlo, 0), Math.min(dx, Math.max(xhi, 0)));
    dy = Math.max(Math.min(ylo, 0), Math.min(dy, Math.max(yhi, 0)));
    var page = drag.start;
    drag.members.forEach(function (m) {
      var x = m.x0 + dx / m.col.w * 100, box = { x: x, y: m.y0 + dy };
      if (x + (m.w0 == null ? m.eff : m.w0) > 100) box.w = Math.max(MIN_W, 100 - x); else box.w = m.w0;
      page = M.setBox(page, drag.s, m.id, box);
    });
    st.page = page;
  }
  render(); guides(gx, gy);
}
function endDrag(commit) {
  var dg = drag; drag = null; guides([], []);
  if (!dg) return;
  if (dg.moved && commit) {
    blockClick = true; setTimeout(function () { blockClick = false; }, 0);
    emit('model');
  } else if (dg.moved) { st.page = dg.start; render(); }
  draw();
}

/* ---- marquee ---- */
function marqueeUp() {
  var m = mq; mq = null;
  if (!m) return;
  if (m.box) {
    var r = m.r, hit = blocks().filter(function (el) {
      if (getComputedStyle(el).display === 'none') return false;
      var q = docRect(el); return q.l < r.r && q.r > r.l && q.t < r.b && q.b > r.t;
    }).map(idOf);
    m.box.remove();
    select(m.add ? sel.concat(hit.filter(function (i) { return sel.indexOf(i) < 0; })) : hit);
  } else if (sel.length) select([]);
}

/* ---- pointer events ---- */
d.addEventListener('pointerdown', function (e) {
  if (e.pointerType === 'touch') {
    touches[e.pointerId] = 1; nTouch = Object.keys(touches).length;
    if (nTouch > 1) { endDrag(false); mq = null; return; }
  }
  if (pv) return; // Preview: the page's own listeners (the site's label, dropdowns) get the touch untouched
  if (nTouch > 1 || (e.pointerType === 'mouse' && e.button !== 0)) return;
  if (e.target.closest && e.target.closest('#sof-ad,#sof-am')) return;
  if (addFor) { addFor = null; draw(); }
  var ed = window.SOFframe.editing && window.SOFframe.editing(), ee = ed && byId(ed);
  if (ee && ee.contains(e.target)) return; // text editing: native caret and selection, no drag
  var rz = e.target.closest && e.target.closest('#sof-ov .rz'), el = rz ? byId(sel[0]) : blockOf(e.target);
  if (!el) {
    if (e.target.closest && e.target.closest('header,.hd,.navigation')) return;
    if (e.pointerType === 'mouse') { mq = { x: e.pageX, y: e.pageY, add: e.shiftKey || e.metaKey, box: null }; e.preventDefault(); }
    else if (sel.length) select([]);
    return;
  }
  var id = idOf(el);
  if (e.shiftKey || e.metaKey) {
    var cur = sel.slice(), g = M.groupOf(st.page, id) || [id];
    if (cur.indexOf(id) >= 0) cur = cur.filter(function (i) { return g.indexOf(i) < 0; });
    else cur = cur.concat(g);
    select(cur); e.preventDefault(); return;
  }
  if (sel.indexOf(id) < 0) select([id]);
  begin(e, el, !!rz);
  // a plain tap on a dropdown title must still toggle it natively
  if (!(e.target.closest && e.target.closest('summary'))) e.preventDefault();
}, true);

d.addEventListener('pointermove', function (e) {
  if (mq) {
    var x0 = Math.min(mq.x, e.pageX), y0 = Math.min(mq.y, e.pageY), w = Math.abs(e.pageX - mq.x), h = Math.abs(e.pageY - mq.y);
    if (!mq.box) { if (w + h < STEP) return; mq.box = d.createElement('i'); mq.box.className = 'mq'; ov.appendChild(mq.box); }
    mq.box.style.cssText = 'left:' + x0 + 'px;top:' + y0 + 'px;width:' + w + 'px;height:' + h + 'px';
    mq.r = { l: x0, t: y0, r: x0 + w, b: y0 + h };
    return;
  }
  if (!drag || e.pointerId !== drag.pid) return;
  if (!drag.moved) {
    if ((Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y)) * zoom() < STEP) return;
    drag.moved = true;
    try { d.documentElement.setPointerCapture(e.pointerId); } catch (x) { /* synthetic pointer */ }
  }
  dragMove(e);
}, true);

function pointerEnd(e) {
  if (e.pointerType === 'touch') { delete touches[e.pointerId]; nTouch = Object.keys(touches).length; }
  if (mq) { if (e.type === 'pointercancel') { if (mq.box) mq.box.remove(); mq = null; } else marqueeUp(); return; }
  if (drag && e.pointerId === drag.pid) endDrag(e.type === 'pointerup');
}
/* desktop hover: the + follows the block under the mouse and waits a moment when the mouse leaves, so it can be reached */
d.addEventListener('pointermove', function (e) {
  if (pv || e.pointerType !== 'mouse' || drag || mq || (SH && SH.visible && SH.visible())) return;
  if (window.SOFframe.editing && window.SOFframe.editing()) return;
  var t = e.target, el = t && t.closest && !t.closest('#sof-ov') ? blockOf(t) : null;
  if (t && t.closest && t.closest('#sof-ov')) { clearTimeout(hovT); return; }
  clearTimeout(hovT);
  if (el && inInfo(el)) setHover(idOf(el)); else hovT = setTimeout(function () { setHover(null); }, 300);
}, true);
d.addEventListener('pointerup', pointerEnd, true);
d.addEventListener('pointercancel', pointerEnd, true);

d.addEventListener('click', function (e) {
  if (e.target.closest && e.target.closest('#sof-ov')) return;
  var link = e.target.closest && e.target.closest('a');
  if (blockClick || link || (e.target.closest && e.target.closest('form'))) e.preventDefault();
  // the page's own link handlers (site.js page transitions, popups) must never run in the editor: they would leave it
  if (blockClick || link) e.stopPropagation();
}, true);
// the form never sends from the editor (not while editing, not in Preview): the site's own submit handler does not run either
d.addEventListener('submit', function (e) { e.preventDefault(); e.stopPropagation(); }, true);

/* ---- zoom forwarding: gestures over the frame never reach the shell ---- */
d.addEventListener('wheel', function (e) {
  if (!(e.ctrlKey || e.metaKey) || !SH) return;
  e.preventDefault(); SH.wheel(e.deltaY, e.clientX, e.clientY);
}, { passive: false });
/* Finger spread in SCREEN px. clientX/Y are frame px (screen / zoom) and lag the shell's zoom by a frame,
   so zoom-dependent maths on them feeds back; screenX/Y are untouched by the iframe's scale transform. */
function dist(t) { return Math.hypot(t[0].screenX - t[1].screenX, t[0].screenY - t[1].screenY); }
d.addEventListener('touchstart', function (e) {
  if (e.touches.length === 2) { endDrag(false); pinch = { d: dist(e.touches) || 1, z: zoom() }; }
}, { passive: true });
d.addEventListener('touchmove', function (e) {
  if (!pinch || e.touches.length !== 2 || !SH) return;
  var t = e.touches;
  if (e.cancelable) e.preventDefault();
  SH.pinch(pinch.z * dist(t) / pinch.d, (t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2);
}, { passive: false });
d.addEventListener('touchend', function (e) { if (e.touches.length < 2) pinch = null; }, { passive: true });
d.addEventListener('keydown', function (e) {
  var k = e.key;
  if ((e.ctrlKey || e.metaKey) && ['=', '+', '-', '0'].indexOf(k) >= 0 && SH) { e.preventDefault(); SH.key(k === '+' ? '=' : k); return; }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (k || '').toLowerCase() === 's' && SH && SH.save) { e.preventDefault(); SH.save(); return; }
  if (pv) { if (k === 'Escape' && SH && SH.setPreview) SH.setPreview(false); return; }
  if (k === 'Escape' && addFor) { addFor = null; draw(); } else if (k === 'Escape' && sel.length) select([]);
});

addEventListener('resize', schedule);
d.addEventListener('toggle', schedule, true);
if (window.ResizeObserver) new ResizeObserver(schedule).observe(d.body);

/* ---- structure and text back into the DOM (Undo, Redo, draft restore) ---- */
orig = blocks().map(idOf);
blocks().forEach(function (e) { origOuter[idOf(e)] = ST.cleanOuter(e); origInner[idOf(e)] = ST.cleanInner(e); });
origTip = ST.tipsOf(d);
function innerOf(html) { var t = d.createElement('template'); t.innerHTML = html; return t.content.firstElementChild ? ST.cleanInner(t.content.firstElementChild) : ''; }
function restoreDom(s) {
  var mine = blocks().map(idOf).filter(function (i) { return orig.indexOf(i) < 0; }); // created in this editor session
  ST.apply(d, s, origOuter, mine);
  blocks().forEach(function (e) {
    var id = idOf(e), want = st.text[id];
    if (want == null) want = s.added && s.added[id] != null ? innerOf(s.added[id]) : origInner[id];
    if (want != null && ST.cleanInner(e) !== want) e.innerHTML = want;
  });
  ST.setTips(d, s.tip || {}, origTip); // after the blocks' insides are back: a label changed since the start goes back to the file's, unless the snapshot has it
}

/* ---- Preview: the page as a visitor sees it. Selection, handles, markers and the editing styles are off, so the site's own listeners (the label that
   follows the pointer, dropdowns, hover looks) work; links and the form still go nowhere (the click and submit handlers above). ---- */
var pvSnap = null;
function preview(on) {
  on = !!on; if (on === pv) return;
  if (on) {
    // what a visitor does here (open a dropdown, play a mini player) is not an edit: remember each block to put it back on leaving
    if (window.SOFframe.endEdit) window.SOFframe.endEdit();
    endDrag(false); mq = null; addFor = null; hov = null; clearTimeout(hovT); flashEl = null;
    if (sel.length) select([]);
    // snapshot only after typing has ended, so its contenteditable marks are not put back on leaving
    pvSnap = blocks().map(function (e) { return { e: e, open: e.hasAttribute('open'), html: e.innerHTML }; });
    pv = true; edit.disabled = true; ov.style.display = gd.style.display = 'none'; draw();
  } else {
    [].forEach.call(d.querySelectorAll('audio,video'), function (m) { try { m.pause(); } catch (x) { /* nothing playing */ } });
    (pvSnap || []).forEach(function (b) {
      if (b.e.tagName === 'DETAILS') { b.e._a && b.e._a.forEach(function (a) { a.cancel(); }); b.e._s = null; } // the site's dropdown animation state
      if (b.e.tagName === 'DETAILS' && b.e.hasAttribute('open') !== b.open) { if (b.open) b.e.setAttribute('open', ''); else b.e.removeAttribute('open'); }
      if (b.e.innerHTML !== b.html) b.e.innerHTML = b.html; // nested dropdowns, a mini player's progress, the listen preview: back to how they were
    });
    pvSnap = null;
    var tp = d.getElementById('tip'); if (tp) tp.className = '';
    pv = false; edit.disabled = false; ov.style.display = gd.style.display = ''; draw();
  }
}

/* After a successful publish the file on main is what the page now is: new blocks become the file's own, so a later Delete removes them. */
function rebase() {
  orig = blocks().map(idOf); origOuter = {}; origInner = {};
  blocks().forEach(function (e) { origOuter[idOf(e)] = ST.cleanOuter(e); origInner[idOf(e)] = ST.cleanInner(e); });
  origTip = ST.tipsOf(d);
}

window.SOFframe = {
  rebase: rebase,
  /* page, site, text (innerHTML of edited blocks) and struct (see lib/struct.js: block order, added blocks, open-by-default) */
  state: function () { var o = clone(st); o.struct = ST.capture(d, orig, origTip); return o; },
  load: function (s) {
    s = s || {};
    if (window.SOFframe.endEdit) window.SOFframe.endEdit();
    st = { page: clone(s.page && s.page.v ? s.page : M.emptyPage()), site: clone(s.site && s.site.v ? s.site : M.emptySite()), text: clone(s.text || {}) };
    ['desktop', 'phone', 'fmt'].forEach(function (k) { st.page[k] = st.page[k] || {}; });
    st.page.groups = st.page.groups || [];
    st.site.styles = st.site.styles || {}; st.site.styles.desktop = st.site.styles.desktop || {}; st.site.styles.phone = st.site.styles.phone || {};
    st.site.ix = st.site.ix || {};
    if (s.struct) restoreDom(s.struct);
    sel = []; hov = null; addFor = null; render(); dispatchEvent(new Event('resize')); emit('select');
    if (SH && SH.changed) SH.changed();
  },
  select: select,
  blockState: blockState,
  act: act,
  insert: insertKind,
  preview: preview, previewing: function () { return pv; },
  tips: function () { return tipEls().map(function (t, n) { return { n: n, label: labelOf(t), text: t.getAttribute('data-tip') }; }); },
  tipSet: function (n, v, live) { var t = tipEls()[n]; return t ? setTipEl(t, v, live) : false; },
  tipGo: function (n) {
    var t = tipEls()[n]; if (!t) return;
    var dt = t.closest('details'); if (dt && !dt.open && t !== dt && !t.closest('summary')) dt.open = true;
    t.scrollIntoView({ block: 'center' });
    if (SH && SH.reveal) { var u = docRect(t); SH.reveal({ l: u.l - scrollX, r: u.r - scrollX, t: u.t - scrollY, b: u.b - scrollY }); } // phone: out from under the sheet
    flash(t);
  },
  setListen: setListen,
  setTip: function (id, v, live) { var e = byId(id); return e ? setTipEl(e, v, live) : false; },
  closeAdd: function () { if (addFor) { addFor = null; draw(); } },
  selected: function () { return sel.slice(); },
  group: group,
  ungroup: ungroup,
  onChange: function (fn) { listeners.push(fn); },
  blocks: function () { return blocks().map(idOf); },
  render: render,
  redraw: draw, revealSel: function () { revealSel(); draw(); },
  dragging: function () { return !!(drag && drag.moved); },
  ui: {
    ov: ov, byId: byId, kindOf: kindOf, docRect: docRect, zoom: zoom, btn: btn, fmtOf: fmtOf, place: placeTb, blockOf: blockOf, host: SH,
    setFmt: function (ids, patch) { st.page = M.setFmt(st.page, ids, patch); emit('model'); },
    setText: function (id, html) { st.text[id] = html; emit('text'); }
  },
  setStyle: function (key, px) { st.site = M.setStyle(st.site, scr(), key, px); emit('model'); },
  setMargin: function (key, px) { st.site = M.setMargin(st.site, scr(), key, px); emit('model'); },
  setIx: function (patch, live) { st.site = M.setIx(st.site, patch); emit('model', live); },
  setEn: function (id, v, live) { st.page = M.setEn(st.page, id, v); emit('model', live); },
  label: blockLabel,
  replay: function () {
    [].forEach.call(d.querySelectorAll('#info .wrap,#book h1,.qf,[data-b]'), function (x) { x.style.animationName = 'none'; void x.offsetWidth; x.style.animationName = ''; });
  }
};
render();
})();
