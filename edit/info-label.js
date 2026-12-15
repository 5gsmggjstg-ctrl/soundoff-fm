/* Info label field, shared by the three inspector panels (Block, Typing, Page): a text area and, under it, "looks like": the label as the
   site's own tooltip draws it next to the pointer. SOFinfo.box(el, placeholder) builds it into el and returns {ta, set(text)};
   set() writes the model's text into the field unless the person is typing in it. Loads after insp.js, before the panels. */
(function () {
'use strict';
var CUR = '<svg class="cur" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 1l9 4-4 1.3L4.7 10z" fill="#fff" stroke="#000" stroke-width=".8"/></svg>';
function box(el, placeholder, label) {
  el.insertAdjacentHTML('beforeend', '<textarea class="fld" rows="3" autocomplete="off" spellcheck="true"></textarea>' +
    '<div class="tipprev"><small>looks like</small>' + CUR + '<span class="lab"></span></div>');
  var ta = el.querySelector('textarea'), lab = el.querySelector('.lab');
  ta.placeholder = placeholder || 'Label text'; ta.setAttribute('aria-label', label || 'Info label text');
  ta.addEventListener('input', function () { lab.textContent = ta.value; });
  return {
    ta: ta,
    set: function (v) { if (document.activeElement !== ta) ta.value = v || ''; lab.textContent = ta.value; },
    clear: function () { ta.value = ''; lab.textContent = ''; }
  };
}
window.SOFinfo = { box: box };
})();
