/* Inspector, Page mode (nothing selected): the site-wide design, in five sections: Type, Info labels, Hover, Entrance, Margins.
   The Info labels section edits the page's labels (data-tip) through SOFframe.tipSet.
   Everything else here edits the design model through SOFframe (setStyle, setIx, setEn, setMargin), so each change is one history step
   and reaches the published design files exactly as the old Styles card's did. Loads after shell.js and insp.js. */
(function () {
'use strict';
var S = window.SOFshell, I = window.SOFinsp, M = window.SOF && window.SOF.model;
if (!S || !I || !M || !window.SOFinfo) return;
var $ = function (q) { return document.querySelector(q); };
var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
var frameApi = S.frameApi;
var esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
var KEYS = [['heading', 'Heading'], ['sub', 'Subheading'], ['body', 'Body']];
var DEF = { heading: 29, sub: 16, body: 16 };
var MG = [['top', 'Top', 4], ['side', 'Sides', 4], ['width', 'Text width', 20]];
var HOVER = [['fill', 'Fill'], ['underline', 'Line'], ['none', 'None']]; // glow stays in the model (older pages) but is not offered
var fillR = function (r) { r.style.setProperty('--f', ((r.value - r.min) / (r.max - r.min) * 100) + '%'); };
var commit = function () { var f = frameApi(); if (f && f.history) f.history.commit(); };

function stepper(attr, key, label, less, more) {
  return '<div class="row" ' + attr + '="' + key + '"><span class="lb">' + label + '</span><div class="stp"><button type="button" data-a="dn" aria-label="' + less + ' ' + label + '">−</button><output></output><button type="button" data-a="up" aria-label="' + more + ' ' + label + '">+</button></div></div>';
}

/* ---- Type ---- */
function buildType(el) {
  el.innerHTML = KEYS.map(function (k) { return stepper('data-style', k[0], k[1], 'Smaller', 'Bigger'); }).join('');
  el.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-a]'), f = frameApi(); if (!b || !f) return;
    var key = b.closest('[data-style]').getAttribute('data-style'), cur = ((f.state().site.styles[S.screen] || {})[key]) || DEF[key];
    f.setStyle(key, clamp(cur + (b.getAttribute('data-a') === 'up' ? 1 : -1), 8, 120));
  });
}
function drawType(el, site) {
  var st = site.styles[S.screen] || {};
  KEYS.forEach(function (k) {
    var o = el.querySelector('[data-style="' + k[0] + '"] output'), v = st[k[0]] || DEF[k[0]];
    o.textContent = v + 'px'; o.classList.toggle('ov', v !== DEF[k[0]]);
  });
}

/* ---- Hover ---- */
function buildHover(el) {
  el.innerHTML = '<div class="sg">' + HOVER.map(function (h) {
    return '<button type="button" data-hover="' + h[0] + '" aria-pressed="false"><span class="sw ' + (h[0] === 'underline' ? 'line' : h[0]) + '">Aa</span>' + h[1] + '</button>';
  }).join('') + '</div><div class="rng" style="margin-top:12px"><label for="ixMs">Speed</label><input type="range" id="ixMs" min="0" max="600" step="10"><output id="ixMsO"></output></div>';
  el.querySelector('.sg').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-hover]'), f = frameApi(); if (b && f) f.setIx({ hover: b.getAttribute('data-hover') });
  });
  slider('#ixMs', 'hoverMs');
}
function drawHover(el, site) {
  var ix = site.ix || {}, h = ix.hover || 'fill';
  if (h === 'glow') h = 'fill'; // no glow button: show Fill pressed, the model stays until a button is picked
  [].forEach.call(el.querySelectorAll('[data-hover]'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-hover') === h)); });
  var r = $('#ixMs'); r.value = ix.hoverMs == null ? 90 : ix.hoverMs; $('#ixMsO').textContent = r.value + 'ms'; fillR(r);
}
function slider(id, key) { // live while dragging; its release ('change') is the history step
  $(id).addEventListener('input', function (e) { var f = frameApi(), p = {}; p[key] = Number(e.target.value); if (f) f.setIx(p, true); });
  $(id).addEventListener('change', commit);
}

/* ---- Entrance: curve, fade-in, timeline ---- */
/* The timeline also sits in the Block panel's Entrance section (S.timeline), with the selection's bars lit: only one panel shows at a time */
var TL_HTML = '<div class="tlx" id="tlx"></div><div class="tlv" id="tlv">Drag a bar to delay a block, drag its end to change how long it takes. Shift+click names or bars to move several together. Double-click a bar to remove it.</div>';
var BZ_X = function (v) { return 20 + v * 110; }, BZ_Y = function (v) { return 130 - v * 110; };
function bezNow() {
  var f = frameApi(), ix = (f && f.state().site.ix) || {};
  if (M.bezOf(ix.bez)) return ix.bez.slice();
  var m = /cubic-bezier\(([^)]+)\)/.exec(M.EASE[ix.ease || 'smooth'] || ''); return m ? m[1].split(',').map(Number) : [0, 0, 1, 1];
}
function buildEntrance(el) {
  el.innerHTML = '<div class="bzw"><svg id="bz" viewBox="0 -10 150 160" aria-label="Easing curve: drag the two handles">' +
    '<path class="gr" d="M20 20H130M20 75H130M75 20V130"/><path class="ax" d="M20 130H130M20 20V130"/><line class="hl" id="bzl1"/><line class="hl" id="bzl2"/><path class="cv" id="bzp"/>' +
    '<circle class="e" cx="' + BZ_X(0) + '" cy="' + BZ_Y(0) + '" r="3"/><circle class="e" cx="' + BZ_X(1) + '" cy="' + BZ_Y(1) + '" r="3"/><circle data-h="0" r="7"/><circle data-h="1" r="7"/></svg>' +
    '<div class="bzn">' + ['x1', 'y1', 'x2', 'y2'].map(function (n, k) { return '<label>' + n + '<input class="num" id="bz' + k + '" type="number" step="0.01" ' + (k % 2 ? 'min="-1" max="2"' : 'min="0" max="1"') + '></label>'; }).join('') +
    '<button type="button" class="chip w" id="anReplay" style="grid-column:1/3" aria-label="Replay fade-in">↻ Play</button></div></div>' +
    '<div class="rng" style="margin-top:12px"><label for="anFade">Fade-in</label><input type="range" id="anFade" min="0" max="1500" step="50"><output id="anFadeO"></output></div>' +
    TL_HTML;
  bzWire(); tlWire(el);
  slider('#anFade', 'fadeMs');
  $('#anFade').addEventListener('change', function () { var f = frameApi(); if (f) f.replay(); });
  $('#anReplay').onclick = playHead;
}
function bzDraw(b) { // moves the parts, never rebuilds them: the handle being dragged stays the same element
  var X = BZ_X, Y = BZ_Y, q = $('#bz'), at = function (n, a) { Object.keys(a).forEach(function (k) { n.setAttribute(k, a[k]); }); };
  at(q.querySelector('#bzp'), { d: 'M' + X(0) + ' ' + Y(0) + 'C' + X(b[0]) + ' ' + Y(b[1]) + ' ' + X(b[2]) + ' ' + Y(b[3]) + ' ' + X(1) + ' ' + Y(1) });
  var c = q.querySelectorAll('circle[data-h]');
  at(c[0], { cx: X(b[0]), cy: Y(b[1]) }); at(c[1], { cx: X(b[2]), cy: Y(b[3]) });
  at(q.querySelector('#bzl1'), { x1: X(0), y1: Y(0), x2: X(b[0]), y2: Y(b[1]) }); at(q.querySelector('#bzl2'), { x1: X(1), y1: Y(1), x2: X(b[2]), y2: Y(b[3]) });
  b.forEach(function (v, k) { var f = $('#bz' + k); if (document.activeElement !== f) f.value = +v.toFixed(2); });
}
function bzSet(b, live) { var f = frameApi(); if (!f) return; f.setIx({ bez: b.map(function (v) { return Math.round(v * 100) / 100; }) }, live); bzDraw(b); }
function bzWire() {
  var svg = $('#bz');
  svg.addEventListener('pointerdown', function (e) {
    var c = e.target.closest('circle[data-h]'); if (!c) return; e.preventDefault();
    var h = +c.getAttribute('data-h'), b = bezNow();
    try { svg.setPointerCapture(e.pointerId); } catch (_) { /* synthetic pointer */ } // on the svg, which is never rebuilt: the drag keeps its pointer
    var mv = function (ev) {
      var p = svg.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY; var q = p.matrixTransform(svg.getScreenCTM().inverse());
      b[h * 2] = clamp((q.x - 20) / 110, 0, 1); b[h * 2 + 1] = clamp((130 - q.y) / 110, -0.5, 1.5); bzSet(b, true);
    };
    var up = function () {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      try { svg.releasePointerCapture(e.pointerId); } catch (_) { /* already released */ }
      commit(); playHead();
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
  [0, 1, 2, 3].forEach(function (k) {
    $('#bz' + k).addEventListener('change', function () {
      var b = [0, 1, 2, 3].map(function (j) { return +$('#bz' + j).value || 0; }); b[0] = clamp(b[0], 0, 1); b[2] = clamp(b[2], 0, 1); bzSet(b); playHead();
    });
  });
}
var tlScale = 2000;
function tlDraw() {
  var f = frameApi(), tlx = $('#tlx'); if (!f || !tlx) return;
  var st = f.state(), en = st.page.en || {}, ids = f.blocks(), fade = (st.site.ix || {}).fadeMs == null ? 200 : st.site.ix.fadeMs;
  var end = 2000; ids.forEach(function (id) { var e = en[id]; if (e) end = Math.max(end, e.d + e.t + 300); }); tlScale = Math.ceil(end / 500) * 500;
  var pct = function (v) { return (v / tlScale * 100).toFixed(3) + '%'; }, tk = []; for (var t = 0; t <= tlScale; t += 500) tk.push('<span style="left:' + pct(t) + '">' + t / 1000 + 's</span>');
  var on = f.selected();
  tlx.style.setProperty('--tick', (500 / tlScale * 100).toFixed(3) + '%');
  tlx.innerHTML = '<div class="rw rul"><span></span><div class="tk">' + tk.join('') + '</div></div>' + ids.map(function (id) {
    var e = en[id], v = e || { d: 0, t: fade };
    return '<div class="rw' + (on.indexOf(id) >= 0 ? ' on' : '') + '" data-id="' + id + '"><button type="button" class="tn" title="' + id + '">' + esc(f.label(id)) + '</button><div class="tk"><i class="bar' + (e ? '' : ' gh') + '" style="left:' + pct(v.d) + ';width:' + pct(v.t) + '"><b class="e"></b></i></div></div>';
  }).join('') + '<div class="phw"><i class="ph" id="ph"></i></div>';
}
function tlWire(root) { // root: the section being built (it may not be in the page yet)
  var tlx = (root && root.querySelector('#tlx')) || $('#tlx'), moved = false;
  /* a name or a bar: a tap selects that block; Shift (or Cmd/Ctrl) + tap adds it to the selection or takes it out, so bars drag as a group */
  tlx.addEventListener('click', function (e) {
    var hit = e.target.closest('.tn,.bar'), f = frameApi(), add = e.shiftKey || e.metaKey || e.ctrlKey; if (!hit || !f || moved) return;
    if (!add && !hit.classList.contains('tn')) return; // a plain tap on a bar leaves the selection alone (a double-tap removes the bar)
    var id = hit.closest('.rw').getAttribute('data-id'), cur = f.selected();
    if (add) f.select(cur.indexOf(id) >= 0 ? cur.filter(function (x) { return x !== id; }) : cur.concat([id]));
    else f.select([id]);
    tlDraw();
  });
  tlx.addEventListener('dblclick', function (e) { var b = e.target.closest('.bar'), f = frameApi(); if (b && f) { f.setEn(b.closest('.rw').getAttribute('data-id'), null); tlDraw(); } });
  tlx.addEventListener('pointerdown', function (e) {
    var bar = e.target.closest('.bar'), f = frameApi(); if (!bar || !f) return; e.preventDefault();
    var held = false; moved = false; // captured on the first move, so a plain tap or double-tap still reaches the bar
    var row = bar.closest('.rw'), id = row.getAttribute('data-id'), Wd = bar.parentNode.getBoundingClientRect().width, endH = e.target.classList.contains('e');
    var st = f.state(), fade = (st.site.ix || {}).fadeMs == null ? 200 : st.site.ix.fadeMs, x0 = e.clientX, sel = f.selected();
    var group = sel.length > 1 && sel.indexOf(id) >= 0 ? sel : [id]; // a bar of the selection moves every selected bar with it
    var r0 = {}; group.forEach(function (g) { r0[g] = (st.page.en || {})[g] || { d: 0, t: fade }; });
    var mv = function (ev) {
      if (Math.abs(ev.clientX - x0) < 3 && !held) return;
      if (!held) { held = true; moved = true; try { tlx.setPointerCapture(e.pointerId); } catch (_) { /* synthetic pointer */ } } // on the timeline, not the bar: every change redraws the bars
      var dm = Math.round((ev.clientX - x0) / Wd * tlScale / 10) * 10;
      group.forEach(function (g) {
        var a = r0[g], v = endH ? { d: a.d, t: Math.max(50, a.t + dm) } : { d: Math.max(0, a.d + dm), t: a.t };
        f.setEn(g, v, true);
      });
      var a = (f.state().page.en || {})[id];
      $('#tlv').textContent = (group.length > 1 ? group.length + ' blocks' : f.label(id)) + ': ' + (endH ? 'last ' + a.t + 'ms' : 'start at ' + a.d + 'ms') + (group.length > 1 ? ' (' + f.label(id) + ')' : '');
    };
    var up = function () {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      if (held) { try { tlx.releasePointerCapture(e.pointerId); } catch (_) { /* already released */ } commit(); playHead(); }
      setTimeout(function () { moved = false; }, 0);
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
}
function playHead() {
  var f = frameApi(); if (f) f.replay(); var ph = $('#ph'); if (!ph) return;
  ph.style.transition = 'none'; ph.style.left = '0'; ph.style.opacity = '1'; void ph.offsetWidth;
  ph.style.transition = 'left ' + tlScale + 'ms linear'; ph.style.left = '100%';
  clearTimeout(playHead.t); playHead.t = setTimeout(function () { ph.style.opacity = '0'; }, tlScale + 200);
}
function drawEntrance(el, site) {
  bzDraw(bezNow()); tlDraw();
  var r = $('#anFade'); r.value = (site.ix || {}).fadeMs == null ? 200 : site.ix.fadeMs; $('#anFadeO').textContent = r.value + 'ms'; fillR(r);
}

/* ---- Margins ---- */
function buildMargins(el) {
  el.innerHTML = MG.map(function (k) { return stepper('data-mg', k[0], k[1], 'Less', 'More'); }).join('') +
    '<div class="btnrow"><button type="button" class="chip w ghost" id="mgReset">Reset margins on this screen</button></div>';
  el.addEventListener('click', function (e) {
    var f = frameApi(); if (!f) return;
    if (e.target.id === 'mgReset') { MG.forEach(function (k) { f.setMargin(k[0], null); }); return; }
    var b = e.target.closest('button[data-a]'); if (!b) return;
    var key = b.closest('[data-mg]').getAttribute('data-mg'), step = MG.filter(function (k) { return k[2] && k[0] === key; })[0][2];
    f.setMargin(key, M.marginOf(f.state().site, S.screen, key) + (b.getAttribute('data-a') === 'up' ? step : -step));
  });
}
function drawMargins(el, site) {
  MG.forEach(function (k) { el.querySelector('[data-mg="' + k[0] + '"] output').textContent = M.marginOf(site, S.screen, k[0]) + 'px'; });
  el.querySelector('[data-mg="width"]').hidden = S.screen === 'phone'; // the phone column is narrower than any width limit
}

/* ---- Info labels: every label on the page (a block's, a word's, the form's button), click one to edit it here ---- */
var openTip = -1;
var TIP_X = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
var TIP_GO = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>';
function buildTips(el) {
  el.innerHTML = '<div data-r="list"></div><p class="note">Same as the submit button: follows the pointer on hover, <b>tap to show, tap again to hide</b> on phone.</p>';
  el.addEventListener('click', function (e) {
    var f = frameApi(); if (!f) return;
    var o = e.target.closest('[data-tipo]'), g = e.target.closest('[data-tipgo]'), x = e.target.closest('[data-tipdel]');
    if (o) { var n = +o.getAttribute('data-tipo'); openTip = openTip === n ? -1 : n; drawTips(el, true); if (openTip >= 0) { f.tipGo(openTip); var ta = el.querySelector('textarea'); if (ta) ta.focus(); } }
    else if (g) f.tipGo(+g.getAttribute('data-tipgo'));
    else if (x) { f.tipSet(+x.getAttribute('data-tipdel'), ''); if (f.history) f.history.commit(); openTip = -1; drawTips(el, true); }
  });
  el.addEventListener('input', function (e) { // live: the field's text is the label (an empty field changes nothing: Remove is its own button)
    var f = frameApi(); if (!f || !e.target.matches('textarea') || openTip < 0) return;
    var v = e.target.value; if (v.trim()) f.tipSet(openTip, v, true);
  });
  el.addEventListener('change', function (e) { var f = frameApi(); if (f && f.history && e.target.matches('textarea')) f.history.commit(); });
}
function drawTips(el, force) {
  var f = S.ready && frameApi(), list = el.querySelector('[data-r=list]'); if (!f || !list) return;
  var tips = f.tips(), h = el.parentNode.querySelector('h3 .x');
  if (h) h.textContent = tips.length + ' on page';
  if (openTip >= tips.length) openTip = -1;
  if (!force && list.contains(document.activeElement)) { // typing in the open label: only its heading and preview follow
    var li = list.querySelector('li.open'), t = tips[openTip];
    if (li && t) { li.querySelector('em').textContent = t.text; li.querySelector('.lab').textContent = t.text; }
    return;
  }
  list.textContent = '';
  if (!tips.length) {
    var em = document.createElement('div'); em.className = 'empty'; em.textContent = 'No labels yet. Select a block, or highlight words while typing, then add one.';
    list.appendChild(em); return;
  }
  var ul = document.createElement('ul'); ul.className = 'tl'; list.appendChild(ul);
  tips.forEach(function (t) {
    var li = document.createElement('li'); li.className = openTip === t.n ? 'open' : '';
    li.innerHTML = '<button type="button" class="hd" data-tipo="' + t.n + '" aria-expanded="' + (openTip === t.n) + '"><i></i><span><b></b><em></em></span></button>';
    li.querySelector('b').textContent = t.label; li.querySelector('em').textContent = t.text;
    if (openTip === t.n) {
      var ed = document.createElement('div'); ed.className = 'ed'; li.appendChild(ed);
      var bx = window.SOFinfo.box(ed, 'Label text', 'Info label text for ' + t.label); bx.set(t.text);
      ed.insertAdjacentHTML('beforeend', '<div class="btnrow"><button type="button" class="chip w" data-tipgo="' + t.n + '">' + TIP_GO + 'Show on page</button>' +
        '<button type="button" class="chip dang" data-tipdel="' + t.n + '" aria-label="Remove label">' + TIP_X + '</button></div>');
    }
    ul.appendChild(li);
  });
}

var siteNow = function () { var f = frameApi(); return f && S.ready ? f.state().site : null; };
function sec(id, title, note, build, draw) {
  return { id: id, title: title, note: note, build: build, draw: function (el) { var site = siteNow(); if (site) draw(el, site); } };
}
S.timeline = { html: TL_HTML, wire: tlWire, draw: tlDraw, play: playHead };
S.panels.page = {
  head: function () { return ['Page', S.page ? S.pgName(S.page) : '']; },
  show: function () {
    I.render('page', [
      sec('type', 'Type', 'whole page', buildType, drawType),
      { id: 'tips', title: 'Info labels', note: '0 on page', build: buildTips, draw: function (el) { drawTips(el); } },
      sec('hover', 'Hover', '', buildHover, drawHover),
      sec('entrance', 'Entrance', 'on load', buildEntrance, drawEntrance),
      sec('margins', 'Margins', 'this screen', buildMargins, drawMargins)
    ]);
  }
};
S.drawPage();
})();
