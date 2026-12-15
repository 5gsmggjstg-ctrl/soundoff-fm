/* Inspector: the right panel on desktop, a bottom sheet on phone (a grab handle and a header that stays on screen; tap or drag it to open).
   SOFinsp.render(mode, sections) fills the body with the art board's numbered, collapsible, movable sections; each mode (page, block, ...)
   passes its own list: {id, title, note, build(el), draw(el)}. build runs once per render (it makes the controls); draw (optional) runs on
   SOFinsp.refresh() and only updates them, so a control being dragged is never replaced. Fold state and order are kept per mode on this device.
   Loads before shell.js. Announces every open/close with a "sof-insp" event on window so the shell can make room for the sheet. */
(function () {
'use strict';
var el = document.getElementById('insp'), grab = document.getElementById('grab'), head = document.getElementById('ih'),
  body = document.getElementById('ib'), kick = document.getElementById('kick'), ttl = document.getElementById('ttl');
var mq = matchMedia('(max-width:600px)'), opened = false, locked = false; // locked: Typing mode keeps the sheet open above the keyboard
var phone = function () { return mq.matches; };

function sync() {
  el.classList.toggle('open', opened && phone());
  grab.setAttribute('aria-expanded', String(!phone() || opened));
  body.inert = phone() && !opened; // a collapsed sheet shows only its header: nothing under it takes focus
  window.dispatchEvent(new Event('sof-insp'));
}
function set(on) {
  if (!phone() || on === opened || locked) return;
  opened = on;
  if (on && window.SOFshell && SOFshell.closeCards) SOFshell.closeCards(); // one sheet at a time
  sync();
}
/* Drag the header: up opens, down closes, a tap toggles. */
var drag = null;
function down(e) {
  if (!phone() || (e.pointerType === 'mouse' && e.button !== 0)) return;
  var pr = document.createElement('div'); // how far down "closed" sits: the CSS's --closed (it holds the home indicator's inset)
  pr.style.cssText = 'position:absolute;visibility:hidden;height:var(--closed)'; el.appendChild(pr);
  drag = { y: e.clientY, dy: 0, shown: pr.offsetHeight }; pr.remove();
  try { e.currentTarget.setPointerCapture(e.pointerId); } catch (x) { /* synthetic pointer */ }
}
function move(e) {
  if (!drag) return;
  drag.dy = e.clientY - drag.y;
  if (Math.abs(drag.dy) < 8) return;
  el.classList.add('drag');
  var max = Math.max(0, el.offsetHeight - drag.shown), y = Math.max(0, Math.min(max, (opened ? 0 : max) + drag.dy));
  el.style.transform = 'translateY(' + y + 'px)';
}
function up() {
  if (!drag) return;
  var dy = drag.dy; drag = null;
  el.classList.remove('drag'); el.style.transform = '';
  if (Math.abs(dy) < 8) set(!opened); else set(dy < 0);
}
[grab, head].forEach(function (n) {
  n.addEventListener('pointerdown', down); n.addEventListener('pointermove', move);
  n.addEventListener('pointerup', up); n.addEventListener('pointercancel', function () { drag = null; el.classList.remove('drag'); el.style.transform = ''; });
});
grab.addEventListener('click', function (e) { if (e.detail === 0) set(!opened); }); // keyboard: Enter/Space on the handle
mq.addEventListener('change', function () { opened = locked && phone();  el.style.transform = ''; sync(); });

/* ---- sections ---- */
var SEC_KEY = 'sof-edit-sections'; // {order: {mode: [ids]}, closed: {mode: {id: true}}}; the old card's plain list of titles is dropped
var ui = (function () {
  try { var v = JSON.parse(localStorage.getItem(SEC_KEY)); if (v && typeof v === 'object' && !Array.isArray(v)) return { order: v.order || {}, closed: v.closed || {} }; } catch (e) { /* none or damaged */ }
  return { order: {}, closed: {} };
})();
function saveUi() { try { localStorage.setItem(SEC_KEY, JSON.stringify(ui)); } catch (e) { /* private mode */ } }
var cur = { mode: '', secs: [] };
var secEls = function () { return [].slice.call(body.querySelectorAll(':scope>.sec')); };
function number() {
  var closed = ui.closed[cur.mode] || {};
  secEls().forEach(function (x, n) {
    var open = !closed[x.getAttribute('data-k')];
    x.classList.toggle('closed', !open);
    x.querySelector('h3').setAttribute('aria-expanded', String(open));
    x.querySelector('h3 b').textContent = String(n + 1).padStart(2, '0');
  });
}
function render(mode, sections) {
  cur = { mode: mode, secs: sections };
  var ord = ui.order[mode] || [], at = function (s) { var i = ord.indexOf(s.id); return i < 0 ? 99 + sections.indexOf(s) : i; };
  body.textContent = '';
  sections.slice().sort(function (a, b) { return at(a) - at(b); }).forEach(function (s) {
    var x = document.createElement('section'), h = document.createElement('h3'), sb = document.createElement('div');
    x.className = 'sec'; x.setAttribute('data-k', s.id); sb.className = 'sb';
    h.tabIndex = 0; h.setAttribute('role', 'button');
    h.innerHTML = '<b></b><span class="t"></span><i class="car"></i>' + (s.note ? '<span class="x"></span>' : '') + '<span class="grip" title="Drag to move" aria-label="Move section">⋮⋮</span>';
    h.querySelector('.t').textContent = s.title; if (s.note) h.querySelector('.x').textContent = s.note;
    x.appendChild(h); x.appendChild(sb); body.appendChild(x);
    s.build(sb);
  });
  number(); refresh();
}
function refresh() { cur.secs.forEach(function (s) { var el = body.querySelector(':scope>.sec[data-k="' + s.id + '"]>.sb'); if (el && s.draw) s.draw(el); }); }
function fold(x) {
  var k = x.getAttribute('data-k'), c = ui.closed[cur.mode] || (ui.closed[cur.mode] = {});
  if (c[k]) delete c[k]; else c[k] = true;
  saveUi(); number();
}
body.addEventListener('click', function (e) {
  var h = e.target.closest('.sec>h3'); if (h && !e.target.closest('.grip')) fold(h.parentNode);
});
body.addEventListener('keydown', function (e) {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.sec>h3')) { e.preventDefault(); fold(e.target.parentNode); }
});
/* Move a section by its grip. The pointer is captured on the body (it is never rebuilt mid-drag), and the move and release are heard on
   the window as well, so the drag ends wherever the pointer is let go (the board's frame can sit under it). */
body.addEventListener('pointerdown', function (e) {
  var g = e.target.closest('.sec>h3 .grip'); if (!g || (e.pointerType === 'mouse' && e.button !== 0)) return;
  e.preventDefault();
  var x = g.closest('.sec'), y0 = e.clientY, top0 = x.getBoundingClientRect().top;
  x.classList.add('drag');
  try { body.setPointerCapture(e.pointerId); } catch (_) { /* synthetic pointer */ }
  var mv = function (ev) {
    x.style.transform = '';
    var p = x.previousElementSibling, n = x.nextElementSibling, mid = ev.clientY - y0 + top0 + x.offsetHeight / 2;
    if (p && mid < p.getBoundingClientRect().top + p.offsetHeight / 2) body.insertBefore(x, p);
    else if (n && n.classList.contains('sec') && mid > n.getBoundingClientRect().top + n.offsetHeight / 2) body.insertBefore(n, x);
    x.style.transform = 'translateY(' + (ev.clientY - y0 - (x.getBoundingClientRect().top - top0)) + 'px)';
  };
  var up = function () {
    removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    x.classList.remove('drag'); x.style.transform = '';
    try { body.releasePointerCapture(e.pointerId); } catch (_) { /* already released */ }
    ui.order[cur.mode] = secEls().map(function (q) { return q.getAttribute('data-k'); }); saveUi(); number();
  };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
});

window.SOFinsp = {
  body: body, render: render, refresh: refresh,
  open: function () { set(true); },
  lock: function (on) { locked = on && phone(); if (locked && !opened) { opened = true; if (window.SOFshell && SOFshell.closeCards) SOFshell.closeCards(); } sync(); },
  close: function () { set(false); },
  isOpen: function () { return !phone() || opened; },
  setHeader: function (k, t, more) { // more: a dimmer tail after the title ("× 3")
    kick.textContent = k; ttl.textContent = t; ttl.title = t + (more ? ' ' + more : '');
    if (more) { var m = document.createElement('em'); m.textContent = ' ' + more; ttl.appendChild(m); }
  }
};
sync();
})();
