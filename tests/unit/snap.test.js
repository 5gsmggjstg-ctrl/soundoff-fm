'use strict';
const test = require('node:test');
const assert = require('node:assert');
const S = require('../../edit/lib/snap.js');

const COL = { l: 104, r: 296 };

test('targets: page centre, column edges, then l/centre/r and t/middle/b per rect', () => {
  const t = S.targets([{ l: 10, t: 20, r: 50, b: 80 }], 1280, { l: 100, r: 1180 });
  assert.deepStrictEqual(t.xs, [640, 100, 1180, 10, 30, 50]);
  assert.deepStrictEqual(t.ys, [20, 50, 80]);
});

test('targets: no rects leaves only page centre and column edges', () => {
  const t = S.targets([], 1280, { l: 100, r: 1180 });
  assert.deepStrictEqual(t.xs, [640, 100, 1180]);
  assert.deepStrictEqual(t.ys, []);
});

test('left edge 4px from a target snaps with dx=4 and gx=target', () => {
  const t = S.targets([], 1280, { l: 104, r: 1180 });
  const r = { l: 100, t: 0, r: 200, b: 50 };
  const m = S.snapMove(r, t, 6);
  assert.strictEqual(m.dx, 4);
  assert.strictEqual(m.gx, 104);
});

test('left edge 7px from a target does not snap at threshold 6', () => {
  const t = S.targets([], 1280, { l: 107, r: 1180 });
  const r = { l: 100, t: 0, r: 200, b: 50 };
  const m = S.snapMove(r, t, 6);
  assert.deepStrictEqual(m, { dx: 0, dy: 0, gx: null, gy: null });
});

test('threshold is inclusive (distance equal to threshold snaps)', () => {
  const t = S.targets([], 1280, { l: 106, r: 1180 });
  const m = S.snapMove({ l: 100, t: 0, r: 200, b: 50 }, t, 6);
  assert.strictEqual(m.dx, 6);
  assert.strictEqual(m.gx, 106);
});

test('centre snaps to page centre 640 on a 1280 page', () => {
  const t = S.targets([], 1280, { l: 120, r: 1160 });
  const r = { l: 500, t: 0, r: 772, b: 50 }; // centre 636
  const m = S.snapMove(r, t, 6);
  assert.strictEqual(m.dx, 4);
  assert.strictEqual(m.gx, 640);
});

test('nearest of two candidates wins', () => {
  // left edge 100 -> 104 is 4px away; right edge 300 -> 298 is 2px away
  const t = S.targets([], 1280, { l: 104, r: 298 });
  const m = S.snapMove({ l: 100, t: 0, r: 300, b: 50 }, t, 6);
  assert.strictEqual(m.dx, -2);
  assert.strictEqual(m.gx, 298);
});

test('ties go to the earlier candidate', () => {
  // left edge 4px from 104, right edge 4px from 296: left (earlier) wins
  const t = S.targets([], 1280, COL);
  const m = S.snapMove({ l: 100, t: 0, r: 300, b: 50 }, t, 6);
  assert.strictEqual(m.dx, 4);
  assert.strictEqual(m.gx, 104);
});

test('y axis snaps a top edge to another block bottom independently of x', () => {
  const t = S.targets([{ l: 0, t: 0, r: 10, b: 100 }], 1280, { l: 0, r: 1280 });
  const m = S.snapMove({ l: 500, t: 104, r: 600, b: 204 }, t, 6);
  assert.strictEqual(m.dy, -4);
  assert.strictEqual(m.gy, 100);
  assert.strictEqual(m.dx, 0);
  assert.strictEqual(m.gx, null);
});

test('resize right edge snaps to column right', () => {
  const t = S.targets([], 1280, { l: 100, r: 303 });
  const m = S.snapResize({ l: 100, t: 0, r: 300, b: 50 }, t, 6);
  assert.strictEqual(m.dw, 3);
  assert.strictEqual(m.gx, 303);
});

test('resize right edge does not snap beyond threshold', () => {
  const t = S.targets([], 1280, { l: 100, r: 307 });
  const m = S.snapResize({ l: 100, t: 0, r: 300, b: 50 }, t, 6);
  assert.deepStrictEqual(m, { dw: 0, gx: null });
});

test('threshold scales: at zoom 2 the caller passes 3, so a 4px gap does not snap but 6 does', () => {
  const t = S.targets([], 1280, { l: 104, r: 1180 });
  const r = { l: 100, t: 0, r: 200, b: 50 };
  assert.strictEqual(S.snapMove(r, t, 3).gx, null);
  assert.strictEqual(S.snapMove(r, t, 6).gx, 104);
});
