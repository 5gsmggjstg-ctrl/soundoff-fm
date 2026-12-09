/* Snapping guides maths: targets and nearest-edge snapping, in page px.
   Pure, no DOM. Browser: window.SOF.snap. Node: module.exports. */
(function () {
'use strict';

// Rect = {l,t,r,b}. Returns the x and y snap targets for a page.
function targets(rects, pageWidth, column) {
  var xs = [pageWidth / 2, column.l, column.r];
  var ys = [];
  rects.forEach(function (q) {
    xs.push(q.l, (q.l + q.r) / 2, q.r);
    ys.push(q.t, (q.t + q.b) / 2, q.b);
  });
  return { xs: xs, ys: ys };
}

// Nearest target within threshold for one candidate list; ties keep the earlier one.
function nearest(cands, targetList, threshold) {
  var best = null;
  var bestDist = Infinity;
  cands.forEach(function (c) {
    targetList.forEach(function (tg) {
      var d = Math.abs(tg - c.v);
      if (d <= threshold && d < bestDist) {
        bestDist = d;
        best = { delta: tg - c.v, g: tg };
      }
    });
  });
  return best;
}

// Snap a moving rect's edges and centre to targets t = {xs, ys}.
function snapMove(r, t, threshold) {
  var mid = (r.l + r.r) / 2;
  var midY = (r.t + r.b) / 2;
  var sx = nearest([{ v: r.l }, { v: mid }, { v: r.r }], t.xs, threshold);
  var sy = nearest([{ v: r.t }, { v: midY }, { v: r.b }], t.ys, threshold);
  return {
    dx: sx ? sx.delta : 0,
    dy: sy ? sy.delta : 0,
    gx: sx ? sx.g : null,
    gy: sy ? sy.g : null
  };
}

// Snap only the right edge of a resizing rect to targets t.xs.
function snapResize(r, t, threshold) {
  var s = nearest([{ v: r.r }], t.xs, threshold);
  return { dw: s ? s.delta : 0, gx: s ? s.g : null };
}

var api = { targets: targets, snapMove: snapMove, snapResize: snapResize };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else { window.SOF = window.SOF || {}; window.SOF.snap = api; }
})();
