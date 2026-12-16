/* The page list (#pgCard): every test page with its menu state, and each page's ⋯ actions: Hide from menu / Show in menu, Delete.
   Deleted pages are listed under Deleted with Restore (and Remove from live while a live copy still exists).
   Every action is one commit on main, made only to the test pages; live changes only through Promote, except Remove from live, which
   only ever follows a Delete on test. Every earlier version stays in Git, and Restore brings a deleted page back.
   Text helpers: lib/pageops.js. Uses window.SOFshell (S). */
(function () {
'use strict';
var S = window.SOFshell, G = window.SOF && window.SOF.github, O = window.SOF && window.SOF.pageops;
if (!S || !O) return;
var $ = function (s) { return document.querySelector(s); };
var list = $('#pgList');
var st = {}; // page -> {s: 'shown' | 'hidden' | 'gone', live: true | false | undefined}
var openRow = ''; // the page whose actions are showing
var HOME = function (p) { return /(^|\/)index$/.test(p); };
var pages = function () { return S.PAGES.filter(function (p) { return S.LIVE_OK || S.isTest(p); }); };

function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
function draw() {
  list.textContent = '';
  var gone = [];
  pages().forEach(function (p) {
    var s = st[p] || {};
    if (s.s === 'gone') { gone.push(p); return; }
    var row = el('div', 'pgr'), a = el('a'), nm = el('span', '', S.pgName(p));
    a.href = '#' + p; a.appendChild(nm);
    if (s.s === 'hidden') { var tg = el('small', 'tag', 'Hidden'); tg.title = 'Not in the menu. Reachable by its address, never indexed.'; a.appendChild(tg); }
    if (p === S.page) a.setAttribute('aria-current', 'page');
    row.appendChild(a);
    if (!HOME(p) && !S.LIVE_OK) {
      var m = el('button', 'pgm', '⋯'); m.type = 'button'; m.setAttribute('data-p', p);
      m.setAttribute('aria-label', S.pgName(p) + ' options'); m.setAttribute('aria-expanded', String(openRow === p));
      row.appendChild(m);
    }
    list.appendChild(row);
    if (openRow === p) {
      var acts = el('div', 'pga');
      acts.appendChild(act(s.s === 'hidden' ? 'show' : 'hide', s.s === 'hidden' ? 'Show in menu' : 'Hide from menu', p));
      acts.appendChild(act('del', 'Delete page…', p, 'dng'));
      list.appendChild(acts);
    }
  });
  if (gone.length) {
    list.appendChild(el('b', 'pgh', 'Deleted'));
    gone.forEach(function (p) {
      var row = el('div', 'pgr gone'); row.appendChild(el('span', '', S.pgName(p)));
      row.appendChild(act('restore', 'Restore', p));
      if (st[p].live) row.appendChild(act('unlive', 'Remove from live', p, 'dng'));
      list.appendChild(row);
    });
  }
}
function act(k, label, p, cls) { var b = el('button', 'pgact' + (cls ? ' ' + cls : ''), label); b.type = 'button'; b.setAttribute('data-act', k); b.setAttribute('data-p', p); return b; }

/* What each page is now: from GitHub when signed in (no deploy delay), else from the site itself. */
var loading = null;
function textOf(path, tk) {
  if (tk) return G.read(path, tk).then(function (x) { return x ? x.text : null; });
  return fetch('/' + path.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, ''), { cache: 'no-store' }).then(function (r) { return r.status === 404 ? null : r.ok ? r.text() : undefined; });
}
function refresh() {
  if (S.LIVE_OK || !G) return Promise.resolve();
  var tk = S.getToken(), my = loading = {};
  return Promise.all(pages().map(function (p) {
    return textOf(G.paths(p).html, tk).then(function (t) {
      if (t === undefined) return;
      var s = { s: t === null ? 'gone' : O.isHidden(t) ? 'hidden' : 'shown' };
      if (s.s !== 'gone' || !tk) return { p: p, s: s };
      // missing: deleted only if it was ever there (a page with no history is left as it is listed)
      return G.history([G.paths(p).html], tk, 1).then(function (vs) {
        if (!vs.length) return null;
        if (S.NO_LIVE(p)) return { p: p, s: s };
        return G.read(G.paths(S.otherPage(p)).html, tk).then(function (x) { s.live = !!x; return { p: p, s: s }; });
      });
    }).catch(function () { return null; });
  })).then(function (rs) {
    if (my !== loading) return;
    rs.forEach(function (r) { if (r) st[r.p] = r.s; });
    draw(); away();
  });
}
/* a deleted page opened by its address (a bookmark, an old link): open its Home instead */
function away() {
  var p = S.page;
  if (!p || !st[p] || st[p].s !== 'gone' || HOME(p)) return;
  S.toast(S.pgName(p) + ' is deleted. Restore it from the page list.');
  location.hash = '#' + p.replace(/[^/]+$/, 'index');
}
addEventListener('hashchange', function () { setTimeout(away, 0); });
S.pageStates = function () { return JSON.parse(JSON.stringify(st)); }; // test hook
S.refreshPages = refresh;
$('#pgBtn').addEventListener('click', function () { if (!$('#pgCard').hidden) { openRow = ''; draw(); refresh(); } });

list.addEventListener('click', function (e) {
  var m = e.target.closest('.pgm');
  if (m) { var p = m.getAttribute('data-p'); openRow = openRow === p ? '' : p; draw(); var f = list.querySelector('.pga button'); if (f) f.focus(); return; }
  var b = e.target.closest('.pgact'); if (!b) return;
  var k = b.getAttribute('data-act'), q = b.getAttribute('data-p');
  ({ hide: function () { menu(q, true); }, show: function () { menu(q, false); }, del: function () { del(q); }, restore: function () { restore(q); }, unlive: function () { unlive(q); } })[k]();
});

/* ---- actions ---- */
/* Before an action that rewrites the open page's file: its unpublished edits go to test first (as Promote does), so nothing is lost
   and the editor reloads from the new file afterwards. */
function prep(touches) {
  if (navigator.onLine === false) { S.toast('Pages can be hidden, deleted or restored only with a connection.'); return Promise.resolve(null); }
  var tk = S.getToken(); if (!tk) { S.needToken(); return Promise.resolve(null); }
  if (S.page && touches.indexOf(S.page) >= 0 && S.isDirty()) return Promise.resolve(S.publish()).then(function () { return S.isDirty() ? null : S.ensureToken(); });
  return S.ensureToken();
}
function finish(r, touched, msg) {
  if (!r) return;
  openRow = '';
  if (r.url !== undefined) S.toast(msg, r.url); else S.toast(msg);
  return refresh().then(function () {
    if (touched.indexOf(S.page) >= 0) S.reload();
  });
}
function failed(what) {
  return function (e) { S.toast(e && e.stale ? 'Changed on GitHub while ' + what + '. Try again.' : 'Could not ' + what + ': ' + ((e && e.message) || 'no connection')); };
}
/* the menus of p's group (its own included) with every link to p hidden or shown; files to commit */
function menuFiles(p, on, tk, head, ownMark) {
  var grp = O.group(p, S.PAGES);
  return Promise.all(grp.map(function (q) { return G.read(G.paths(q).html, tk, head); })).then(function (rs) {
    var files = [];
    rs.forEach(function (x, i) {
      if (!x) return;
      var t = O.setLinks(x.text, p, on);
      if (grp[i] === p && ownMark) t = O.setMark(t, on, false);
      if (t !== x.text) files.push({ path: G.paths(grp[i]).html, text: t });
    });
    return { files: files, touched: grp };
  });
}
function menu(p, on) {
  var grp = O.group(p, S.PAGES);
  return prep(grp).then(function (tk) {
    if (!tk) return;
    return S.run(function () {
      return G.headSha(tk).then(function (head) {
        return menuFiles(p, on, tk, head, true).then(function (m) {
          if (!m.files.length) return { touched: [] };
          return G.commit({ files: m.files, message: (on ? 'Hide ' : 'Show ') + p + (on ? ' from' : ' in') + ' the menu from the art-board editor', parentSha: head, token: tk })
            .then(function (c) { c.touched = grp; return c; });
        });
      }).then(function (c) {
        st[p] = { s: on ? 'hidden' : 'shown' };
        return finish(c, c.touched, S.pgName(p) + (on ? ' is hidden from the menu.' : ' is back in the menu.') + (S.NO_LIVE(p) ? '' : on ? ' Promote it to hide it on live too.' : ' Promote it to show it on live too.'));
      }, failed(on ? 'hiding the page' : 'showing the page'));
    });
  });
}
function designFiles(p, tk, ref) {
  var P = G.paths(p);
  return Promise.all([G.read(P.html, tk, ref), G.read(P.pageJson, tk, ref), G.read(P.pageCss, tk, ref)]).then(function (r) {
    return [[P.html, r[0]], [P.pageJson, r[1]], [P.pageCss, r[2]]];
  });
}
function del(p) {
  var name = S.pgName(p), live = !S.NO_LIVE(p);
  return S.ask('Delete the ' + name + ' page from the test site? Its menu links are hidden too.' + (live ? ' The live site stays as it is until you choose Remove from live.' : '') + ' You can bring it back with Restore under Deleted.', 'Delete').then(function (go) {
    if (!go) return;
    var grp = O.group(p, S.PAGES);
    return prep(grp).then(function (tk) {
      if (!tk) return;
      return S.run(function () {
        return G.headSha(tk).then(function (head) {
          return Promise.all([designFiles(p, tk, head), menuFiles(p, true, tk, head, false)]).then(function (x) {
            var files = x[1].files.filter(function (f) { return f.path !== G.paths(p).html; });
            x[0].forEach(function (f) { if (f[1]) files.push({ path: f[0], del: true }); });
            if (!files.length) return { touched: [] };
            return G.commit({ files: files, message: 'Delete ' + p + ' from the art-board editor', parentSha: head, token: tk }).then(function (c) { c.touched = grp; return c; });
          });
        }).then(function (c) {
          return S.forget(p).then(function () {
            if (S.page === p) location.hash = '#' + p.replace(/[^/]+$/, 'index');
            return finish(c, c.touched.filter(function (q) { return q !== p; }), name + ' is deleted from the test site.');
          });
        }, failed('deleting the page'));
      });
    });
  });
}
/* Restore: the files as they were just before the commit that deleted them; the page comes back hidden (its menu links were hidden
   at Delete), and Show in menu brings the links back. */
function restore(p) {
  var name = S.pgName(p);
  return prep([p]).then(function (tk) {
    if (!tk) return;
    return S.run(function () {
      var P = G.paths(p);
      return G.history([P.html], tk, 1).then(function (vs) {
        if (!vs.length) throw new Error('no earlier version found');
        return G.parent(vs[0].sha, tk);
      }).then(function (before) {
        if (!before) throw new Error('no earlier version found');
        return Promise.all([G.headSha(tk), designFiles(p, tk, before)]);
      }).then(function (x) {
        var files = [];
        x[1].forEach(function (f) { if (f[1]) files.push({ path: f[0], text: f[0] === P.html ? O.setMark(f[1].text, true, false) : f[1].text }); });
        if (!files.length) throw new Error('no earlier version found');
        return G.commit({ files: files, message: 'Restore ' + p + ' (hidden from the menu) from the art-board editor', parentSha: x[0], token: tk });
      }).then(function (c) {
        st[p] = { s: 'hidden' };
        return finish(c, [], name + ' is back on the test site, hidden from the menu. Show it from its ⋯.');
      }, failed('restoring the page'));
    });
  });
}
/* Remove from live: only for a page already deleted on test, so live follows test as Promote would. */
function unlive(p) {
  var q = S.otherPage(p), name = S.pgName(p);
  if (S.NO_LIVE(p)) return;
  return S.ask('Remove the live ' + name + ' page? Visitors will get “not found” at ' + O.href(q) + ', and its links in the live menus are hidden. Restore on test, then Promote, brings it back.', 'Remove from live').then(function (go) {
    if (!go) return;
    return prep([]).then(function (tk) {
      if (!tk) return;
      return S.run(function () {
        return G.headSha(tk).then(function (head) {
          return Promise.all([designFiles(q, tk, head), menuFiles(q, true, tk, head, false)]).then(function (x) {
            var files = x[1].files.filter(function (f) { return f.path !== G.paths(q).html; });
            x[0].forEach(function (f) { if (f[1]) files.push({ path: f[0], del: true }); });
            if (!files.length) return {};
            return G.commit({ files: files, message: 'Remove ' + q + ' from live (deleted on test) from the art-board editor', parentSha: head, token: tk });
          });
        }).then(function (c) {
          if (st[p]) st[p].live = false;
          return finish(c, [], name + ' is removed from the live site.');
        }, failed('removing the live page'));
      });
    });
  });
}
draw();
refresh();
})();
