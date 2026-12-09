/* Drafts and the publish queue. IndexedDB db `sof-edit` (stores `drafts`, `queue`) plus a localStorage copy under
   `sof-edit:draft:<page>` and `sof-edit:queue`; both are written, merged on read and cleared together.
   Browser: window.SOF.store. Node: module.exports (tests set store.storage to a localStorage-like stub). */
(function () {
'use strict';
var DB = 'sof-edit', dbp = null, last = 0;

function lsys() {
  if (api.storage) return api.storage;
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; }
}
function useIDB() { return !!api.idb || (!api.storage && typeof indexedDB !== 'undefined' && !!indexedDB); }
function db() {
  if (!dbp) dbp = new Promise(function (res, rej) {
    var r = indexedDB.open(DB, 1);
    r.onupgradeneeded = function () {
      r.result.createObjectStore('drafts', { keyPath: 'page' });
      r.result.createObjectStore('queue', { keyPath: 'id' });
    };
    r.onsuccess = function () { res(r.result); };
    r.onerror = r.onblocked = function () { rej(r.error || new Error('indexedDB blocked')); };
  });
  dbp.catch(function () { dbp = null; });
  return dbp;
}
function req(store, mode, fn) {
  return db().then(function (d) {
    return new Promise(function (res, rej) {
      var t = d.transaction(store, mode), out = fn(t.objectStore(store));
      t.oncomplete = function () { res(out && 'result' in out ? out.result : undefined); };
      t.onerror = t.onabort = function () { rej(t.error); };
    });
  });
}
/* IndexedDB operations; api.idb (same shape) replaces them in tests */
var realIdb = {
  get: function (s, k) { return req(s, 'readonly', function (o) { return o.get(k); }); },
  put: function (s, v) { return req(s, 'readwrite', function (o) { return o.put(v); }); },
  del: function (s, k) { return req(s, 'readwrite', function (o) { return o.delete(k); }); },
  all: function (s) { return req(s, 'readonly', function (o) { return o.getAll(); }); }
};
function idb() { return api.idb || realIdb; }
function lget(k, dflt) {
  var s = lsys(); if (!s) return dflt;
  var v = s.getItem(k); if (v == null) return dflt;
  try { return JSON.parse(v); } catch (e) { return dflt; }
}
function lset(k, v) { var s = lsys(); if (!s) throw new Error('no storage'); s.setItem(k, JSON.stringify(v)); }

/* Both backends are used together (a failure of one must not hide data in the other):
   writes go to both, reads merge both, deletes hit both. Fails only when every backend failed. */
function both(fi, fl) {
  var wrap = function (f) { try { return Promise.resolve(f()).then(function (v) { return { ok: true, v: v }; }, function (e) { return { ok: false, e: e }; }); } catch (e) { return Promise.resolve({ ok: false, e: e }); } };
  var ps = [wrap(fl)];
  if (useIDB()) ps.unshift(wrap(fi));
  return Promise.all(ps).then(function (r) {
    if (!r.some(function (x) { return x.ok; })) throw r[0].e;
    return { idb: useIDB() ? r[0] : { ok: false }, ls: r[r.length - 1] };
  });
}
var DK = 'sof-edit:draft:', QK = 'sof-edit:queue';
var strip = function (r) { if (!r) return null; var o = Object.assign({}, r); delete o.page; return o; };
var tOf = function (d) { return d && typeof d.t === 'number' ? d.t : 0; };

function getDraft(page) {
  return both(function () { return idb().get('drafts', page); }, function () { return lget(DK + page, null); }).then(function (r) {
    var a = r.idb.ok ? strip(r.idb.v) : null, b = r.ls.ok ? r.ls.v : null;
    return a && b ? (tOf(b) > tOf(a) ? b : a) : a || b || null;
  });
}
function putDraft(page, draft) {
  var d = Object.assign({ t: Date.now() }, draft);
  return both(function () { return idb().put('drafts', Object.assign({ page: page }, d)); }, function () { lset(DK + page, d); }).then(function () { return true; });
}
/* synchronous localStorage copy for pagehide, where an IndexedDB write may not finish */
function mirrorDraft(page, draft) {
  try { lset(DK + page, Object.assign({ t: Date.now() }, draft)); return true; } catch (e) { return false; }
}
function clearDraft(page) {
  return both(function () { return idb().del('drafts', page); }, function () { var s = lsys(); if (s) s.removeItem(DK + page); }).then(function (r) {
    return (r.ls.ok || !lsys()) && (r.idb.ok || !useIDB());
  });
}
function enqueue(job) {
  last = Math.max(Date.now(), last + 1);
  var j = Object.assign({}, job, { id: (job && job.id) || last.toString(36) + Math.random().toString(36).slice(2, 6), seq: last });
  return both(function () { return idb().put('queue', j); }, function () { var q = lget(QK, []); q.push(j); lset(QK, q); }).then(function () { return j; });
}
function queue() {
  return both(function () { return idb().all('queue'); }, function () { return lget(QK, []); }).then(function (r) {
    var seen = {}, out = [];
    [].concat(r.idb.ok ? r.idb.v || [] : [], r.ls.ok ? r.ls.v || [] : []).forEach(function (j) { if (!seen[j.id]) { seen[j.id] = 1; out.push(j); } });
    return out.sort(function (a, b) { return a.seq - b.seq; });
  });
}
function dequeue(id) {
  return both(function () { return idb().del('queue', id); }, function () { lset(QK, lget(QK, []).filter(function (j) { return j.id !== id; })); }).then(function (r) {
    return (r.ls.ok || !lsys()) && (r.idb.ok || !useIDB());
  });
}

/* every waiting job, in both stores (Reset everything): true only when both were cleared */
function clearQueue() {
  return both(function () {
    return idb().all('queue').then(function (q) { return Promise.all((q || []).map(function (j) { return idb().del('queue', j.id); })); });
  }, function () { var s = lsys(); if (s) s.removeItem(QK); }).then(function (r) {
    return (r.ls.ok || !lsys()) && (r.idb.ok || !useIDB());
  });
}

var api = { clearQueue: clearQueue, getDraft: getDraft, putDraft: putDraft, mirrorDraft: mirrorDraft, clearDraft: clearDraft, enqueue: enqueue, queue: queue, dequeue: dequeue, storage: null, idb: null };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else { window.SOF = window.SOF || {}; window.SOF.store = api; }
})();
