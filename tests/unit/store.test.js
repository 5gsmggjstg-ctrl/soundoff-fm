'use strict';
const test = require('node:test');
const assert = require('node:assert');
const store = require('../../edit/lib/store.js');

function stub() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), keys: () => [...m.keys()] };
}
test.beforeEach(() => { store.storage = stub(); });
test.after(() => { store.storage = null; });

test('draft: put, get, clear round trip (localStorage fallback keys)', async () => {
  assert.strictEqual(await store.getDraft('services'), null);
  const d = { baseSha: 'abc', state: { page: { desktop: {} }, text: { a: '<b>x</b>' } }, t: 5, hist: { stack: [1, 2], i: 1 } };
  await store.putDraft('services', d);
  assert.deepStrictEqual(await store.getDraft('services'), d);
  assert.ok(store.storage.keys().includes('sof-edit:draft:services'));
  assert.strictEqual(await store.getDraft('info'), null);
  await store.clearDraft('services');
  assert.strictEqual(await store.getDraft('services'), null);
});

test('draft: t defaults to now', async () => {
  await store.putDraft('info', { baseSha: null, state: {} });
  assert.ok((await store.getDraft('info')).t > 1e12);
});

test('queue: order preserved, dequeue removes by id', async () => {
  const a = await store.enqueue({ page: 'a' }), b = await store.enqueue({ page: 'b' }), c = await store.enqueue({ page: 'c' });
  assert.deepStrictEqual((await store.queue()).map((j) => j.page), ['a', 'b', 'c']);
  assert.ok(a.id && b.id && c.id && a.id !== b.id);
  await store.dequeue(b.id);
  assert.deepStrictEqual((await store.queue()).map((j) => j.page), ['a', 'c']);
  assert.ok(store.storage.keys().includes('sof-edit:queue'));
});
