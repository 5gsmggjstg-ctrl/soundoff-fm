/* Drafts and the publish queue. IndexedDB db `sof-edit` (stores `drafts`, `queue`); falls back to localStorage
   keys `sof-edit:draft:<page>` and `sof-edit:queue` where IndexedDB is missing or fails.
   Browser: window.SOF.store. Node: module.exports (tests set store.storage to a localStorage-like stub). */
(function () {
'use strict';
var DB = 'sof-edit', dbp = null, last = 0;

function lsys() {
  if (api.storage) return api.storage;
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; }
}
function useIDB() { return !api.storage && typeof indexedDB !== 'undefined' && !!indexedDB; }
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
/* IndexedDB first, localStorage when that is unavailable or fails */
function run(idb, ls) {
  if (!useIDB()) { try { return Promise.resolve(ls()); } catch (e) { return Promise.reject(e); } }
  return idb().catch(function () { return ls(); });
}
function lget(k, dflt) {
  var s = lsys(); if (!s) return dflt;
  var v = s.getItem(k); if (v == null) return dflt;
  try { return JSON.parse(v); } catch (e) { return dflt; }
}
function lset(k, v) { var s = lsys(); if (!s) throw new Error('no storage'); s.setItem(k, JSON.stringify(v)); }

function getDraft(page) {
  return run(function () {
    return req('drafts', 'readonly', function (s) { return s.get(page); }).then(function (r) {
      if (!r) return null; var o = Object.assign({}, r); delete o.page; return o;
    });
  }, function () { return lget('sof-edit:draft:' + page, null); });
}
function putDraft(page, draft) {
  var d = Object.assign({ t: Date.now() }, draft);
  return run(function () { return req('drafts', 'readwrite', function (s) { return s.put(Object.assign({ page: page }, d)); }).then(function () { return true; }); },
    function () { lset('sof-edit:draft:' + page, d); return true; });
}
function clearDraft(page) {
  return run(function () { return req('drafts', 'readwrite', function (s) { return s.delete(page); }).then(function () { return true; }); },
    function () { var s = lsys(); if (s) s.removeItem('sof-edit:draft:' + page); return true; });
}
function enqueue(job) {
  last = Math.max(Date.now(), last + 1);
  var j = Object.assign({}, job, { id: (job && job.id) || last.toString(36) + Math.random().toString(36).slice(2, 6), seq: last });
  return run(function () { return req('queue', 'readwrite', function (s) { return s.put(j); }).then(function () { return j; }); },
    function () { var q = lget('sof-edit:queue', []); q.push(j); lset('sof-edit:queue', q); return j; });
}
function queue() {
  var sort = function (q) { return (q || []).slice().sort(function (a, b) { return a.seq - b.seq; }); };
  return run(function () { return req('queue', 'readonly', function (s) { return s.getAll(); }).then(sort); },
    function () { return sort(lget('sof-edit:queue', [])); });
}
function dequeue(id) {
  return run(function () { return req('queue', 'readwrite', function (s) { return s.delete(id); }).then(function () { return true; }); },
    function () { lset('sof-edit:queue', lget('sof-edit:queue', []).filter(function (j) { return j.id !== id; })); return true; });
}

var api = { getDraft: getDraft, putDraft: putDraft, clearDraft: clearDraft, enqueue: enqueue, queue: queue, dequeue: dequeue, storage: null };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else { window.SOF = window.SOF || {}; window.SOF.store = api; }
})();
