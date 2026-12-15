/* Inspector: the right panel on desktop, a bottom sheet on phone (a grab handle and a header that stays on screen; tap or drag it to open).
   Task 1 only draws the header and runs the sheet; later tasks fill SOFinsp.body with sections.
   Loads before shell.js. Announces every open/close with a "sof-insp" event on window so the shell can make room for the sheet. */
(function () {
'use strict';
var el = document.getElementById('insp'), grab = document.getElementById('grab'), head = document.getElementById('ih'),
  body = document.getElementById('ib'), kick = document.getElementById('kick'), ttl = document.getElementById('ttl');
var mq = matchMedia('(max-width:600px)'), opened = false;
var phone = function () { return mq.matches; };

function sync() {
  el.classList.toggle('open', opened && phone());
  grab.setAttribute('aria-expanded', String(!phone() || opened));
  body.inert = phone() && !opened; // a collapsed sheet shows only its header: nothing under it takes focus
  window.dispatchEvent(new Event('sof-insp'));
}
function set(on) {
  if (!phone() || on === opened) return;
  opened = on;
  if (on && window.SOFshell && SOFshell.closeCards) SOFshell.closeCards(); // one sheet at a time
  sync();
}
/* Drag the header: up opens, down closes, a tap toggles. */
var drag = null;
function down(e) {
  if (!phone() || (e.pointerType === 'mouse' && e.button !== 0)) return;
  drag = { y: e.clientY, dy: 0, h: el.offsetHeight };
  try { e.currentTarget.setPointerCapture(e.pointerId); } catch (x) { /* synthetic pointer */ }
}
function move(e) {
  if (!drag) return;
  drag.dy = e.clientY - drag.y;
  if (Math.abs(drag.dy) < 8) return;
  el.classList.add('drag');
  var from = opened ? 0 : el.offsetHeight - 78, y = Math.max(0, Math.min(el.offsetHeight - 78, from + drag.dy));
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
mq.addEventListener('change', function () { opened = false; el.style.transform = ''; sync(); });

window.SOFinsp = {
  body: body,
  open: function () { set(true); },
  close: function () { set(false); },
  isOpen: function () { return !phone() || opened; },
  setHeader: function (k, t) { kick.textContent = k; ttl.textContent = t; ttl.title = t; }
};
sync();
})();
