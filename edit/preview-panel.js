/* Inspector, Preview mode: the page as a visitor sees it. The shell turns it on with SOFshell.setPreview(true) (the top bar's Preview button);
   the frame stops editing (SOFframe.preview), so hover, tap and scroll are the live site's own, and links and the form do nothing.
   This panel says so and has the way back. Loads after shell.js and insp.js. */
(function () {
'use strict';
var S = window.SOFshell, I = window.SOFinsp;
if (!S || !I) return;
S.panels.preview = {
  head: function () { return ['Preview', 'Visitor view']; },
  show: function () {
    I.render('preview', [{
      id: 'try', title: 'Try it', note: '',
      build: function (el) {
        el.innerHTML = '<p class="note" style="margin:0">Hover or tap anything with a label. Links and the form are safe: nothing is sent.</p>' +
          '<div class="btnrow"><button type="button" class="chip w pri" id="pvOff">Back to editing</button></div>';
        el.querySelector('#pvOff').addEventListener('click', function () { S.setPreview(false); });
      }
    }]);
  }
};
S.drawPage();
})();
