/* Art-board shell: zoom, pan, Desktop/Phone screens, floating pills.
   The page under edit loads by URL in an iframe; edit/lib/*.js and edit/frame.js are injected after load.
   Exposes window.SOFshell for frame.js (as parent.SOFshell). */
(function () {
'use strict';
var $ = function (s) { return document.querySelector(s); };
var stage = $('#stage'), scaler = $('#scaler'), frame = $('#frame'), fr = $('#fr');
var SIZE = { desktop: [1280, 800], phone: [390, 844] };
var PAGES = ['index', 'services', 'info', 'flyers', 'test/index', 'test/services', 'test/info', 'test/flyers',
  'test/fr/index', 'test/fr/services', 'test/fr/info', 'test/fr/flyers'];
/* French pages are not public yet: they live only under /test/fr/ and Promote is off for them */
var NO_LIVE = function (p) { return /^test\/fr\//.test(p || ''); };
/* The editor edits only the test pages: live changes only by Promote (test -> live), never by an edit made on it, so live has one
   way in. Opening a live page opens its test twin. (SOF_EDIT_LIVE is set only by the test suite, which drives the same code on live paths.) */
var LIVE_OK = !!window.SOF_EDIT_LIVE;
var SCRIPTS = ['/edit/lib/model.js', '/edit/lib/snap.js', '/edit/lib/struct.js', '/edit/frame.js', '/edit/text.js'];
var HISTORY = '/edit/history.js'; // loads last: its first snapshot is the page as loaded, design from main included
var KEYS5 = ['html', 'pageJson', 'pageCss', 'siteJson', 'siteCss'];
var store = window.SOF && window.SOF.store, G = window.SOF && window.SOF.github, M = window.SOF && window.SOF.model;
function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
function nz(o) { // a model without its empty parts, as text, to compare two models by meaning
  var cut = function (v) {
    if (Array.isArray(v)) return v.length ? v : undefined;
    if (!v || typeof v !== 'object') return v;
    var r = {}; Object.keys(v).forEach(function (k) { var x = cut(v[k]); if (x !== undefined) r[k] = x; });
    return Object.keys(r).length ? r : undefined;
  };
  return M.stringify(cut(o) || {});
}
var TOKEN = 'sof-edit-token';
var AUTH = 'sof-edit-auth', STATE_KEY = 'sof-edit-state', RETURN_KEY = 'sof-edit-return'; // AUTH: {expires_at, refresh_token} of a GitHub App sign-in (a personal token has none)
/* ---- GitHub App sign-in: SET THIS to the Client ID of your GitHub App (public, not a secret). See docs/editor-sign-in.md in the list repo. ---- */
var GITHUB_APP_CLIENT_ID = 'YOUR_GITHUB_APP_CLIENT_ID';
var AUTH_ORIGIN = 'https://guestlist-eta.vercel.app'; // the Vercel function that finishes the sign-in: the only origin whose messages are accepted
var AUTH_URL = AUTH_ORIGIN + '/api/github-auth';
var LS = 'sof-edit-screen';

var screen = innerWidth < 600 ? 'phone' : 'desktop';
try { var saved = localStorage.getItem(LS); if (saved === 'desktop' || saved === 'phone') screen = saved; } catch (e) { /* private mode */ }
var zoom = null, sc = 1, token = 0;
var S = { screen: screen, page: '', zoom: 1, ready: false, preview: false };

var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
var pops = [['#pgBtn', '#pgCard'], ['#addBtn', '#add'], ['#moreBtn', '#more'], ['#verBtn', '#ver'], ['#acctBtn', '#acctCard'], ['#helpBtn', '#help']];
var narrow = function () { return matchMedia('(max-width:600px)').matches; };
var fitSc = function () {
  var cs = getComputedStyle($('.pad')), p = parseFloat(cs.paddingLeft) * 2, d = SIZE[S.screen];
  var v = narrow() ? parseFloat(cs.paddingTop) + 150 : parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom); // phone: room for the collapsed inspector sheet and the zoom pill (an open sheet scrolls over the board instead of shrinking the fit)
  return Math.min(1, (stage.clientWidth - p) / d[0], (stage.clientHeight - v) / d[1]);
};
/* The part of the page frame (in frame px) not under the inspector sheet, a card or the zoom pill; phone only (null = no limit). */
S.visible = function () {
  if (!narrow()) return null;
  var r = stage.getBoundingClientRect(), f = fr.getBoundingClientRect(), zm = $('.zm').getBoundingClientRect(), ins = $('#insp').getBoundingClientRect();
  var open = pops.filter(function (q) { return !$(q[1]).hidden; })[0], sh = open ? $(open[1]).getBoundingClientRect().top : Infinity;
  var vv = window.visualViewport, kb = vv ? vv.offsetTop + vv.height : Infinity; // iOS: the on-screen keyboard shrinks the visual viewport, not the layout one
  var it = window.SOFinsp && SOFinsp.isOpen() && !$('#insp').classList.contains('typ') && !$('#insp').classList.contains('kbl') ? innerHeight - $('#insp').offsetHeight : ins.top; // an open sheet slides up: use where it ends, not where it is mid-slide
  var l = Math.max(r.left, f.left, 0), t = Math.max(r.top, f.top), rt = Math.min(r.right, f.right, innerWidth), b = Math.min(r.bottom, f.bottom, zm.top - 4, it - 4, sh - 4, kb - 4);
  return { l: (l - f.left) / sc, t: (t - f.top) / sc, r: (rt - f.left) / sc, b: (b - f.top) / sc };
};
/* Scroll the board so a block (frame px rect) is not left under a pill or sheet. */
S.reveal = function (u) {
  var v = S.visible(); if (!v) return;
  var d = function (lo, hi, vlo, vhi) { return lo < vlo ? lo - vlo : hi > vhi ? Math.min(hi - vhi, lo - vlo) : 0; };
  stage.scrollTop += d(u.t, u.b, v.t, v.b) * sc; stage.scrollLeft += d(u.l, u.r, v.l, v.r) * sc;
};
function lay() {
  var d = SIZE[S.screen];
  sc = zoom == null ? fitSc() : zoom;
  S.zoom = sc;
  fr.style.width = d[0] + 'px'; fr.style.height = d[1] + 'px'; frame.style.width = d[0] + 'px';
  frame.style.transform = 'scale(' + sc + ')';
  try { var fa = fr.contentWindow.SOFframe; if (fa) fa.redraw(); } catch (e) { /* frame not ready */ }
  scaler.style.width = d[0] * sc + 'px'; scaler.style.height = d[1] * sc + 'px';
  $('#zPct').textContent = Math.round(sc * 100) + '%';
  stage.classList.toggle('phone', S.screen === 'phone');
}
function setZoom(nz, cx, cy) {
  nz = clamp(nz, 0.2, 4);
  var r = stage.getBoundingClientRect();
  if (cx == null) { cx = r.left + r.width / 2; cy = r.top + r.height / 2; }
  var ox = cx - r.left, oy = cy - r.top;
  var bx = (stage.scrollLeft + ox - scaler.offsetLeft) / sc, by = (stage.scrollTop + oy - scaler.offsetTop) / sc;
  zoom = nz; lay();
  stage.scrollLeft = bx * sc + scaler.offsetLeft - ox;
  stage.scrollTop = by * sc + scaler.offsetTop - oy;
}
var fromFrame = function (x, y) { var r = fr.getBoundingClientRect(); return [r.left + x * sc, r.top + y * sc]; };
var step = function (dy) { return Math.exp(-clamp(dy, -25, 25) * 0.01); };
function fit() { zoom = null; lay(); }

S.wheel = function (dy, x, y) { var p = fromFrame(x, y); setZoom(sc * step(dy), p[0], p[1]); };
S.pinch = function (scale, x, y) { var p = fromFrame(x, y); setZoom(scale, p[0], p[1]); };
S.key = function (k) { if (k === '0') fit(); else setZoom(k === '-' ? sc / 1.25 : sc * 1.25); };
S.changed = function () { S.drawPage(); pill(); saveSoon(); };
S.histChanged = function () { pill(); saveSoon(); };
S.undo = function () { var f = S.ready && !S.preview && frameApi(); if (f && f.history) f.history.undo(); };
S.redo = function () { var f = S.ready && !S.preview && frameApi(); if (f && f.history) f.history.redo(); };
/* "Services", "Home · FR"; the test suite's live-page mode shows the raw path */
function pgName(p) {
  if (LIVE_OK) return p;
  var m = /^test\/(fr\/)?(.*)$/.exec(p), n = m[2] === 'index' ? 'Home' : m[2].charAt(0).toUpperCase() + m[2].slice(1);
  return n + (m[1] ? ' · FR' : '');
}
S.pgName = pgName;
/* ---- hidden and deleted pages: the site model's pages map (site.json), edited like any design setting (history, drafts, dirty dot) ---- */
var knownPages = {}; // main's map as of the last page open: used while no page is ready, and to refuse a deleted page in the hash
var pgSig = '';
var nameOf = function (p) { return p.replace(/^test\//, ''); };
var homeOf = function (p) { return p.replace(/(^|\/)[^/]+$/, '$1index'); };
var isHome = function (p) { return /(^|\/)index$/.test(p); };
function pagesNow() {
  var f = S.ready && frameApi(), st = f && f.state && f.state();
  return st && st.site ? M.pagesOf(st.site) : knownPages;
}
function setPageState(p, state) { var f = S.ready && !S.preview && frameApi(); if (f && f.setPage) f.setPage(nameOf(p), state); }
function pgBtn(p, act, text, label, on) {
  var b = document.createElement('button'); b.type = 'button'; b.setAttribute('data-act', act); b.textContent = text; b.disabled = !on;
  b.setAttribute('aria-label', label); return b;
}
function pgDraw() { // the page card: every page but the deleted ones, with Hide/Show and Delete (not on Home); the deleted ones under their own heading
  var pg = pagesNow(), can = S.ready && !S.preview, sig = JSON.stringify([pg, can]);
  if (sig === pgSig) return; pgSig = sig;
  var list = $('#pgList'), del = $('#pgDel'), gone = [];
  list.textContent = ''; del.textContent = '';
  PAGES.filter(function (p) { return LIVE_OK || isTest(p); }).forEach(function (p) {
    var st = pg[nameOf(p)], nm = pgName(p);
    if (st === 'deleted') { gone.push(p); return; }
    var r = document.createElement('div'), a = document.createElement('a'); r.className = 'pgr'; r.setAttribute('data-page', p);
    a.href = '#' + p; a.textContent = nm; r.appendChild(a);
    if (st === 'hidden') { var t = document.createElement('span'); t.className = 'tag'; t.textContent = 'hidden'; r.appendChild(t); }
    if (!isHome(p)) {
      var h = pgBtn(p, 'hide', st === 'hidden' ? 'Show' : 'Hide', (st === 'hidden' ? 'Show ' : 'Hide ') + nm, can);
      h.onclick = function () { setPageState(p, st === 'hidden' ? null : 'hidden'); };
      var d = pgBtn(p, 'delete', 'Delete', 'Delete ' + nm, can);
      d.onclick = function () {
        ask('Delete the ' + nm + ' page from test? Live keeps it until you Promote. You can Restore it here or from Versions.', 'Delete').then(function (go) { if (go) setPageState(p, 'deleted'); });
      };
      r.appendChild(h); r.appendChild(d);
    }
    list.appendChild(r);
  });
  del.hidden = !gone.length;
  if (gone.length) { var hd = document.createElement('b'); hd.textContent = 'Deleted'; del.appendChild(hd); }
  gone.forEach(function (p) {
    var r = document.createElement('div'), s = document.createElement('span'), b = pgBtn(p, 'restore', 'Restore', 'Restore ' + pgName(p), can);
    r.className = 'pgr'; r.setAttribute('data-page', p); s.textContent = pgName(p); r.appendChild(s);
    b.onclick = function () { setPageState(p, null); };
    r.appendChild(b); del.appendChild(r);
  });
  pgMark();
}
function pgMark() {
  [].forEach.call($('#pgList').querySelectorAll('a'), function (a) { if (a.getAttribute('href') === '#' + S.page) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
}
function pgSync() {
  $('#pgLbl').textContent = S.page ? pgName(S.page) : 'Pages';
  if (S.head) S.head();
  pgDraw(); pgMark();
}
function pill() {
  pgSync();
  var h = S.ready && frameApi(); h = h && h.history;
  $('#undo').disabled = S.preview || !(h && h.canUndo()); $('#redo').disabled = S.preview || !(h && h.canRedo());
  $('#pvBtn').disabled = !S.ready; $('#pvBtn').setAttribute('aria-pressed', String(S.preview));
  $('#pubDot').hidden = !isDirty();
  $('#pubXDot').hidden = !isDirtyX();
  pubLabel(); addSync();
}
/* + Add needs a column to add into: pages without #info .wrap (Home) get a disabled button that says why */
function addSync() {
  var doc = null; try { doc = S.ready && fr.contentDocument; } catch (e) { /* frame not ready */ }
  var ok = !!(doc && doc.querySelector('#info .wrap')), b = $('#addBtn');
  b.disabled = !ok || S.preview; b.title = ok ? 'Add a block' : 'Nothing can be added on this page';
  if (!ok && !$('#add').hidden) { $('#add').hidden = true; b.setAttribute('aria-expanded', false); sheetSync(); } // a click would not reach a disabled button
}
$('#undo').onclick = function () { S.undo(); };
$('#redo').onclick = function () { S.redo(); };
addEventListener('keydown', function (e) {
  var t = e.target;
  if (!(e.metaKey || e.ctrlKey) || e.altKey || (e.key || '').toLowerCase() !== 'z') return;
  if (t && (t.isContentEditable || /^(TEXTAREA|SELECT)$/.test(t.tagName) || (t.tagName === 'INPUT' && t.type !== 'range'))) return;
  e.preventDefault(); if (e.shiftKey) S.redo(); else S.undo();
});

/* ---- drafts: the current state and history position per page, autosaved ---- */
var base = {}, baseM = { page: null, site: null }, armed = false, saveT = 0; // base: blob sha of each file the editor started from (see baseline()); undefined = unknown
var pubBase = null, published = false; // JSON of the state last published (or loaded): the dot shows when the state differs
var xBase = null; // the same for the other target (live <-> test): the state as loaded, or as last published there from this page
var isTest = function (p) { return p.indexOf('test/') === 0; };
var otherPage = function (p) { return isTest(p) ? p.slice(5) : 'test/' + p; };
function isDirtyX() {
  var f = S.ready && xBase != null && frameApi();
  return liveBehind || !!(f && f.state && JSON.stringify(f.state()) !== xBase);
}
/* Does live differ from the test page on main (body and the four design files)? Checked on open and after each publish, so the
   Promote dot also shows edits published to test in an earlier visit. Needs a token (GitHub limits anonymous reads). */
var liveBehind = false, liveChk = 0;
function body(h) { var m = h && /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(h); return m ? m[1].trim() : h; }
function checkLive() {
  var p = S.page, tk = getToken(), my = ++liveChk;
  if (!p || !isTest(p) || !tk || !G) { liveBehind = false; return pill(); }
  G.headSha(tk).then(function (head) { return Promise.all([readAll(p, tk, head), readAll(otherPage(p), tk, head)]); }).then(function (x) {
    if (my !== liveChk || p !== S.page) return;
    liveBehind = body(x[0].html) !== body(x[1].html) || ['pageJson', 'pageCss', 'siteJson', 'siteCss'].some(function (k) { return (x[0][k] || '') !== (x[1][k] || ''); });
    pill();
  }, function () { /* unknown: keep the dot as it is */ });
}
function isDirty() {
  var f = S.ready && pubBase != null && frameApi();
  return !!(f && f.state && JSON.stringify(f.state()) !== pubBase);
}
var filePath = function (p) { return p + '.html'; };
function timed(pr, ms) {
  return new Promise(function (res, rej) {
    var t = setTimeout(function () { rej(new Error('timeout')); }, ms);
    pr.then(function (v) { clearTimeout(t); res(v); }, function (e) { clearTimeout(t); rej(e); });
  });
}
function blobSha(text) { // the sha GitHub gives a file with this text
  try {
    var b = new TextEncoder().encode(text), h = new TextEncoder().encode('blob ' + b.length + '\0'), all = new Uint8Array(h.length + b.length);
    all.set(h); all.set(b, h.length);
    return crypto.subtle.digest('SHA-1', all).then(function (d) {
      return Array.prototype.map.call(new Uint8Array(d), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    });
  } catch (e) { return Promise.resolve(undefined); }
}
function parseJ(t) { try { return t == null ? null : JSON.parse(t); } catch (e) { return null; } }
/* What the editor starts from: design/<page>.json and design/site.json at main's head (so earlier published layout and site-wide styles
   are part of the model, and publishing writes on top of them), and the blob sha of each of the five files. When GitHub cannot be reached
   the same files are read from this site and their shas computed; a file that cannot be read either way stays unknown (undefined). */
function baseline(p) {
  var P = G.paths(p), tk = getToken();
  var viaSite = function () {
    var urls = { html: pageUrl(p), pageJson: '/' + P.pageJson, pageCss: '/' + P.pageCss, siteJson: '/' + P.siteJson, siteCss: '/' + P.siteCss };
    return Promise.all(KEYS5.map(function (k) {
      return timed(fetch(urls[k], { cache: 'no-store' }), 4000).then(function (r) {
        if (r.status === 404) return { text: null };
        if (!r.ok) return {};
        return r.text().then(function (t) { return { text: t }; });
      }).catch(function () { return {}; }).then(function (o) {
        if (o.text == null) return { text: o.text, sha: o.text === null ? null : undefined };
        return blobSha(o.text).then(function (sh) { return { text: o.text, sha: sh }; });
      });
    }));
  };
  var viaGitHub = function () {
    return timed(G.headSha(tk).then(function (head) { return readAll(p, tk, head); }), 5000).then(function (cur) {
      return KEYS5.map(function (k) { return { text: cur[k], sha: cur.shas[k] || null }; });
    });
  };
  return viaGitHub().catch(viaSite).then(function (r) {
    var sha = {}, out = { sha: sha };
    KEYS5.forEach(function (k, i) { if (r[i].sha !== undefined) sha[k] = r[i].sha; });
    var pj = parseJ(r[1].text), sj = parseJ(r[3].text);
    out.page = pj && typeof pj === 'object' ? pj : null; out.site = sj && typeof sj === 'object' ? sj : null;
    if (out.page && !out.page.v) out.page.v = 1;
    if (out.site && !out.site.v) out.site.v = 1;
    // the models the editor starts from, for the merge at publish: null when that file could not be read (unknown)
    var known = function (i, o) { return r[i].sha !== undefined && (r[i].text == null || !!o) ? (o || null) : undefined; };
    var kp = known(1, out.page), ks = known(3, out.site);
    out.models = { page: kp === undefined ? null : kp || M.emptyPage(), site: ks === undefined ? null : ks || M.emptySite() };
    return out;
  });
}
function saveDraft(sync) { // sync: also write the localStorage copy now (page hide), as IndexedDB may not finish
  clearTimeout(saveT); saveT = 0;
  var f = armed && S.ready && frameApi(); if (!f || !f.history || !store) return Promise.resolve(false);
  if (f.flushEdit) f.flushEdit(); // an in-progress text edit counts
  var page = S.page, hist = f.history.export();
  if (hist.stack.length < 2) return Promise.resolve(false);
  var d = { baseSha: base.html || null, shas: base, baseModel: baseM, state: f.state(), t: Date.now(), hist: hist };
  if (published && JSON.stringify(d.state) === pubBase) return store.clearDraft(page).then(function () { return false; }, function () { return false; }); // nothing unpublished
  if (sync === true && store.mirrorDraft) store.mirrorDraft(page, d);
  return store.putDraft(page, d).then(function (r) { if (page === S.page) savedNote(); return r; }, function () { return false; });
}
function savedNote() { var el = $('#savedLbl'); if (!el) return; el.hidden = false; el.textContent = 'Saved'; }
function saveSoon() { if (armed && !saveT) saveT = setTimeout(function () { saveDraft(); }, 400); }
S.flushDraft = function () { return saveDraft(true); };
document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') saveDraft(true); });
addEventListener('pagehide', function () { saveDraft(true); });
function arm() { armed = true; S.draftsReady = true; pill(); drain(); }
function showCard(on) { $('#draftCard').hidden = !on; $('#draftScrim').hidden = !on; }
function mergeBase(cur, dr) { // the files' shas the person is now working against: main's, else the ones the draft recorded
  var o = {};
  KEYS5.forEach(function (k) {
    var v = cur[k] !== undefined ? cur[k] : dr && dr.shas && dr.shas[k] !== undefined ? dr.shas[k] : (k === 'html' && dr && dr.baseSha) || undefined;
    if (v !== undefined) o[k] = v;
  });
  return o;
}
function draftStale(dr, cur) { // main has moved on since the draft was made, for any file we know both shas of
  return KEYS5.some(function (k) {
    var was = dr.shas && dr.shas[k] !== undefined ? dr.shas[k] : (k === 'html' ? dr.baseSha : undefined);
    return was != null && cur[k] != null && was !== cur[k];
  });
}
/* The models a draft's edits are measured against: the ones it started from. A draft made when they were unknown started from empty
   models (that is what the editor showed), so its edits are merged onto main's design at publish rather than replacing it. */
function draftModels(dr, open) {
  var b = dr.baseModel || {}, o = open || {};
  return { page: b.page || (o.page ? M.emptyPage() : null), site: b.site || (o.site ? M.emptySite() : null) };
}
function restoreDraft(dr, cur, p, open) {
  var f = frameApi();
  if (f && f.history && dr.hist) f.history.restore(dr.hist); else if (f) f.load(dr.state);
  base = mergeBase(cur, dr); baseM = draftModels(dr, open); arm();
}
function startDraft(p, pending, my) {
  armed = false; S.draftsReady = false; base = {}; clearTimeout(saveT); saveT = 0; showCard(false);
  return pending.then(function (r) {
    if (my !== token) return;
    var dr = r[0], cur = r[1].sha, open = r[1].models;
    if (!dr) { base = mergeBase(cur, null); baseM = clone(open); arm(); return; }
    if (draftStale(dr, cur)) {
      showCard(true);
      var done = function (keep) {
        showCard(false);
        if (my !== token) return;
        if (keep) restoreDraft(dr, cur, p, open);
        else { base = mergeBase(cur, null); baseM = clone(open); store.clearDraft(p).then(arm, arm); }
      };
      $('#draftRestore').onclick = function () { done(true); };
      $('#draftDiscard').onclick = function () { done(false); };
      return;
    }
    restoreDraft(dr, cur, p, open);
  });
}

$('#zIn').onclick = function () { setZoom(sc * 1.25); };
$('#zOut').onclick = function () { setZoom(sc / 1.25); };
$('#zFit').onclick = fit;
stage.addEventListener('wheel', function (e) {
  if (!(e.ctrlKey || e.metaKey)) return;
  e.preventDefault(); setZoom(sc * step(e.deltaY), e.clientX, e.clientY);
}, { passive: false });
var pinch = null, td = function (t) { return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY); };
stage.addEventListener('touchstart', function (e) { if (e.touches.length === 2) pinch = { d: td(e.touches), s: sc }; }, { passive: true });
stage.addEventListener('touchmove', function (e) {
  if (!pinch || e.touches.length !== 2) return;
  e.preventDefault(); var t = e.touches;
  setZoom(pinch.s * td(t) / pinch.d, (t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2);
}, { passive: false });
stage.addEventListener('touchend', function (e) { if (e.touches.length < 2) pinch = null; });
var pan = null;
stage.addEventListener('pointerdown', function (e) {
  if (e.pointerType === 'touch' || (e.target !== stage && !e.target.classList.contains('pad'))) return;
  pan = { x: e.clientX, y: e.clientY, l: stage.scrollLeft, t: stage.scrollTop };
  stage.classList.add('panning'); e.preventDefault();
  try { stage.setPointerCapture(e.pointerId); } catch (x) {}
});
function endPan() { pan = null; stage.classList.remove('panning'); }
stage.addEventListener('pointermove', function (e) { if (!pan) return; stage.scrollLeft = pan.l - (e.clientX - pan.x); stage.scrollTop = pan.t - (e.clientY - pan.y); });
['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { stage.addEventListener(n, endPan); });
addEventListener('keydown', function (e) {
  if ((e.metaKey || e.ctrlKey) && !e.altKey && (e.key || '').toLowerCase() === 's') { e.preventDefault(); S.save(); }
});
addEventListener('keydown', function (e) {
  if ((e.metaKey || e.ctrlKey) && ['=', '+', '-', '0'].indexOf(e.key) >= 0) { e.preventDefault(); S.key(e.key); }
});

/* ---- publish: one commit to main with every changed file (see lib/github.js) ---- */
var toastT = 0;
function toast(msg, href) {
  var t = $('#toast'); t.textContent = msg; t.hidden = false;
  if (href) { var a = document.createElement('a'); a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'View commit'; t.appendChild(a); }
  clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, href ? 10000 : 5000);
}
function ask(msg, go) { // the conflict card: resolves true for "Publish anyway"
  return new Promise(function (res) {
    $('#pubMsg').textContent = msg; $('#pubGo').textContent = go || 'Publish anyway';
    $('#pubCard').hidden = false; $('#pubScrim').hidden = false;
    var fin = function (v) { $('#pubCard').hidden = true; $('#pubScrim').hidden = true; res(v); };
    $('#pubGo').onclick = function () { fin(true); };
    $('#pubCancel').onclick = function () { fin(false); };
  });
}
var getToken = function () { try { return localStorage.getItem(TOKEN); } catch (e) { return null; } };
var getAuth = function () { try { var a = JSON.parse(localStorage.getItem(AUTH)); return a && typeof a === 'object' ? a : null; } catch (e) { return null; } };
var lostSignIn = false; // a refresh was refused: the button says Sign in to publish until a new token is stored
function storeToken(t, auth) {
  try {
    localStorage.setItem(TOKEN, t);
    if (auth && auth.refresh_token) localStorage.setItem(AUTH, JSON.stringify({ expires_at: auth.expires_at || 0, refresh_token: auth.refresh_token }));
    else localStorage.removeItem(AUTH);
  } catch (e) { /* private mode */ }
  lostSignIn = false; refreshToken(); pubLabel();
}
function clearToken() { try { localStorage.removeItem(TOKEN); localStorage.removeItem(AUTH); } catch (e) { /* ignore */ } refreshToken(); }
function refreshToken() {
  var on = !!getToken(); $('#tokOut').hidden = !on;
  $('#acctLg').textContent = on ? 'Account' : 'Sign in';
  $('#acctBtn').setAttribute('aria-label', on ? 'Account' : 'Sign in'); $('#acctBtn').title = on ? 'Account' : 'Sign in'; $('#ghIn').hidden = GITHUB_APP_CLIENT_ID === 'YOUR_GITHUB_APP_CLIENT_ID';
}
function tokMsg(t) { $('#tokMsg').textContent = t || ''; $('#tokMsg').hidden = !t; }
function needToken() {
  if ($('#acctCard').hidden) $('#acctBtn').click();
  $('#tokRow').hidden = false; tokMsg('Paste a GitHub token for ' + G.OWNER + ' to publish.'); $('#tokField').focus();
}
$('#tokUse').onclick = function () { $('#tokRow').hidden = !$('#tokRow').hidden; tokMsg(''); if (!$('#tokRow').hidden) $('#tokField').focus(); };
$('#tokSave').onclick = function () {
  var v = $('#tokField').value.trim(); if (!v) return;
  tokMsg('Checking…');
  G.login(v).then(function (who) {
    if (who !== G.OWNER) return tokMsg('That token belongs to ' + who + '. Only ' + G.OWNER + ' can publish.');
    storeToken(v, null);
    $('#tokField').value = ''; $('#tokRow').hidden = true; tokMsg('Signed in as ' + who + '.');
  }, function () { tokMsg('Could not check that token. Is it right, and are you online?'); });
};
$('#tokOut').onclick = function () { clearToken(); tokMsg('Signed out.'); };

/* ---- Sign in with GitHub. The editor makes a random state, keeps it in sessionStorage and sends it to GitHub; the Vercel function
   (AUTH_URL) hands {token, expires_at, refresh_token, state} back by postMessage to this origin, or, with no opener (a popup opened from
   an iOS home-screen app lands in Safari), by redirecting to /edit/#auth=<base64url JSON>. A token is accepted only with the state we made. ---- */
var popup = null;
function newState() {
  var a = new Uint8Array(24); crypto.getRandomValues(a);
  return btoa(String.fromCharCode.apply(null, a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function takeState(got) { // true once, only for the state this tab made
  var want = null;
  try { want = sessionStorage.getItem(STATE_KEY); sessionStorage.removeItem(STATE_KEY); } catch (e) { /* ignore */ }
  return !!want && typeof got === 'string' && got === want;
}
function acceptAuth(d) {
  if (!d || typeof d !== 'object' || typeof d.token !== 'string' || !d.token || !takeState(d.state)) return false;
  storeToken(d.token, { expires_at: Number(d.expires_at) || 0, refresh_token: typeof d.refresh_token === 'string' ? d.refresh_token : '' });
  tokMsg('Signed in with GitHub.');
  return true;
}
addEventListener('message', function (e) {
  if (e.origin !== AUTH_ORIGIN || !popup || e.source !== popup) return;
  if (acceptAuth(e.data)) { try { popup.close(); } catch (x) { /* ignore */ } popup = null; }
});
var standalone = function () { return navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches); };
$('#ghIn').onclick = function () {
  var st = newState();
  try { sessionStorage.setItem(STATE_KEY, st); sessionStorage.setItem(RETURN_KEY, S.page || ''); } catch (e) { return tokMsg('This browser would not keep the sign-in. Use a token instead.'); }
  var url = 'https://github.com/login/oauth/authorize?client_id=' + encodeURIComponent(GITHUB_APP_CLIENT_ID) + '&state=' + encodeURIComponent(st);
  popup = standalone() ? null : window.open(url, 'sof-github-signin', 'width=600,height=720');
  if (popup) return tokMsg('Finish signing in in the GitHub window.');
  // No popup possible: leave in this window, after keeping the current draft
  Promise.resolve(S.flushDraft()).catch(function () {}).then(function () { location.assign(url); });
};
function readAuthFragment() { // runs once at load, before the page is chosen from the hash
  var m = /^#auth=([A-Za-z0-9_-]+)$/.exec(location.hash);
  if (!m) return;
  var back = '';
  try { back = sessionStorage.getItem(RETURN_KEY) || ''; sessionStorage.removeItem(RETURN_KEY); } catch (e) { /* ignore */ }
  history.replaceState(null, '', location.pathname + location.search + (back ? '#' + back : '')); // fragments are never sent anywhere; drop it at once
  try {
    var b = m[1].replace(/-/g, '+').replace(/_/g, '/'); while (b.length % 4) b += '=';
    var bytes = atob(b), arr = new Uint8Array(bytes.length); for (var i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
    acceptAuth(JSON.parse(new TextDecoder().decode(arr)));
  } catch (e) { try { sessionStorage.removeItem(STATE_KEY); } catch (x) { /* ignore */ } }
}
addEventListener('storage', function (e) { if (e.key === TOKEN || e.key === null) { lostSignIn = false; refreshToken(); pubLabel(); } }); // signed in from another window
readAuthFragment();
refreshToken();

function parseHTML(t) { return new DOMParser().parseFromString(t, 'text/html'); }
function readAll(page, token, ref) {
  var P = G.paths(page), ks = ['html', 'pageJson', 'pageCss', 'siteJson', 'siteCss'];
  return Promise.all(ks.map(function (k) { return G.read(P[k], token, ref); })).then(function (r) {
    var cur = { htmlSha: r[0] && r[0].sha, shas: {} };
    ks.forEach(function (k, i) { cur[k] = r[i] ? r[i].text : null; cur.shas[k] = r[i] ? r[i].sha : null; });
    return cur;
  });
}
/* Has any file we may write changed on main since the editor started from it? An unknown start (offline or rate-limited at open)
   counts as changed unless the file now holds nothing the editor could have missed (absent, or an empty design file). */
var EMPTY_CSS = '/* written by the soundOFF editor */';
function emptyish(k, text) {
  if (text == null) return true;
  if (/Css$/.test(k)) return text.trim() === EMPTY_CSS;
  if (/Json$/.test(k)) { var j = parseJ(text); return !!j && Object.keys(j).every(function (x) { return x === 'v'; }); }
  return false;
}
function movedSince(b, cur, files) { // only the files we are about to write count
  var P = G.paths(files.page), out = {}; files.list.forEach(function (f) { out[f.path] = 1; });
  return KEYS5.some(function (k) {
    if (!out[P[k]]) return false;
    if (b[k] !== undefined) return (cur.shas[k] || null) !== b[k];
    return k === 'html' ? true : !emptyish(k, cur[k]);
  });
}
/* Build and commit job {page, state, baseSha} on the current head of main. check: compare baseSha with the file now (false after
   "Publish anyway"). Resolves {nothing:true}, {cancelled:true} or {sha, url, htmlSha}. A queued job (Task 11) replays through here. */
function pageName(p) { return p === 'index' ? 'home' : p === 'test/index' ? 'test home' : p.replace(/(^|\/)index$/, '$1home'); }
function runJob(job, token, check, queued) { // queued: a waiting edit replayed by drain; its cards say which page they are about
  var ask2 = function (msg, go) { return ask((queued ? 'Waiting edit for the ' + pageName(job.page) + ' page: ' : '') + msg, go); };
  return G.headSha(token).then(function (head) {
    return (job.from ? copyBuild(job, token, head) : readAll(job.page, token, head).then(function (cur) { return { cur: cur, r: G.build(job, cur, parseHTML) }; })).then(function (o) {
      var cur = o.cur, r = o.r;
      if (r.blind && r.blind.length) { // the layout/styles on main were never loaded, and the editor has design changes over them
        return ask2('The layout and styles on GitHub couldn\'t be loaded when you opened this page, so publishing now would replace them with only what is in this editor. Reload to start from what is on GitHub; your changes are kept as a draft.', 'Reload')
          .then(function (go) { return go ? { reload: true } : { cancelled: true }; });
      }
      return reconcileJob(job, cur, r, token, head).then(function () { return runFiles(job, cur, r, token, head, check, queued, ask2); });
    });
  });
}
/* the follow-ups of the site's pages map (hidden: noindex, deleted: files removed, restored: files back) go into the same commit */
function reconcileJob(job, cur, r, token, head) {
  var P = G.paths(job.page), f = r.files.filter(function (x) { return x.path === P.siteJson; })[0];
  var finalJson = f ? f.text : cur.siteJson, mine = M.pagesOf(parseJ(finalJson)), prev = M.pagesOf(parseJ(cur.siteJson));
  if (!Object.keys(mine).length && !Object.keys(prev).length) return Promise.resolve();
  return G.reconcile({ token: token, head: head, files: r.files, live: !isTest(job.page), finalJson: finalJson, prevJson: cur.siteJson,
    pages: PAGES.filter(function (p) { return isTest(p) === isTest(job.page); }) }).then(function (files) { r.files = files; });
}
function runFiles(job, cur, r, token, head, check, queued, ask2) {
  if (!r.files.length) return { nothing: true, htmlSha: cur.htmlSha };
  var why = [];
  if (check && movedSince(job.base || (job.baseSha ? { html: job.baseSha } : {}), cur, { page: job.page, list: r.files })) why.push('Changed on GitHub since you opened it. Your edits will go on top of the new version.');
  if (r.unknown.length) why.push('These text edits no longer match the page and will be left out: ' + r.unknown.join(', ') + '.');
  return (why.length ? ask2(why.join(' ')) : Promise.resolve(true)).then(function (go) {
    if (!go) return { cancelled: true };
    return G.commit({ files: r.files, message: (job.message || (job.from ? (isTest(job.from) && !isTest(job.page) ? 'Promote ' + job.from + ' to live' : 'Copy ' + job.from + ' to ' + job.page) : 'Edit ' + job.page)) + ' from the art-board editor', parentSha: head, token: token }).then(function (c) {
      c.htmlSha = cur.htmlSha; return c;
    }, function (e) {
      if (!e.stale) throw e;
      return ask2('Changed on GitHub since you opened it. Your edits will go on top of the new version.').then(function (g) { return g ? runJob(job, token, false, queued) : { cancelled: true }; });
    });
  });
}
/* Publish to the other target (job.from = the page open in the editor, job.page = its live or test twin): the twin becomes the page as
   the editor shows it. The open page's files are built as for a normal publish (its file on main + this session's edits), then copied:
   the body of its HTML goes into the twin's file (the twin keeps its own <head>), and its four design files replace the twin's. */
/* a test page's file as its live twin: the same lines with live paths and without noindex (the live pages are exactly this) */
function liveFromTest(t, hidden) {
  if (hidden) return t.replace(/\/test\/design\//g, '/design/').replace(/href="\/test\//g, 'href="/'); // a hidden page stays out of search engines
  return t.replace(/<meta name="robots" content="noindex">\n?/, '').replace(/\/test\/design\//g, '/design/').replace(/href="\/test\//g, 'href="/');
}
function copyBuild(job, token, head) {
  var SER = window.SOF.serialize, PS = G.paths(job.from), PD = G.paths(job.page);
  return Promise.all([readAll(job.from, token, job.fromRef || head), readAll(job.page, token, head)]).then(function (x) { // fromRef: an older version (Restore)
    var src = x[0], dst = x[1], fin = {};
    var b = job.raw ? { files: [], unknown: [], blind: [] } : G.build({ page: job.from, state: job.state, basis: job.basis }, src, parseHTML);
    KEYS5.forEach(function (k) { fin[k] = src[k]; });
    b.files.forEach(function (f) { KEYS5.forEach(function (k) { if (PS[k] === f.path) fin[k] = f.text; }); });
    var files = [];
    if (fin.html != null && dst.html == null && isTest(job.from) && !isTest(job.page)) // first Promote of a page that is only on test
      files.push({ path: PD.html, text: liveFromTest(fin.html, M.pagesOf(parseJ(fin.siteJson))[job.page.replace(/^test\//, '')] === 'hidden') });
    if (fin.html != null && dst.html != null) {
      var m = /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(fin.html);
      var out = m ? SER.splice(dst.html, job.page.indexOf('test/') ? m[1].replace(/href="\/test\//g, 'href="/') : m[1]) : dst.html; // test pages link each other under /test/; live links stay live
      if (out !== dst.html) files.push({ path: PD.html, text: out });
    }
    ['pageJson', 'pageCss', 'siteJson', 'siteCss'].forEach(function (k) { if (fin[k] != null && fin[k] !== dst[k]) files.push({ path: PD[k], text: fin[k] }); });
    return { cur: dst, r: { files: files, unknown: b.unknown, blind: b.blind } };
  });
}
var busy = false;
/* main now holds job's state: the draft is settled, and the editor (if it is showing that page) measures from the files just written */
function onPublished(job, r, token, snap) {
  var page = job.page;
  if (page !== S.page) { // another page is open: only settle that page's draft, if it is exactly what was published
    if (store) store.getDraft(page).then(function (d) { if (d && JSON.stringify(d.state) === snap) return store.clearDraft(page); }).catch(function () {});
    toast('Published', r.url); return;
  }
  published = true; pubBase = snap; clearTimeout(saveT); saveT = 0;
  (store ? store.clearDraft(page) : Promise.resolve()).catch(function () {});
  // main is now what the editor holds: new blocks become the file's own (so deleting them later is published), and the stale check
  // measures against the files as just written
  var f2 = frameApi(), same = !!(f2 && f2.rebase && JSON.stringify(f2.state()) === snap);
  baseM = { page: clone(job.state.page), site: clone(job.state.site) }; // edits made while publishing are measured against these
  if (same) {
    f2.rebase(); if (f2.history && f2.history.rebase) f2.history.rebase();
    pubBase = JSON.stringify(f2.state());
  }
  readAll(page, token, r.sha).then(function (n) {
    if (page !== S.page) return;
    base = {}; KEYS5.forEach(function (k) { if (n.shas[k] !== undefined) base[k] = n.shas[k]; });
    // the files just written hold main's changes merged in: show them, and measure from them
    var pj = parseJ(n.pageJson), sj = parseJ(n.siteJson), g = frameApi();
    if (pj && !pj.v) pj.v = 1; if (sj && !sj.v) sj.v = 1;
    if (!pj || !sj) return;
    var cur = g && g.state && g.state();
    if (!cur || !(JSON.stringify(cur) === snap || (same && JSON.stringify(cur) === pubBase))) return; // edited since: keep their view
    try { designLinksOff(fr.contentDocument, { page: pj, site: sj }); } catch (e) { /* frame gone */ } // main's models are known now
    if (nz(pj) !== nz(cur.page) || nz(sj) !== nz(cur.site)) {
      var st = g.state(); st.page = pj; st.site = sj; g.load(st); g.rebase();
      if (g.history && g.history.rebase) g.history.rebase();
      pubBase = JSON.stringify(g.state()); pill();
    }
    baseM = { page: pj, site: sj };
  }, function () { /* base stays: the next publish will ask */ });
  toast('Published', r.url); pill(); saveSoon(); // saveSoon: edits made since are a draft again
}
function tokenStale() { var a = getAuth(); return !!(a && a.expires_at && a.expires_at <= Date.now() + 60000); } // true after a refresh that failed softly
/* cross: publish this page's edits to the other target instead (live page -> test/<page>, test page -> live). The job carries the
   models this page started from, so the design merges its changes onto what the other page holds (M.merge3), and text edits land by
   block id (live and test pages share them). There is no baseline for the other page's files, so no "changed since" check. */
function publish(cross) {
  if (busy || !S.ready || !armed || !G) return;
  var token = getToken(); if (!token) return needToken();
  var f = frameApi(); if (!f) return;
  if (f.flushEdit) f.flushEdit();
  var job = { page: S.page, state: f.state(), baseSha: base.html || null, base: clone(base), basis: clone(baseM) }, snap = JSON.stringify(job.state), page = S.page;
  if (cross) { job.page = otherPage(page); job.baseSha = null; job.base = {}; job.from = page; }
  var where = isTest(job.page) ? 'test pages' : 'live site';
  var waiting = function (msg) { return queueJob(job).then(function () { toast(msg || 'No connection. Your edit is waiting and will publish as soon as GitHub can be reached.'); }); };
  // offline: queue first, never try a refresh
  if (navigator.onLine === false) return waiting().catch(function () { toast('Could not save the waiting edit. It is kept as a draft on this device.'); });
  busy = true; $('#publish').disabled = true; $('#publishX').disabled = true;
  var go = function (tk) {
    return runJob(job, tk, !cross).then(function (r) {
      if (r.cancelled) return;
      if (r.reload) { saveDraft(true).then(function () { if (page === S.page) loadPage(); }); return; }
      if (cross) {
        if (page === S.page) { xBase = snap; liveBehind = false; pill(); }
        if (r.nothing) return toast(isTest(job.page) ? 'The test pages already have these edits' : 'Live is already the same as test');
        dropQueued(job.page, null);
        return toast(isTest(job.page) ? 'Published to the test pages' : 'Promoted to live', r.url);
      }
      if (r.nothing) { toast('Nothing to publish'); return; }
      dropQueued(page, null); // a waiting edit of this page is older than what just went out
      var gone = PAGES.filter(function (p) { return isTest(p) === isTest(page) && M.pagesOf(job.state.site)[nameOf(p)] === 'deleted'; });
      gone.forEach(function (p) { if (store) store.clearDraft(p).catch(function () {}); dropQueued(p, null); });
      knownPages = M.pagesOf(job.state.site);
      if (gone.indexOf(page) >= 0) { // the page that was open is gone: open Home
        published = true; armed = false; clearTimeout(saveT); saveT = 0; toast('Published', r.url);
        if (page === S.page) location.hash = '#' + homeOf(page);
        return;
      }
      onPublished(job, r, tk, snap); checkLive();
    }).catch(function (e) {
      if (e && e.status === 401) return toast('GitHub did not accept the token. Use a token in the ? card.');
      if (e && e.status) return toast('Could not publish: ' + e.message);
      return waiting().catch(function () { toast('No connection. Your edits are kept on this device.'); });
    });
  };
  // run out (or within 60 s): ONE refresh attempt, then go on with what it gave; never publish() again from here
  return (tokenStale() ? ensureToken() : Promise.resolve(token)).then(function (tk) {
    if (!tk) { needToken(); return; }
    if (tokenStale()) return waiting('Could not refresh your sign-in. Your edit is waiting; the editor will try again in a moment.').catch(function () { toast('Could not refresh your sign-in. Your edits are kept on this device.'); });
    return go(tk);
  }).then(function () { busy = false; $('#publish').disabled = false; $('#publishX').disabled = false; afterBusy(); });
}

/* ---- offline queue: a Publish with no connection is kept as a job {page, state, base, basis} (see runJob), not as files:
   the files are rebuilt and merged against main when the job is replayed ---- */
var queuedN = 0, queuedLive = 0, needSignIn = false, deferred = {}, draining = null; // deferred: job ids left alone until the editor is reopened
function pubLabel() {
  var t = 'Publish';
  if (lostSignIn) t = 'Sign in to publish';
  else if (queuedN) t = needSignIn ? 'Sign in to publish' : navigator.onLine === false ? 'Waiting for connection' : draining ? 'Publishing…' : 'Queued';
  var own = isTest(S.page || '') ? 'test' : 'live', oth = own === 'test' ? 'live' : 'test';
  var lbl = function (l, sh) { return '<span class="lg">' + l + '</span><span class="sh">' + sh + '</span>'; };
  if (t === 'Publish') $('#pubLbl').innerHTML = lbl('Publish ' + own, own === 'test' ? 'Publish' : 'Live'); else $('#pubLbl').textContent = t;
  $('#pubXLbl').innerHTML = own === 'test' ? lbl('Promote to live', 'Go live') : lbl('Publish test', 'Test');
  $('#publish').title = (t === 'Publish' ? '' : t + '. ') + 'Publish to ' + (own === 'live' ? 'the live site' : 'the test pages') + ' (Ctrl/Cmd+S)';
  $('#publishX').title = own === 'test' ? (isDirtyX() ? 'Live is behind test. Promote to make live the same as this test page' : 'Make the live page the same as this test page') : 'Publish to the test pages';
  $('#publishX').hidden = !S.page || NO_LIVE(S.page);
  var a = $('#publish'), b = $('#publishX'); // the page's own button first
  if (a.nextElementSibling !== b) a.after(b);
}
S.pubLabel = pubLabel;
function refreshQueue() {
  return (store ? store.queue() : Promise.resolve([])).then(function (q) {
    queuedN = q.length; queuedLive = q.filter(function (j) { return !deferred[j.id]; }).length;
    if (!queuedN) needSignIn = false; pill();
  }, function () {});
}
function dropQueued(page, keepId) {
  return !store ? Promise.resolve() : store.queue().then(function (q) {
    return Promise.all(q.filter(function (j) { return j.page === page && j.id !== keepId; }).map(function (j) { return store.dequeue(j.id); }));
  }).then(refreshQueue, function () {});
}
function queueJob(job) { // one waiting job per page: a newer Publish holds everything the older one did
  return store.queue().then(function (q) {
    return Promise.all(q.filter(function (j) { return j.page === job.page; }).map(function (j) { return store.dequeue(j.id); }));
  }).then(function () { return store.enqueue(job); }).then(function (j) { return refreshQueue().then(function () { return j; }); });
}
/* A usable token: a GitHub App token that has run out (or will within 60 s) is first refreshed through the function (POST, so the refresh
   token never sits in a URL); a personal token has no expiry and is used as it is. null when the person must sign in. */
var refreshing = null;
function ensureToken() {
  var tk = getToken(), a = getAuth();
  if (!tk) return Promise.resolve(null);
  if (!a || !a.refresh_token || !a.expires_at || a.expires_at > Date.now() + 60000) return Promise.resolve(tk);
  if (refreshing) return refreshing;
  var gone = function () { clearToken(); lostSignIn = true; pill(); return null; };
  refreshing = fetch(AUTH_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: a.refresh_token }), cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' })
    .then(function (r) {
      if (!r.ok) { return r.status >= 500 ? tk : gone(); } // a server fault says nothing about the sign-in
      return r.json().then(function (d) {
        if (!d || typeof d.token !== 'string' || !d.token) return gone();
        storeToken(d.token, { expires_at: Number(d.expires_at) || 0, refresh_token: d.refresh_token || a.refresh_token });
        return d.token;
      });
    }, function () { return tk; }) // no connection: try the old token; GitHub's answer decides
    .then(function (v) { refreshing = null; return v; }, function () { refreshing = null; return tk; });
  return refreshing;
}
S.ensureToken = ensureToken;
/* Replay waiting jobs, oldest first, through runJob. A job leaves the queue only after its commit (or Cancel on its card); a stale,
   unknown-baseline or unknown-ids outcome shows runJob's card and keeps the job. */
function doDrain() {
  var once = function () {
    if (navigator.onLine === false) return;
    return store.queue().then(function (q) {
      var job = q.filter(function (j) { return !deferred[j.id]; })[0];
      if (!job) return;
      var gone = function (then) { return store.dequeue(job.id).then(function (ok) { if (!ok) deferred[job.id] = 1; if (then) then(ok); }); };
      if (typeof job.page !== 'string' || PAGES.indexOf(job.page) < 0 || !job.state || typeof job.state !== 'object') {
        return gone(function (ok) { if (ok) toast('Dropped a waiting edit for a page that cannot be edited.'); }).then(once);
      }
      return ensureToken().then(function (tk) {
        if (!tk) { needSignIn = true; pill(); toast('Sign in to publish your waiting edit.'); return; }
        if (tokenStale()) { toast('Could not refresh your sign-in. Your waiting edit stays queued; the editor will try again in a moment.'); return; } // one attempt per drain: the retry timer tries again
        needSignIn = false; pill();
        return runJob(job, tk, true, true).then(function (r) {
          if (r.cancelled) return gone().then(once); // the person chose to discard it; any draft stays
          if (r.reload) { // runJob's card said so: keep the job and the draft; the job comes back at the next start
            deferred[job.id] = 1;
            return saveDraft(true).then(function () { if (job.page === S.page) loadPage(); }).then(once);
          }
          var snap = JSON.stringify(job.state);
          // dequeue false: still queued; replaying it later merges to no change and clears it, so no second commit
          return gone(function () { if (r.nothing) { if (job.page === S.page) return; return store.getDraft(job.page).then(function (d) { if (d && JSON.stringify(d.state) === snap) return store.clearDraft(job.page); }).catch(function () {}); } onPublished(job, r, tk, snap); }).then(once);
        }, function (e) {
          if (e && e.status === 401) { needSignIn = true; pill(); toast('GitHub did not accept the token. Sign in to publish your waiting edit.'); return; }
          if (e && e.status) { deferred[job.id] = 1; toast('Could not publish the waiting edit: ' + e.message); return once(); }
          // no connection: stays queued; the retry timer, focus, a return to the editor or the online event tries again
        });
      });
    });
  };
  return once();
}
/* Retrying waiting jobs. navigator.onLine can stay true while every request fails (weak mobile data), and an iOS home-screen app
   resumes without reloading, so besides the online event a drain also runs when the editor becomes visible or gets focus, and on a
   timer while jobs wait: S.retry.base, doubling up to S.retry.cap (S.retry is a test hook). A drain asked for while a publish or another
   drain is running is remembered and run when it ends. */
S.retry = { base: 30000, cap: 300000 };
var retryT = 0, retryMs = null, again = false;
function armRetry() {
  clearTimeout(retryT); retryT = 0;
  if (!queuedLive || needSignIn || !store || !G) { retryMs = null; return; } // nothing to retry: the next wait starts from base again
  var wait = retryMs == null ? S.retry.base : retryMs;
  retryT = setTimeout(function () { retryT = 0; drain(); }, wait);
  retryMs = Math.min(wait * 2, S.retry.cap);
}
S.retryState = function () { return { armed: !!retryT, ms: retryMs == null ? S.retry.base : retryMs }; };
function afterBusy() { // a publish or a drain has just ended
  if (again) { again = false; drain(); } else armRetry();
}
function drain() {
  if (draining) { again = true; return draining; }
  if (busy) { again = true; return Promise.resolve(); }
  if (!store || !G) return Promise.resolve();
  busy = true; $('#publish').disabled = true; $('#publishX').disabled = true;
  var run = function () {
    return navigator.locks && navigator.locks.request // one drain at a time across tabs too
      ? navigator.locks.request('sof-edit-drain', { ifAvailable: true }, function (l) { return l ? doDrain() : null; })
      : doDrain();
  };
  draining = refreshQueue().then(run).catch(function () {}).then(function () {
    draining = null; busy = false; $('#publish').disabled = false; $('#publishX').disabled = false; return refreshQueue();
  }).then(afterBusy);
  pill();
  return draining;
}
S.drain = drain;
addEventListener('online', function () { retryMs = null; pill(); drain(); });
document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && queuedN) drain(); });
addEventListener('focus', function () { if (queuedN) drain(); });
addEventListener('offline', pill);
S.save = function () { publish(); }; S.publishJob = runJob;
$('#publish').onclick = function () { publish(); };
/* Promote: live becomes the test page. Unpublished edits go to test first, so test and live always end up the same. */
function promote() {
  if (busy || !S.ready || !armed || !G) return;
  if (!isTest(S.page)) return publish(true);
  if (NO_LIVE(S.page)) return;
  if (!getToken()) return needToken();
  var name = pageName(otherPage(S.page));
  return ask('Promote to live? The live ' + name + ' page becomes exactly this test page' + (isDirty() ? ', with your latest edits (they publish to test first)' : '') + '. Every earlier version stays under Versions.', 'Promote').then(function (go) {
    if (!go) return;
    return Promise.resolve(isDirty() ? publish() : null).then(function () { if (!isDirty()) return publish(true); });
  });
}
$('#publishX').onclick = function () { promote(); };
S.publishOther = function () { return isTest(S.page) ? promote() : publish(true); };

/* ---- page loading ---- */
var pageUrl = function (p) { return '/' + p.replace(/(^|\/)index$/, '$1'); };
function inject(doc, src) {
  return new Promise(function (res) {
    var s = doc.createElement('script'); s.src = src; s.onload = s.onerror = function () { res(); };
    doc.body.appendChild(s);
  });
}
/* The page links its published design CSS (/design/<page>.css, /design/site.css). When main's model for a file is known the editor
   shows it through #sof-live, so that file's link goes off: otherwise a rule the editor has since cleared (Reset, un-bold, hover back
   to Fill) stays in force from the link. A model that is unknown (opened offline) keeps its link, so the published look still shows. */
function designLinksOff(doc, models) {
  if (!models) return;
  [].forEach.call(doc.querySelectorAll('link[rel~=stylesheet][href*="design/"]'), function (l) {
    var site = /(^|\/)design\/site\.css(\?|#|$)/.test(l.getAttribute('href') || '');
    if (site ? models.site : models.page) l.disabled = true;
  });
}
function deletedHome(p) {
  toast('The ' + pgName(p) + ' page is deleted. Opening Home. Restore it from the page list.');
  location.replace('#' + homeOf(p));
}
function loadPage() {
  var p = decodeURIComponent(location.hash.replace(/^#/, ''));
  var known = PAGES.indexOf(p) >= 0;
  if (known && knownPages[nameOf(p)] === 'deleted' && !isHome(p)) return deletedHome(p); // not openable: Home opens instead
  if (known && !isTest(p) && !LIVE_OK) { location.replace('#test/' + p); return; } // hashchange loads the test twin
  $('#pages').hidden = known;
  if (S.preview) { S.preview = false; $('#stage').classList.remove('preview'); $('#pvbar').classList.remove('on'); } // a new page starts as an editor, not a preview
  $('#savedLbl').hidden = true; S.ready = false; armed = false; S.draftsReady = false; clearTimeout(saveT); saveT = 0; showCard(false); pill();
  if (!known) { S.page = ''; drain(); return; }
  S.page = p;
  var my = ++token;
  var pending = Promise.all([store ? store.getDraft(p).catch(function () { return null; }) : null, baseline(p)]); // while the page loads
  pending.then(function (r) {
    knownPages = M.pagesOf(r[1].site);
    if (my === token && knownPages[nameOf(p)] === 'deleted' && !isHome(p)) deletedHome(p); // a cold start on a deleted page's link
    else pgSync();
  });
  fr.addEventListener('load', function onload() {
    fr.removeEventListener('load', onload);
    if (my !== token) return;
    var doc = fr.contentDocument; if (!doc || !doc.body) return;
    SCRIPTS.reduce(function (pr, src) { return pr.then(function () { return my === token ? inject(doc, src) : null; }); }, Promise.resolve())
      .then(function () { return pending; })
      .then(function (r) { // the page starts from design/*.json on main; history's first snapshot is that
        if (my !== token) return;
        var fa = frameApi();
        designLinksOff(doc, r[1].models);
        if (fa && (r[1].page || r[1].site)) fa.load({ page: r[1].page || undefined, site: r[1].site || undefined });
        return inject(doc, HISTORY);
      })
      .then(function () {
        if (my !== token) return;
        S.ready = true; published = false; var fa = frameApi(); pubBase = fa ? JSON.stringify(fa.state()) : null; xBase = pubBase;
        liveBehind = false; S.drawPage(); pill(); checkLive(); if (!$('#ver').hidden) drawVersions();
        startDraft(p, pending, my);
      });
  });
  fr.contentWindow.location.replace(pageUrl(p));
}
function setScreen(v) {
  // No reload: Desktop/Phone is only the iframe's width, and the design CSS media queries follow it live,
  // so the DOM and the model are never torn down (duplicates, deletes and Open by default survive).
  S.screen = v;
  try { localStorage.setItem(LS, v); } catch (e) { /* ignore */ }
  $('#vDesk').setAttribute('aria-pressed', v === 'desktop'); $('#vPhone').setAttribute('aria-pressed', v === 'phone');
  zoom = null; lay();
  try { fr.contentWindow.dispatchEvent(new Event('resize')); } catch (e) { /* frame not ready */ }
  var f = S.ready && frameApi(); if (f) { f.render(); }
  S.drawPage(); pill();
}
$('#vDesk').onclick = function () { setScreen('desktop'); };
$('#vPhone').onclick = function () { setScreen('phone'); };
addEventListener('hashchange', loadPage);
// If the page in the frame ever navigates by itself (a link the editor did not stop, a script), bring the editor back:
// open that page in the editor if it is one we edit, otherwise reload the page being edited. Drafts are kept.
fr.addEventListener('load', function () {
  if (!S.page) return;
  var path; try { path = fr.contentWindow.location.pathname; } catch (e) { return; }
  var key = path.replace(/^\//, '').replace(/\.html$/, ''); if (key === '' || /\/$/.test(key)) key += 'index';
  if (key === S.page) return;
  if (PAGES.indexOf(key) >= 0) location.hash = '#' + key; else loadPage();
});

/* ---- cards ---- */
var frameApi = function () { try { return fr.contentWindow.SOFframe || null; } catch (e) { return null; } };
S.frameApi = frameApi;
/* The inspector's mode, decided here and nowhere else: Preview while the visitor view is on (it wins over everything), else Typing while a block's text is being edited, else Block while blocks are selected, else Page. Each mode's panel file registers
   S.panels[mode] = {head() -> [kicker, title, tail], key() -> string, show()}: show() renders the sections, and runs again only when key()
   changes (a different kind of block, a section that appears or goes), so a control in use is not rebuilt. */
S.panels = {};
S.mode = function () { var f = S.ready && frameApi(); return S.preview ? 'preview' : f && f.editing && f.editing() ? 'typing' : f && f.selected().length ? 'block' : 'page'; };
/* Preview (the top bar's button, Escape, or the panel's Back to editing): the frame stops editing and the page behaves as for a visitor. */
var pvT = 0;
S.setPreview = function (on) {
  on = !!on && S.ready; if (on === S.preview) return;
  var f = frameApi();
  S.preview = on;
  closeAll();
  if (f && f.preview) f.preview(on);
  $('#stage').classList.toggle('preview', on);
  var bar = $('#pvbar'); clearTimeout(pvT); bar.classList.toggle('on', on);
  if (on) pvT = setTimeout(function () { bar.classList.remove('on'); }, 3200);
  addSync(); pill(); S.drawPage();
};
function closeAll() { // a preview starts clean: no card, no open sheet
  S.closeCards(); var I = window.SOFinsp; if (I && narrow()) { I.lock(false); I.close(); } $('#insp').classList.remove('typ');
}
$('#pvBtn').onclick = function () { S.setPreview(!S.preview); };
addEventListener('keydown', function (e) { if (S.preview && e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); S.setPreview(false); } });
var shown = '', autoOpen = false;
S.head = function () { var p = S.panels[S.mode()], h = p && window.SOFinsp && p.head(); if (h) SOFinsp.setHeader(h[0], h[1], h[2]); };
S.drawPage = function () { // every model, selection or screen change comes here
  var m = S.mode(), p = S.panels[m]; if (!p || !window.SOFinsp) return;
  S.head();
  $('#insp').classList.toggle('blk', m === 'block'); // phone: a block panel leaves the block room above the sheet (the Page panel uses the full height)
  var k = m + '|' + (p.key ? p.key() : '');
  if (k !== shown) { shown = k; p.show(); } else SOFinsp.refresh();
};
/* Selecting blocks opens the phone sheet on the Block panel (after the double-tap window, so a double-tap to type still lands on the block
   and a drag is not interrupted); leaving the selection closes it again if the selection opened it. */
var openT = 0;
/* Typing starts or ends (SOFframe.host.typing). Phone: the sheet stays open in its compact Typing form just above the on-screen keyboard
   (kbSync), and folds down again when typing ends. */
S.typing = function (on) {
  clearTimeout(openT); autoOpen = false;
  var I = window.SOFinsp, ph = narrow() && !!I;
  $('#insp').classList.toggle('typ', on && ph);
  if (ph) { if (on) I.lock(true); else { I.lock(false); I.close(); } }
  S.kbSync();
  S.drawPage();
};
S.textChanged = function () { if (S.mode() === 'typing') SOFinsp.refresh(); }; // the selection moved: Bold, Link ... follow it
S.focusLink = function () { if (S.focusLinkField) S.focusLinkField(); }; // set by the Typing panel
/* Phone: lift the sheet by the height the on-screen keyboard takes off the visual viewport (a fixed box stays under it on iOS). */
S.kbSync = function () {
  var vv = window.visualViewport, i = $('#insp'), typ = i.classList.contains('typ'), a = document.activeElement;
  var field = narrow() && !!a && i.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.type !== 'range'; // a field of the sheet has the keyboard: the sheet rises above it too
  var kb = (typ || field) && vv ? Math.max(0, Math.round(innerHeight - vv.offsetTop - vv.height)) : 0;
  i.classList.toggle('kbl', field && !typ);
  i.style.setProperty('--kb', kb + 'px'); i.style.setProperty('--vvh', (vv ? Math.round(vv.height) : innerHeight) + 'px'); S.kb = kb;
};
S.selChanged = function () {
  var was = shown.split('|')[0] || 'page';
  S.drawPage();
  var m = S.mode();
  clearTimeout(openT);
  if (!window.SOFinsp || !narrow()) return;
  if (m === 'block' && !SOFinsp.isOpen()) openT = setTimeout(function () {
    var f = frameApi();
    if (S.mode() !== 'block' || SOFinsp.isOpen() || !f || (f.editing && f.editing()) || (f.dragging && f.dragging())) return;
    autoOpen = true; SOFinsp.open();
  }, 550);
  else if (m === 'page' && was === 'block' && autoOpen) SOFinsp.close();
  if (m === 'page') autoOpen = false;
};
/* ---- cards ---- (the page panel, the old Styles card, lives in page-panel.js and the inspector) */
function sheetSync() { // phone: shrink the board above an open sheet (a card, or the inspector opened)
  var open = pops.filter(function (q) { return !$(q[1]).hidden; })[0], ph = narrow();
  var h = !ph ? 0 : open ? $(open[1]).offsetHeight : window.SOFinsp && SOFinsp.isOpen() ? $('#insp').offsetHeight + (S.kb || 0) : 0;
  document.body.classList.toggle('sheet', h > 0);
  document.body.style.setProperty('--sh', h + 'px');
  try { var fa = fr.contentWindow.SOFframe; if (h && fa && fa.revealSel) fa.revealSel(); } catch (e) { /* frame not ready */ }
}
window.addEventListener('sof-insp', sheetSync);
/* Phone: a field in the sheet (an Info label, a link) takes the keyboard: the sheet rises above it and the field scrolls into view once it is up. */
$('#ib').addEventListener('focusin', function (e) {
  var t = e.target;
  if (!narrow() || !/^(INPUT|TEXTAREA)$/.test(t.tagName) || t.type === 'range') return;
  S.kbSync(); sheetSync();
  [60, 400].forEach(function (ms) { setTimeout(function () { if (document.activeElement === t) t.scrollIntoView({ block: 'nearest' }); }, ms); });
});
$('#ib').addEventListener('focusout', function () { setTimeout(function () { S.kbSync(); sheetSync(); }, 0); });
$('#insp').addEventListener('transitionend', function (e) { if (e.target === this && e.propertyName === 'transform') sheetSync(); });
new ResizeObserver(sheetSync).observe($('#insp'));
/* Desktop popovers: the page list and + Add hang under their own button; the others sit at the bar's right edge (stylesheet). Phone cards are bottom sheets (stylesheet). */
function popPlace(btn, card) {
  card.style.left = card.style.right = '';
  if (narrow() || card.hidden || (btn !== '#addBtn' && btn !== '#pgBtn')) return;
  card.style.right = 'auto';
  card.style.left = Math.max(8, Math.min(innerWidth - card.offsetWidth - 8, $(btn).getBoundingClientRect().left)) + 'px';
}
pops.forEach(function (pr) {
  new ResizeObserver(sheetSync).observe($(pr[1]));
  $(pr[1]).querySelector('.x').onclick = function () { $(pr[0]).click(); };
  $(pr[0]).onclick = function () {
    var open = $(pr[1]).hidden;
    pops.forEach(function (q) { $(q[1]).hidden = true; $(q[0]).setAttribute('aria-expanded', false); });
    $(pr[1]).hidden = !open; $(pr[0]).setAttribute('aria-expanded', open); popPlace(pr[0], $(pr[1]));
    if (open && narrow() && window.SOFinsp) SOFinsp.close(); // one sheet at a time
    var fa = open && frameApi(); if (fa && fa.closeAdd) fa.closeAdd(); // one menu at a time: the frame's + menu closes under a card
    sheetSync();
  };
});
S.closeCards = function () { pops.forEach(function (q) { if (!$(q[1]).hidden) $(q[0]).click(); }); };
/* Page switcher: choosing a page changes the hash, so the usual page load (and its drafts) takes over */
$('#pgList').addEventListener('click', function (e) { if (e.target.closest('a')) $('#pgBtn').click(); });
/* + Add: Text, Heading, Image or Player, below the selected block or at the end of the page */
$('#add .am').addEventListener('click', function (e) {
  var b = e.target.closest('button[data-k]'), f = frameApi(); if (!b || !f) return;
  $('#addBtn').click(); f.insert(b.getAttribute('data-k'));
});
/* Reset everything: asks first (it cannot be undone), then clears every draft and the waiting queue in both stores, and the sign-in */
function resetCard(on) { $('#resetCard').hidden = !on; $('#resetScrim').hidden = !on; }
$('#reset').onclick = function () { resetCard(true); $('#resetCancel').focus(); };
$('#resetCancel').onclick = $('#resetScrim').onclick = function () { resetCard(false); };
$('#resetGo').onclick = function () {
  resetCard(false);
  armed = false; clearTimeout(saveT); saveT = 0;
  var gone = store ? Promise.all(PAGES.map(function (p) { return store.clearDraft(p); }).concat([store.clearQueue ? store.clearQueue() : null])) : Promise.resolve();
  gone.catch(function () {}).then(function () { try {
    Object.keys(localStorage).filter(function (k) { return k.indexOf('sof-edit') === 0; }).forEach(function (k) { localStorage.removeItem(k); });
  } catch (e) { /* ignore */ }
  location.reload(); });
};
PAGES.filter(function (p) { return LIVE_OK || isTest(p); }).forEach(function (p) {
  var a = document.createElement('a'); a.href = '#' + p; a.textContent = LIVE_OK ? p : pageName(p.slice(5)); $('#pages').appendChild(a);
});
pgSync();

/* ---- Versions: every commit that touched the page on main (test or live), newest first. Restore copies a version into the test
   page (live is untouched until Promote), so going back is always possible and live still has one way in. ---- */
var verOf = 'test';
function verPage() { var p = S.page || ''; return verOf === 'test' ? (isTest(p) ? p : 'test/' + p) : (isTest(p) ? p.slice(5) : p); }
function when(d) { try { return new Date(d).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch (e) { return d; } }
function drawVersions() {
  var ul = $('#verList'); ul.textContent = '';
  $('#verTest').setAttribute('aria-pressed', verOf === 'test'); $('#verLive').setAttribute('aria-pressed', verOf === 'live');
  if (!S.page || !G) return;
  var tk = getToken(), vp = verPage(), P = G.paths(vp), my = S.page + verOf;
  var msg = function (t) { var li = document.createElement('li'); li.className = 'vm'; li.textContent = t; ul.appendChild(li); };
  if (!tk) return msg('Sign in (in the ? card) to see versions.');
  msg('Loading…');
  G.history([P.html, P.pageJson, P.siteJson], tk, 30).then(function (vs) {
    if (my !== S.page + verOf) return;
    ul.textContent = '';
    if (!vs.length) return msg('No versions found.');
    vs.forEach(function (v, i) {
      var li = document.createElement('li'), t = document.createElement('span'), a = document.createElement('a'), b = document.createElement('button');
      t.innerHTML = '<b></b><br><small></small>'; t.querySelector('b').textContent = when(v.date) + (i === 0 ? ' · now' : '');
      t.querySelector('small').textContent = v.msg;
      a.href = v.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'View';
      b.type = 'button'; b.className = 'btn'; b.textContent = i === 0 && verOf === 'test' ? 'Current' : 'Restore'; b.disabled = i === 0 && verOf === 'test';
      b.onclick = function () { restore(vp, v); };
      li.appendChild(t); li.appendChild(a); li.appendChild(b); ul.appendChild(li);
    });
  }, function () { msg('Could not load versions. Check your connection.'); });
}
function restore(from, v) {
  if (busy || !S.ready || !G) return;
  var tk = getToken(); if (!tk) return needToken();
  var page = S.page, to = isTest(page) || !LIVE_OK ? (isTest(page) ? page : 'test/' + page) : page;
  ask('Restore the test ' + pageName(to.slice(5)) + ' page to the ' + (isTest(from) ? 'test' : 'live') + ' version from ' + when(v.date) + '? Unpublished edits on this page are dropped. Live changes only when you Promote.', 'Restore').then(function (go) {
    if (!go) return;
    busy = true;
    return runJob({ page: to, from: from, fromRef: v.sha, raw: true, state: {}, message: 'Restore ' + to + ' to ' + (isTest(from) ? '' : 'live ') + v.sha.slice(0, 7) }, tk, false).then(function (r) {
      if (r.cancelled) return;
      if (r.nothing) return toast('The test page is already this version');
      armed = false; clearTimeout(saveT); saveT = 0;
      return (store ? store.clearDraft(to).catch(function () {}) : Promise.resolve()).then(function () {
        toast('Restored. Promote to put it live.', r.url);
        if (page === S.page) loadPage();
      });
    }).catch(function (e) { toast('Could not restore: ' + ((e && e.message) || 'no connection')); });
  }).then(function () { busy = false; afterBusy(); });
}
$('#verTest').onclick = function () { verOf = 'test'; drawVersions(); };
$('#verLive').onclick = function () { verOf = 'live'; drawVersions(); };
$('#verBtn').addEventListener('click', function () { if (!$('#ver').hidden) drawVersions(); });

new ResizeObserver(lay).observe(stage);
if (window.visualViewport) { // phone: the keyboard opening or closing moves the bottom of the visible board; the docked bar follows it
  var vvB = null, vvMove = function () {
    S.kbSync(); sheetSync();
    var v = S.visible(), b = v && Math.round(v.b);
    if (b === vvB) return; vvB = b;
    try { var fa = fr.contentWindow.SOFframe; if (v && fa) fa.redraw(); } catch (e) { /* frame not ready */ }
  };
  visualViewport.addEventListener('resize', vvMove); visualViewport.addEventListener('scroll', vvMove);
}
$('#vDesk').setAttribute('aria-pressed', screen === 'desktop'); $('#vPhone').setAttribute('aria-pressed', screen === 'phone');
lay();
window.SOFshell = S;
loadPage();
refreshQueue();
if ('serviceWorker' in navigator) { // offline editor: only /edit/ registers the worker (sw.js, scope /); public pages never do
  var reg = function () { navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () { /* no worker: online-only */ }); };
  if (document.readyState === 'complete') reg(); else addEventListener('load', reg);
}
})();
