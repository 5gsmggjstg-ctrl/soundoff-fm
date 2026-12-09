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

/* stub IndexedDB: in-memory, with per-operation failure switches */
function stubIdb() {
  const data = { drafts: new Map(), queue: new Map() };
  const o = { data, fail: new Set() };
  const guard = (op) => { if (o.fail.has(op)) return Promise.reject(new Error('idb ' + op)); };
  o.get = (s, k) => guard('get') || Promise.resolve(data[s].get(k));
  o.put = (s, v) => guard('put') || Promise.resolve(data[s].set(s === 'drafts' ? v.page : v.id, JSON.parse(JSON.stringify(v))));
  o.del = (s, k) => guard('del') || Promise.resolve(data[s].delete(k));
  o.all = (s) => guard('all') || Promise.resolve([...data[s].values()]);
  return o;
}
test.beforeEach(() => { store.idb = null; });
test.after(() => { store.idb = null; });

test('draft: a putDraft that fell back to localStorage is not hidden by a stale IndexedDB draft', async () => {
  const idb = (store.idb = stubIdb());
  await store.putDraft('p', { baseSha: 'a', state: { v: 1 }, t: 10 });
  idb.fail.add('put');
  await store.putDraft('p', { baseSha: 'a', state: { v: 2 }, t: 20 });
  idb.fail.clear();
  assert.strictEqual((await store.getDraft('p')).state.v, 2);
});

test('draft: newest t wins across stores, either way round (sync mirror vs async IndexedDB)', async () => {
  const idb = (store.idb = stubIdb());
  await store.putDraft('p', { state: { v: 1 }, t: 10 });
  assert.ok(store.mirrorDraft('p', { state: { v: 2 }, t: 30 }));
  assert.strictEqual((await store.getDraft('p')).state.v, 2);
  idb.data.drafts.set('p', { page: 'p', state: { v: 3 }, t: 40 });
  const d = await store.getDraft('p');
  assert.strictEqual(d.state.v, 3);
  assert.ok(!('page' in d));
});

test('draft: getDraft works when IndexedDB reads fail', async () => {
  const idb = (store.idb = stubIdb());
  await store.putDraft('p', { state: { v: 1 }, t: 10 });
  idb.fail.add('get');
  assert.strictEqual((await store.getDraft('p')).state.v, 1);
});

test('draft: clearDraft clears both stores', async () => {
  const idb = (store.idb = stubIdb());
  await store.putDraft('p', { state: { v: 1 }, t: 10 });
  store.mirrorDraft('p', { state: { v: 2 }, t: 20 });
  assert.strictEqual(await store.clearDraft('p'), true);
  assert.strictEqual(idb.data.drafts.size, 0);
  assert.ok(!store.storage.keys().includes('sof-edit:draft:p'));
  assert.strictEqual(await store.getDraft('p'), null);
});

test('queue: a job enqueued while IndexedDB failed is still listed once IndexedDB works, in order, no duplicates', async () => {
  const idb = (store.idb = stubIdb());
  const a = await store.enqueue({ page: 'a' });
  idb.fail.add('put');
  const b = await store.enqueue({ page: 'b' });
  idb.fail.clear();
  const c = await store.enqueue({ page: 'c' });
  assert.deepStrictEqual((await store.queue()).map((j) => j.page), ['a', 'b', 'c']);
  idb.fail.add('all');
  assert.deepStrictEqual((await store.queue()).map((j) => j.page), ['a', 'b', 'c']);
  idb.fail.clear();
  await store.dequeue(b.id);
  assert.deepStrictEqual((await store.queue()).map((j) => j.page), ['a', 'c']);
  assert.ok(a.id && c.id);
});

test('queue: dequeue reports failure and the job stays listed when the IndexedDB delete failed, even though localStorage succeeded', async () => {
  const idb = (store.idb = stubIdb());
  const a = await store.enqueue({ page: 'a' });
  idb.fail.add('del');
  assert.strictEqual(await store.dequeue(a.id), false);
  idb.fail.clear();
  assert.strictEqual(idb.data.queue.size, 1);
  assert.deepStrictEqual((await store.queue()).map((j) => j.id), [a.id]);
});

test('queue: dequeue returns true and removes the job from both stores when both deletes succeed', async () => {
  const idb = (store.idb = stubIdb());
  const a = await store.enqueue({ page: 'a' });
  assert.strictEqual(await store.dequeue(a.id), true);
  assert.strictEqual(idb.data.queue.size, 0);
  assert.ok(!store.storage.keys().includes('sof-edit:queue') || store.storage.getItem('sof-edit:queue') === '[]');
  assert.deepStrictEqual(await store.queue(), []);
});

test('everything failing rejects', async () => {
  const idb = (store.idb = stubIdb());
  idb.fail.add('put');
  store.storage = { getItem: () => null, setItem: () => { throw new Error('quota'); }, removeItem: () => {} };
  await assert.rejects(store.putDraft('p', { state: {} }));
});

test('clearQueue empties the queue in both IndexedDB and localStorage (Reset everything)', async () => {
  store.idb = stubIdb();
  await store.enqueue({ page: 'a' }); await store.enqueue({ page: 'b' });
  assert.strictEqual(store.idb.data.queue.size, 2);
  assert.strictEqual(JSON.parse(store.storage.getItem('sof-edit:queue')).length, 2);
  assert.strictEqual(await store.clearQueue(), true);
  assert.deepStrictEqual(await store.queue(), []);
  assert.strictEqual(store.idb.data.queue.size, 0);
  assert.strictEqual(store.storage.getItem('sof-edit:queue'), null);
});

test('clearQueue reports failure when the IndexedDB side could not be cleared', async () => {
  store.idb = stubIdb();
  await store.enqueue({ page: 'a' });
  store.idb.fail.add('del');
  assert.strictEqual(await store.clearQueue(), false);
});
