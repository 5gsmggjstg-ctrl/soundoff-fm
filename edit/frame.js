/* In-frame editor (injected by /edit/ after model.js and snap.js): selection, groups, drag, resize, guides.
   Exposes window.SOFframe = {state, load, select, selected, group, ungroup, onChange, blocks, render}.
   Positions are written to the page model (x,w in % of the column, y in px) and compiled to #sof-live. */
(function () {
'use strict';
var d = document, M = window.SOF.model, SN = window.SOF.snap, SH = parent.SOFshell;
var BLOCKS = 'body>main#info .wrap>*,#book>h1,#book>form';
var BLUE = '#3d8bff', YELLOW = '#ffd400', MIN_W = 10, KEEP = 40, STEP = 4;

var st = { page: M.emptyPage(), site: M.emptySite(), text: {} };
var sel = [], listeners = [], drag = null, mq = null, blockClick = false;
var touches = {}, nTouch = 0, pinch = null, raf = 0;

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
var edit = d.createElement('style'); edit.id = 'sof-edit';
edit.textContent = 'html{touch-action:pan-x pan-y}' +
  'body>main#info [data-b],#book>[data-b]{touch-action:none;cursor:grab;-webkit-user-select:none;user-select:none}' +
  'body>main#info [data-b]:hover,#book>[data-b]:hover{outline:1px dashed rgba(255,255,255,.45);outline-offset:3px}' +
  '#book>[data-b]:hover{outline-color:rgba(0,0,0,.5)}' +
  '#sof-ov,#sof-gd{position:absolute;left:0;top:0;width:0;height:0;z-index:2147483000;pointer-events:none}' +
  '#sof-ov .sb{position:absolute;border:2px solid ' + BLUE + ';box-sizing:border-box}' +
  '#sof-ov .gp{position:absolute;border:1px dashed ' + BLUE + ';box-sizing:border-box}' +
  '#sof-ov .mq{position:absolute;border:1px solid ' + BLUE + ';background:rgba(61,139,255,.12)}' +
  '#sof-ov .rz{position:absolute;width:44px;height:44px;margin:-22px 0 0 -22px;pointer-events:auto;cursor:ew-resize;touch-action:none}' +
  '#sof-ov .rz::after{content:"";position:absolute;left:15px;top:15px;width:10px;height:10px;background:' + BLUE + ';border:2px solid #fff}' +
  '#sof-ov .btn{position:absolute;min-width:64px;height:44px;padding:0 14px;pointer-events:auto;cursor:pointer;font:14px "Courier Prime",monospace;color:#000;background:#fff;border:0;border-radius:10px;box-shadow:0 4px 16px rgba(0,0,0,.5)}' +
  '#sof-gd .g{position:absolute;background:' + YELLOW + '}';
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
function emit(kind) {
  if (kind === 'model') {
    render();
    dispatchEvent(new Event('resize'));
    if (SH && SH.changed) SH.changed();
  }
  listeners.slice().forEach(function (fn) { try { fn(kind); } catch (e) { /* listener errors must not break editing */ } });
}

/* ---- selection ---- */
function expand(ids) {
  var out = [];
  ids.forEach(function (id) { (M.groupOf(st.page, id) || [id]).forEach(function (j) { if (out.indexOf(j) < 0 && byId(j)) out.push(j); }); });
  return out;
}
function select(ids) { sel = expand(ids || []); draw(); emit('select'); }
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
  (st.page.groups || []).forEach(function (g) {
    var rs = g.map(byId).filter(Boolean).map(docRect);
    if (rs.length > 1) box('gp', union(rs), 8);
  });
  var rects = sel.map(byId).filter(Boolean).map(docRect);
  rects.forEach(function (r) { box('sb', r, 3); });
  if (!rects.length || (drag && drag.moved)) return;
  var u = union(rects);
  if (sel.length === 1) {
    var h = d.createElement('i'); h.className = 'rz';
    h.style.left = u.r + 3 + 'px'; h.style.top = (u.t + u.b) / 2 + 'px';
    ov.appendChild(h);
  } else {
    var b = d.createElement('button'); b.type = 'button'; b.className = 'btn';
    var un = isGroupSel(); b.textContent = un ? 'Ungroup' : 'Group';
    b.onclick = function () { if (un) ungroup(); else group(); };
    b.style.left = Math.max(scrollX + 8, Math.min(u.l, scrollX + d.documentElement.clientWidth - 80)) + 'px';
    b.style.top = (u.t - 56 < scrollY + 4 ? u.b + 12 : u.t - 56) + 'px';
    ov.appendChild(b);
  }
}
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
  if (nTouch > 1 || (e.pointerType === 'mouse' && e.button !== 0)) return;
  if (e.target.closest && e.target.closest('#sof-ov .btn')) return;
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
d.addEventListener('pointerup', pointerEnd, true);
d.addEventListener('pointercancel', pointerEnd, true);

d.addEventListener('click', function (e) {
  if (e.target.closest && e.target.closest('#sof-ov')) return;
  if (blockClick || (e.target.closest && e.target.closest('a,form'))) e.preventDefault();
  if (blockClick) e.stopPropagation();
}, true);
d.addEventListener('submit', function (e) { e.preventDefault(); }, true);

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
  if (k === 'Escape' && sel.length) select([]);
});

addEventListener('resize', schedule);
d.addEventListener('toggle', schedule, true);
if (window.ResizeObserver) new ResizeObserver(schedule).observe(d.body);

window.SOFframe = {
  state: function () { return clone(st); },
  load: function (s) {
    s = s || {};
    st = { page: clone(s.page && s.page.desktop ? s.page : M.emptyPage()), site: clone(s.site && s.site.v ? s.site : M.emptySite()), text: clone(s.text || {}) };
    ['desktop', 'phone', 'fmt'].forEach(function (k) { st.page[k] = st.page[k] || {}; });
    st.page.groups = st.page.groups || [];
    sel = []; render(); dispatchEvent(new Event('resize')); emit('select');
  },
  select: select,
  selected: function () { return sel.slice(); },
  group: group,
  ungroup: ungroup,
  onChange: function (fn) { listeners.push(fn); },
  blocks: function () { return blocks().map(idOf); },
  render: render
};
render();
})();
