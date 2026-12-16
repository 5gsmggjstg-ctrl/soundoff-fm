/* GitHub access and the publish builder. Only the owner's repo, branch main (production).
   read/headSha/commit talk to the REST API with a token; build() turns an editor state into the files to commit and is pure
   (DOM parsing is injected), so a queued job {page, state, baseSha} can be rebuilt and replayed later (Task 11).
   Browser: window.SOF.github. Node: module.exports. */
(function () {
'use strict';
var API = 'https://api.github.com/repos/5gsmggjstg-ctrl/soundoff-fm';
var OWNER = '5gsmggjstg-ctrl';
var node = typeof module !== 'undefined' && module.exports;
function dep(n) { return node ? require('./' + n + '.js') : window.SOF[n]; }

function fail(r, j) {
  var e = new Error((j && j.message) || ('GitHub answered ' + r.status));
  e.status = r.status; return e;
}
function call(method, path, token, body) {
  var h = { Accept: 'application/vnd.github+json' };
  if (token) h.Authorization = 'Bearer ' + token;
  if (body) h['Content-Type'] = 'application/json';
  // no-store: GitHub answers authenticated GETs with Cache-Control: private, max-age=60, so a cached head would be up to a minute old
  // (a second publish within a minute would then see a false "Changed on GitHub" and fail as not a fast forward)
  return fetch(path.charAt(0) === '@' ? 'https://api.github.com' + path.slice(1) : API + path, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' }).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (j) { return { r: r, j: j }; });
  });
}
function ok(x) { if (!x.r.ok) throw fail(x.r, x.j); return x.j; }
function enc(s) { var b = new TextEncoder().encode(s), o = ''; for (var i = 0; i < b.length; i++) o += String.fromCharCode(b[i]); return btoa(o); }
function dec(b) { var o = atob(String(b).replace(/\s/g, '')), u = new Uint8Array(o.length); for (var i = 0; i < o.length; i++) u[i] = o.charCodeAt(i); return new TextDecoder().decode(u); }
function stale() { var e = new Error('Changed on GitHub since you opened it'); e.stale = true; return e; }

/* {text, sha} of a file at ref (default main); null when it does not exist */
function read(path, token, ref) {
  return call('GET', '/contents/' + path.split('/').map(encodeURIComponent).join('/') + '?ref=' + encodeURIComponent(ref || 'main'), token).then(function (x) {
    if (x.r.status === 404) return null;
    var j = ok(x); return { text: dec(j.content || ''), sha: j.sha };
  });
}
function headSha(token) { return call('GET', '/git/ref/heads/main', token).then(function (x) { return ok(x).object.sha; }); }
/* login of the account a token belongs to */
function login(token) { return call('GET', '@/user', token).then(function (x) { return ok(x).login; }); }

/* One commit on main with every file, on top of parentSha. A 422 on the ref update means main moved: if the move touched none of
   our paths, build the same commit on the new head; otherwise throw {stale:true}. */
function commit(o) {
  var token = o.token, files = o.files;
  var blobs = Promise.all(files.map(function (f) {
    if (f.delete) return Promise.resolve({ path: f.path, sha: null }); // a deleted file: a tree entry with sha null, no blob
    return call('POST', '/git/blobs', token, { content: f.b64 != null ? f.b64 : enc(f.text), encoding: 'base64' }).then(function (x) { return { path: f.path, sha: ok(x).sha }; });
  }));
  function attempt(parent, left) {
    return blobs.then(function (bl) {
      return call('GET', '/git/commits/' + parent, token).then(function (x) {
        return call('POST', '/git/trees', token, {
          base_tree: ok(x).tree.sha,
          tree: bl.map(function (b) { return { path: b.path, mode: '100644', type: 'blob', sha: b.sha }; })
        });
      }).then(function (x) {
        return call('POST', '/git/commits', token, { message: o.message, tree: ok(x).sha, parents: [parent] });
      }).then(function (x) {
        var c = ok(x);
        return call('PATCH', '/git/refs/heads/main', token, { sha: c.sha, force: false }).then(function (u) {
          if (u.r.ok) return { sha: c.sha, url: c.html_url || ('https://github.com/' + OWNER + '/soundoff-fm/commit/' + c.sha) };
          if (u.r.status !== 422 || left <= 0) throw fail(u.r, u.j);
          return headSha(token).then(function (nh) {
            if (nh === parent) throw fail(u.r, u.j);
            return call('GET', '/compare/' + parent + '...' + nh, token).then(function (cx) {
              var changed = ok(cx).files || [];
              if (changed.length >= 300 || changed.some(function (f) { return files.some(function (g) { return g.path === f.filename; }); })) throw stale();
              return attempt(nh, left - 1);
            });
          });
        });
      });
    });
  }
  return o.parentSha ? attempt(o.parentSha, 3) : headSha(token).then(function (h) { return attempt(h, 3); });
}

/* repo paths of a page's five files; test pages stay under test/ */
function paths(page) {
  var t = page.indexOf('test/') === 0, pre = t ? 'test/' : '', name = t ? page.slice(5) : page;
  return {
    html: page + '.html', pageJson: pre + 'design/' + name + '.json', pageCss: pre + 'design/' + name + '.css',
    siteJson: pre + 'design/site.json', siteCss: pre + 'design/site.css'
  };
}

function isEmpty(o) { return !o || Object.keys(o).length === 0; }
function tidyPage(M, m) {
  m = JSON.parse(JSON.stringify(m || M.emptyPage())); m.v = 1;
  ['desktop', 'phone', 'fmt'].forEach(function (k) { if (isEmpty(m[k])) delete m[k]; });
  if (!m.groups || !m.groups.length) delete m.groups;
  return m;
}
function tidySite(M, s) {
  s = JSON.parse(JSON.stringify(s || M.emptySite())); s.v = 1;
  if (s.styles) ['desktop', 'phone'].forEach(function (k) { if (isEmpty(s.styles[k])) delete s.styles[k]; });
  if (isEmpty(s.styles)) delete s.styles;
  if (isEmpty(s.ix)) delete s.ix;
  if (isEmpty(s.pages)) delete s.pages;
  if (s.margins) ['desktop', 'phone'].forEach(function (k) { if (isEmpty(s.margins[k])) delete s.margins[k]; });
  if (isEmpty(s.margins)) delete s.margins;
  return s;
}
function parseJSON(t) { try { return JSON.parse(t); } catch (e) { return null; } }

/* job {page, state}; cur {html, pageJson, pageCss, siteJson, siteCss}: each file's text on main, null when absent;
   parse(htmlText) -> Document. Returns {files:[{path, text}] (changed only), unknown:[text-edit ids not in the page]}.
   JSON files compare by meaning (so `{"v":1}` equals an empty model); CSS compares as text, an absent file counts as empty. */
/* data: URLs of images and audio added in the editor become files under media/, named by their content, and the page points at
   them: {path, b64} entries go to commit() as they are */
var EXT = { jpeg: 'jpg', 'svg+xml': 'svg', mpeg: 'mp3', mp3: 'mp3', 'x-wav': 'wav', wav: 'wav', 'x-m4a': 'm4a', mp4: 'm4a', aac: 'aac', ogg: 'ogg', webp: 'webp', png: 'png', gif: 'gif' };
function fnv(s) { var h = 0x811c9dc5; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return ('0000000' + h.toString(16)).slice(-8); }
function media(text, files) {
  return text.replace(/\b(src)="data:(image|audio)\/([a-z0-9.+-]+);base64,([A-Za-z0-9+\/=]+)"/g, function (m, at, kind, sub, b64) {
    var p = 'media/' + fnv(b64) + b64.length.toString(36) + '.' + (EXT[sub] || sub.replace(/[^a-z0-9]/g, ''));
    if (!files.some(function (f) { return f.path === p; })) files.push({ path: p, b64: b64 });
    return at + '="/' + p + '"';
  });
}
function build(job, cur, parse) {
  var M = dep('model'), SER = dep('serialize'), ST = dep('struct'), P = paths(job.page), s = job.state || {}, out = [], unknown = [];
  function add(path, text, old) { if (text !== old) out.push({ path: path, text: text }); }

  var src = cur.html, edits = {};
  if (src != null) {
    var probe = parse(src), ids = {};
    ST.apply(probe, s.struct);
    [].forEach.call(probe.querySelectorAll('[data-b]'), function (e) { ids[e.getAttribute('data-b')] = 1; });
    Object.keys(s.text || {}).forEach(function (id) { if (ids[id]) edits[id] = s.text[id]; else unknown.push(id); });
    var plain = parse(src), moved = SER.cleanBodyHTML(probe) !== SER.cleanBodyHTML(plain); // did the structure change anything?
    if (Object.keys(edits).length || moved) {
      var files = [], html = media(SER.applyTextEdits(src, edits, function (t) { var d = parse(t); ST.apply(d, s.struct); return d; }), files);
      if (html !== src) { add(P.html, html, src); files.forEach(function (f) { out.push(f); }); }
    }
  }
  var kindOf = function (id) {
    var d = kindOf.doc, e = d && d.querySelector('[data-b="' + String(id).replace(/["\\]/g, '\\$&') + '"]'), t = e && e.tagName;
    return t === 'H1' ? 'heading' : t === 'DETAILS' ? 'sub' : t === 'P' ? 'body' : null;
  };
  if (src != null) { kindOf.doc = parse(src); ST.apply(kindOf.doc, s.struct); }

  /* design: with a known baseline (the models the editor started from) main's copy is merged with the editor's changes (M.merge3),
     and the CSS is regenerated from the merged model. With an unknown baseline the editor cannot tell what main holds: a design file
     the editor did not touch is left alone, one it did touch over a non-empty main is not written and is reported in `blind`. */
  var basis = job.basis || {}, blind = [];
  function design(kind, mine, base, curJson, curCss, emptyM, jsonPath, cssPath, tidy, css, emptyCss) {
    var theirs = curJson == null ? null : parseJSON(curJson), model;
    if (base) model = M.merge3(base, mine || emptyM(), theirs && typeof theirs === 'object' ? theirs : emptyM());
    else {
      var empty = M.stringify(tidy(M, emptyM())) === M.stringify(tidy(M, mine));
      var mainEmpty = !theirs || M.stringify(tidy(M, theirs)) === M.stringify(tidy(M, emptyM()));
      if (empty) return;                                  // nothing the editor changed
      if (!mainEmpty && M.stringify(tidy(M, theirs)) !== M.stringify(tidy(M, mine))) { blind.push(kind); return; }
      model = mine;
    }
    if (M.stringify(tidy(M, theirs && typeof theirs === 'object' ? theirs : emptyM())) !== M.stringify(tidy(M, model))) out.push({ path: jsonPath, text: M.stringify(tidy(M, model)) });
    add(cssPath, css(model), curCss == null ? emptyCss : curCss);
  }
  design('page', s.page, basis.page, cur.pageJson, cur.pageCss, M.emptyPage, P.pageJson, P.pageCss, tidyPage,
    function (m) { return M.pageCSS(m, kindOf); }, M.pageCSS(M.emptyPage()));
  design('site', s.site, basis.site, cur.siteJson, cur.siteCss, M.emptySite, P.siteJson, P.siteCss, tidySite,
    function (m) { return M.siteCSS(m); }, M.siteCSS(M.emptySite()));
  return { files: out, unknown: unknown, blind: blind };
}

/* Every saved version of a page: the commits on main that touched any of its files (newest first, at most n).
   [{sha, date, msg, url}]; a path GitHub will not list is skipped. */
function history(files, token, n) {
  n = n || 30;
  return Promise.all(files.map(function (f) {
    return call('GET', '/commits?sha=main&per_page=' + n + '&path=' + encodeURIComponent(f), token).then(function (x) { return x.r.ok && Array.isArray(x.j) ? x.j : []; }, function () { return []; });
  })).then(function (ls) {
    var seen = {}, out = [];
    ls.forEach(function (l) { l.forEach(function (c) {
      if (!c || !c.sha || seen[c.sha]) return; seen[c.sha] = 1;
      var cm = c.commit || {}, who = cm.committer || cm.author || {};
      out.push({ sha: c.sha, date: who.date || '', msg: String(cm.message || '').split('\n')[0], url: c.html_url || ('https://github.com/' + OWNER + '/soundoff-fm/commit/' + c.sha) });
    }); });
    return out.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; }).slice(0, n);
  });
}

/* ---- hidden and deleted pages (site.pages, see model.js): the files that follow from it, built into the same commit ---- */
var NOINDEX = '<meta name="robots" content="noindex">';
function hasNoindex(t) { return t.indexOf(NOINDEX) >= 0; }
function addNoindex(t) { return hasNoindex(t) ? t : t.replace(/<head(\s[^>]*)?>\n?/, function (m) { return m + NOINDEX + '\n'; }); }
function dropNoindex(t) { return t.replace(NOINDEX + '\n', '').replace(NOINDEX, ''); }
/* the file as it was just before the commit that last touched it (the one that deleted it); null when it never existed */
function lastVersion(path, token) {
  return call('GET', '/commits?sha=main&per_page=1&path=' + encodeURIComponent(path), token).then(function (x) {
    var l = x.r.ok && Array.isArray(x.j) ? x.j : [];
    if (!l.length || !l[0].sha) return null;
    return call('GET', '/git/commits/' + l[0].sha, token).then(function (y) {
      var par = ok(y).parents || [];
      return par.length ? read(path, token, par[0].sha) : null;
    });
  });
}
/* o: {token, head, files (what the commit writes), pages (page paths of the target: test pages on a test publish, live pages on Promote),
   finalJson (the target's design/site.json after this commit), prevJson (as on main now), live (the target is the live site)}.
   Returns the files with the follow-ups added. Only the target's pages are touched, and only where the pages map says so:
   deleted -> the page's html and design files are deleted; was deleted, no longer -> recreated from the last version before the delete
   (nothing if it never existed there); hidden -> noindex in the html (a live page that was hidden and is not any more loses it; a test page never does). */
function reconcile(o) {
  var M = dep('model'), fin = M.pagesOf(parseJSON(o.finalJson)), prev = M.pagesOf(parseJSON(o.prevJson)), files = o.files.slice();
  var at = function (path) { for (var i = 0; i < files.length; i++) if (files[i].path === path) return files[i]; return null; };
  var put = function (path, f) { files = files.filter(function (x) { return x.path !== path; }); files.push(f); };
  var chain = Promise.resolve();
  o.pages.forEach(function (page) {
    var name = page.replace(/^test\//, ''), P = paths(page), st = fin[name], was = prev[name];
    var step = function (fn) { chain = chain.then(fn); };
    if (st === 'deleted') {
      ['html', 'pageJson', 'pageCss'].forEach(function (k) {
        step(function () { return read(P[k], o.token, o.head).then(function (r) { if (r) put(P[k], { path: P[k], delete: true }); else if (at(P[k])) files = files.filter(function (x) { return x.path !== P[k]; }); }); });
      });
      return;
    }
    if (was === 'deleted') {
      ['html', 'pageJson', 'pageCss'].forEach(function (k) {
        step(function () {
          if (at(P[k])) return;
          return read(P[k], o.token, o.head).then(function (r) { return r ? null : lastVersion(P[k], o.token); }).then(function (v) { if (v) put(P[k], { path: P[k], text: v.text }); });
        });
      });
    }
    if (st === 'hidden' || (was === 'hidden' && o.live)) {
      step(function () {
        var f = at(P.html), cur = f && !f.delete ? Promise.resolve(f.text) : read(P.html, o.token, o.head).then(function (r) { return r && r.text; });
        return cur.then(function (t) {
          if (t == null) return;
          var n = st === 'hidden' ? addNoindex(t) : dropNoindex(t);
          if (n !== t) put(P.html, { path: P.html, text: n });
        });
      });
    }
  });
  return chain.then(function () { return files; });
}

var api = { NOINDEX: NOINDEX, reconcile: reconcile, OWNER: OWNER, media: media, read: read, headSha: headSha, commit: commit, paths: paths, build: build, login: login, history: history };
if (node) module.exports = api; else { window.SOF = window.SOF || {}; window.SOF.github = api; }
})();
