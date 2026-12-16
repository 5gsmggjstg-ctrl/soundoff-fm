/* The page list (#pgCard): every test page with its menu state, and each page's ⋯ actions: Hide from menu / Show in menu, Duplicate,
   Delete (with a redirect for its old address). Deleted pages are listed under Deleted with Restore (and Remove from live while a live
   copy still exists). "Menu and footer" edits the menu (names, order) and the footer line once for every page of the site.
   Every action is one commit on main, made only to the test pages; live changes only through Promote, except Remove from live, which
   only ever follows a Delete on test. Every action's toast has Undo, and every earlier version stays in Git.
   Text helpers: lib/pageops.js. Uses window.SOFshell (S). */
(function () {
'use strict';
var S = window.SOFshell, G = window.SOF && window.SOF.github, O = window.SOF && window.SOF.pageops;
if (!S || !O) return;
var $ = function (s) { return document.querySelector(s); };
var list = $('#pgList');
var st = {}; // page -> {s: 'shown' | 'hidden' | 'gone', live: true | false | undefined}
var openRow = ''; // the page whose actions are showing
var view = 'list'; // 'list' | 'menu' (the Menu and footer editor) | 'dup:<page>' (naming a copy)
var HOME = function (p) { return /(^|\/)index$/.test(p); };
var pages = function () { return S.PAGES.filter(function (p) { return S.LIVE_OK || S.isTest(p); }); };
var MANIFEST = 'test/design/pages.json'; // {"pages": {"test/past-events": "Past events"}}: pages made by Duplicate
var REDIR = function (page) { return (S.isTest(page) ? 'test/' : '') + 'design/redirects.json'; };
S.names = S.names || {};

function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
function act(k, label, p, cls) { var b = el('button', 'pgact' + (cls ? ' ' + cls : ''), label); b.type = 'button'; b.setAttribute('data-act', k); b.setAttribute('data-p', p); return b; }
function draw() {
  list.textContent = '';
  if (view === 'menu') return drawMenu();
  if (view.indexOf('dup:') === 0) return drawDup(view.slice(4));
  var gone = [];
  pages().forEach(function (p) {
    var s = st[p] || {};
    if (s.s === 'gone') { gone.push(p); return; }
    var row = el('div', 'pgr'), a = el('a'), nm = el('span', '', S.pgName(p));
    a.href = '#' + p; a.appendChild(nm);
    if (s.s === 'hidden') { var tg = el('small', 'tag', 'Hidden'); tg.title = 'Not in the menu. Reachable by its address, never indexed.'; a.appendChild(tg); }
    if (p === S.page) a.setAttribute('aria-current', 'page');
    row.appendChild(a);
    if (!S.LIVE_OK) {
      var m = el('button', 'pgm', '⋯'); m.type = 'button'; m.setAttribute('data-p', p);
      m.setAttribute('aria-label', S.pgName(p) + ' options'); m.setAttribute('aria-expanded', String(openRow === p));
      row.appendChild(m);
    }
    list.appendChild(row);
    if (openRow === p) {
      var acts = el('div', 'pga');
      if (!HOME(p)) acts.appendChild(act(s.s === 'hidden' ? 'show' : 'hide', s.s === 'hidden' ? 'Show in menu' : 'Hide from menu', p));
      acts.appendChild(act('dup', 'Duplicate…', p));
      if (!HOME(p)) acts.appendChild(act('del', 'Delete page…', p, 'dng'));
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
  if (!S.LIVE_OK && S.page) list.appendChild(act('menu', 'Menu and footer…', S.page, 'pgmf'));
}

/* What each page is now: from GitHub when signed in (no deploy delay), else from the site itself. */
var loading = null;
function textOf(path, tk) {
  if (tk) return G.read(path, tk).then(function (x) { return x ? x.text : null; });
  return fetch('/' + path.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, ''), { cache: 'no-store' }).then(function (r) { return r.status === 404 ? null : r.ok ? r.text() : undefined; });
}
function manifest(tk) { // the pages Duplicate made: added to the shell's list, with their names
  return textOf(MANIFEST, tk).then(function (t) {
    var m = null; try { m = t ? JSON.parse(t) : null; } catch (e) { m = null; }
    var ps = (m && m.pages) || {};
    Object.keys(ps).forEach(function (p) {
      if (!/^test\/(fr\/)?[a-z0-9]+(-[a-z0-9]+)*$/.test(p)) return;
      S.names[p] = String(ps[p]);
      if (S.PAGES.indexOf(p) < 0) S.PAGES.push(p, p.slice(5));
    });
    return ps;
  }, function () { return {}; });
}
function refresh() {
  if (S.LIVE_OK || !G) return Promise.resolve();
  var tk = S.getToken(), my = loading = {};
  return manifest(tk).then(function () {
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
    }));
  }).then(function (rs) {
    if (my !== loading) return;
    rs.forEach(function (r) { if (r) st[r.p] = r.s; });
    draw(); if (S.pgSync) S.pgSync(); away();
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
$('#pgBtn').addEventListener('click', function () { if (!$('#pgCard').hidden) { openRow = ''; view = 'list'; draw(); refresh(); } });

list.addEventListener('click', function (e) {
  var m = e.target.closest('.pgm');
  if (m) { var p = m.getAttribute('data-p'); openRow = openRow === p ? '' : p; draw(); var f = list.querySelector('.pga button'); if (f) f.focus(); return; }
  var b = e.target.closest('.pgact'); if (!b) return;
  var k = b.getAttribute('data-act'), q = b.getAttribute('data-p');
  ({
    hide: function () { menu(q, true); }, show: function () { menu(q, false); }, del: function () { del(q); },
    restore: function () { restore(q); }, unlive: function () { unlive(q); },
    dup: function () { view = 'dup:' + q; draw(); var i = list.querySelector('input'); if (i) i.focus(); },
    menu: function () { openMenu(); }
  })[k]();
});

/* ---- actions ---- */
/* Before an action that rewrites the open page's file: its unpublished edits go to test first (as Promote does), so nothing is lost
   and the editor reloads from the new file afterwards. */
function prep(touches) {
  if (navigator.onLine === false) { S.toast('Pages can be changed only with a connection.'); return Promise.resolve(null); }
  var tk = S.getToken(); if (!tk) { S.needToken(); return Promise.resolve(null); }
  if (S.page && touches.indexOf(S.page) >= 0 && S.isDirty()) return Promise.resolve(S.publish()).then(function () { return S.isDirty() ? null : S.ensureToken(); });
  return S.ensureToken();
}
/* one action: prep, then fn(tk, head) -> {files, message, touched} | null, committed alone; then done() -> {text, undo} for the toast
   (with an Undo button), and a refresh; the open page reloads when its file changed */
function doAct(touches, fn, done, what) {
  return prep(touches).then(function (tk) {
    if (!tk) return;
    return S.run(function () {
      return G.headSha(tk).then(function (head) {
        return Promise.resolve(fn(tk, head)).then(function (j) {
          if (!j || !j.files.length) return { touched: [] };
          return G.commit({ files: j.files, message: j.message + ' from the art-board editor', parentSha: head, token: tk }).then(function (c) { c.touched = j.touched || []; return c; });
        });
      }).then(function (c) {
        openRow = ''; view = 'list';
        var msg = done(c);
        if (msg) S.toast(msg.text, c.url, msg.undo ? { label: 'Undo', run: msg.undo } : null);
        return refresh().then(function () { if (c.touched.indexOf(S.page) >= 0) S.reload(); });
      }, function (e) {
        S.toast(e && e.stale ? 'Changed on GitHub while ' + what + '. Try again.' : 'Could not finish ' + what + ': ' + ((e && e.message) || 'no connection'));
      });
    });
  });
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
    return files;
  });
}
var liveHint = function (p, on) { return S.NO_LIVE(p) ? '' : on ? ' Promote it to hide it on live too.' : ' Promote it to show it on live too.'; };
function menu(p, on) {
  var grp = O.group(p, S.PAGES);
  return doAct(grp, function (tk, head) {
    return menuFiles(p, on, tk, head, true).then(function (files) {
      return { files: files, touched: grp, message: (on ? 'Hide ' : 'Show ') + p + (on ? ' from' : ' in') + ' the menu' };
    });
  }, function () {
    st[p] = { s: on ? 'hidden' : 'shown' };
    return { text: S.pgName(p) + (on ? ' is hidden from the menu.' : ' is back in the menu.') + liveHint(p, on), undo: function () { menu(p, !on); } };
  }, on ? 'hiding the page' : 'showing the page');
}
function designFiles(p, tk, ref) {
  var P = G.paths(p);
  return Promise.all([G.read(P.html, tk, ref), G.read(P.pageJson, tk, ref), G.read(P.pageCss, tk, ref)]).then(function (r) {
    return [[P.html, r[0]], [P.pageJson, r[1]], [P.pageCss, r[2]]];
  });
}
/* a redirect map change as a file ({path, text} or {path, del}); null when nothing changes */
function redirFile(page, from, to, tk, head) {
  var path = REDIR(page);
  return G.read(path, tk, head).then(function (x) {
    var t = O.setRedirect(x && x.text, from, to);
    if (t === null) return x ? { path: path, del: true } : null;
    return x && x.text === t ? null : { path: path, text: t };
  });
}
/* the confirm card with a "Send visitors to" choice under its text; resolves the chosen address ('' = the not found page), or null */
function askRedirect(msg, go, p) {
  var grp = O.group(p, S.PAGES).filter(function (q) { return q !== p && (!st[q] || st[q].s === 'shown'); });
  var wrap = el('label', 'pgredir', 'Send visitors of its old address to ');
  var sel = el('select'); sel.id = 'pgRedir';
  grp.forEach(function (q) { var o = el('option', '', S.pgName(q).replace(/ · FR$/, '')); o.value = O.href(q); sel.appendChild(o); });
  var nf = el('option', '', 'the “not found” page'); nf.value = ''; sel.appendChild(nf);
  wrap.appendChild(sel);
  var pr = S.ask(msg, go);
  $('#pubMsg').after(wrap);
  return pr.then(function (ok) { var v = sel.value; wrap.remove(); return ok ? v : null; });
}
function del(p, quiet) { // quiet: {to} (Undo of a Restore or a Duplicate): no card
  var name = S.pgName(p), live = !S.NO_LIVE(p);
  var asked = quiet ? Promise.resolve(quiet.to || '') : askRedirect('Delete the ' + name + ' page from the test site? Its menu links are hidden too.' + (live ? ' The live site stays as it is until you choose Remove from live.' : '') + ' You can bring it back with Restore under Deleted.', 'Delete', p);
  return asked.then(function (to) {
    if (to === null) return;
    var grp = O.group(p, S.PAGES);
    return doAct(grp, function (tk, head) {
      return Promise.all([designFiles(p, tk, head), menuFiles(p, true, tk, head, false), redirFile(p, O.href(p), to, tk, head)]).then(function (x) {
        var files = x[1].filter(function (f) { return f.path !== G.paths(p).html; });
        x[0].forEach(function (f) { if (f[1]) files.push({ path: f[0], del: true }); });
        if (x[2]) files.push(x[2]);
        return { files: files, touched: grp.filter(function (q) { return q !== p; }), message: 'Delete ' + p + (to ? ' (its address goes to ' + to + ')' : '') };
      });
    }, function () {
      st[p] = { s: 'gone', live: st[p] && st[p].live };
      S.forget(p);
      if (S.page === p) location.hash = '#' + p.replace(/[^/]+$/, 'index');
      return { text: name + ' is deleted from the test site' + (to ? ', and its address goes to ' + to + '.' : '.'), undo: function () { restore(p); } };
    }, 'deleting the page');
  });
}
/* Restore: the files as they were just before the commit that deleted them; the page comes back hidden (its menu links were hidden
   at Delete), and Show in menu brings the links back. Its redirect goes. */
function restore(p) {
  var name = S.pgName(p), P = G.paths(p);
  return doAct([p], function (tk, head) {
    return G.history([P.html], tk, 1).then(function (vs) {
      if (!vs.length) throw new Error('no earlier version found');
      return G.parent(vs[0].sha, tk);
    }).then(function (before) {
      if (!before) throw new Error('no earlier version found');
      return Promise.all([designFiles(p, tk, before), redirFile(p, O.href(p), null, tk, head)]);
    }).then(function (x) {
      var files = [];
      x[0].forEach(function (f) { if (f[1]) files.push({ path: f[0], text: f[0] === P.html ? O.setMark(f[1].text, true, false) : f[1].text }); });
      if (!files.length) throw new Error('no earlier version found');
      if (x[1]) files.push(x[1]);
      return { files: files, touched: [], message: 'Restore ' + p + ' (hidden from the menu)' };
    });
  }, function () {
    st[p] = { s: 'hidden' };
    return { text: name + ' is back on the test site, hidden from the menu. Show it from its ⋯.', undo: function () { del(p, { to: '' }); } };
  }, 'restoring the page');
}
/* Remove from live: only for a page already deleted on test, so live follows test as Promote would; the live address follows the
   redirect test has for it. */
function unlive(p) {
  var q = S.otherPage(p), name = S.pgName(p);
  if (S.NO_LIVE(p)) return;
  return S.ask('Remove the live ' + name + ' page? Visitors of ' + O.href(q) + ' go where its test address goes (or to the “not found” page), and its links in the live menus are hidden. Restore on test, then Promote, brings it back.', 'Remove from live').then(function (go) {
    if (!go) return;
    return doAct([], function (tk, head) {
      return G.read(REDIR(p), tk, head).then(function (x) {
        var m = {}; try { m = JSON.parse((x && x.text) || '{}') || {}; } catch (e) { m = {}; }
        var to = (m[O.href(p)] || '').replace(/^\/test\//, '/') || null;
        return Promise.all([designFiles(q, tk, head), menuFiles(q, true, tk, head, false), redirFile(q, O.href(q), to, tk, head)]);
      }).then(function (x) {
        var files = x[1].filter(function (f) { return f.path !== G.paths(q).html; });
        x[0].forEach(function (f) { if (f[1]) files.push({ path: f[0], del: true }); });
        if (x[2]) files.push(x[2]);
        return { files: files, touched: [], message: 'Remove ' + q + ' from live (deleted on test)' };
      });
    }, function () {
      if (st[p]) st[p].live = false;
      return { text: name + ' is removed from the live site.' };
    }, 'removing the live page');
  });
}

/* ---- Duplicate: a copy of a page under a new name and address; it starts hidden, with a hidden link in every menu of its site ---- */
function drawDup(p) {
  var box = el('div', 'pgform');
  box.appendChild(el('b', '', 'Duplicate ' + S.pgName(p)));
  var lab = el('label', '', 'Name of the new page'), inp = el('input', 'fld'); inp.id = 'pgDupName'; inp.autocomplete = 'off'; inp.placeholder = 'Past events';
  lab.appendChild(inp); box.appendChild(lab);
  var hint = el('small', 'pghint', ''); box.appendChild(hint);
  var row = el('div', 'r'), cancel = el('button', 'btn', 'Cancel'), go = el('button', 'btn pgok', 'Duplicate');
  cancel.type = go.type = 'button'; go.id = 'pgDupGo'; row.appendChild(cancel); row.appendChild(go); box.appendChild(row);
  var target = function () { var s = O.slug(inp.value); return s ? p.replace(/[^/]+$/, s) : ''; };
  var check = function () {
    var t = target(), taken = t && (S.PAGES.indexOf(t) >= 0 || /(^|\/)(index|design|edit|fonts|img|media|test|fr|404)$/.test(t));
    hint.textContent = !t ? 'Its address comes from the name.' : taken ? 'That address is taken: ' + O.href(t) : 'Address on live: ' + O.href(t).replace(/^\/test/, '');
    go.disabled = !t || !!taken;
  };
  cancel.onclick = function () { view = 'list'; draw(); };
  go.onclick = function () { var t = target(); if (t && !go.disabled) dup(p, t, inp.value.trim()); };
  inp.oninput = check; inp.onkeydown = function (e) { if (e.key === 'Enter') go.onclick(); };
  list.appendChild(box); check();
}
function dup(from, to, name) {
  var sibs = O.group(from, S.PAGES), grp = sibs.concat([to]);
  return doAct(grp, function (tk, head) {
    var PT = G.paths(to);
    return Promise.all([designFiles(from, tk, head), G.read(PT.html, tk, head), G.read(MANIFEST, tk, head)].concat(
      sibs.map(function (q) { return G.read(G.paths(q).html, tk, head); }))).then(function (x) {
      if (x[1]) throw new Error(O.href(to) + ' already exists');
      var src = x[0], files = [];
      if (!src[0][1]) throw new Error(S.pgName(from) + ' was not found');
      files.push({ path: PT.html, text: O.addLink(O.duplicate(src[0][1].text, from, to, name), to, name, true) });
      if (src[1][1]) files.push({ path: PT.pageJson, text: src[1][1].text });
      if (src[2][1]) files.push({ path: PT.pageCss, text: src[2][1].text });
      sibs.forEach(function (q, i) {
        var h = x[3 + i]; if (!h) return;
        var t = O.addLink(h.text, to, name, true); if (t !== h.text) files.push({ path: G.paths(q).html, text: t });
      });
      var m = {}; try { m = JSON.parse((x[2] && x[2].text) || '{}') || {}; } catch (e) { m = {}; }
      m.pages = m.pages || {}; m.pages[to] = name;
      files.push({ path: MANIFEST, text: JSON.stringify(m, null, 1) + '\n' });
      return { files: files, touched: grp, message: 'Duplicate ' + from + ' as ' + to };
    });
  }, function () {
    S.names[to] = name; if (S.PAGES.indexOf(to) < 0) S.PAGES.push(to, to.slice(5));
    st[to] = { s: 'hidden' };
    setTimeout(function () { location.hash = '#' + to; }, 0);
    return { text: name + ' is made, hidden from the menu until you show it.', undo: function () { del(to, { to: '' }); } };
  }, 'duplicating the page');
}

/* ---- Menu and footer: the menu's names and order, and the footer line, edited once for every page of this site and language ---- */
var mItems = [], mFoot = null, mBase = null;
function openMenu() {
  var p = S.page;
  if (!p) return;
  view = 'menu'; mItems = []; mFoot = null; mBase = null; draw();
  textOf(G.paths(p).html, S.getToken()).then(function (t) {
    mItems = O.menuOf(t).map(function (it) { return { href: it.href, label: it.label, hidden: it.hidden }; });
    var f = O.footerOf(t); mFoot = f ? { text: f.text.trim(), link: f.link, pad: f.text } : null;
    mBase = JSON.stringify({ i: mItems, f: mFoot });
    if (view === 'menu') draw();
  });
}
function drawMenu() {
  var box = el('div', 'pgform');
  box.appendChild(el('b', '', 'Menu and footer'));
  box.appendChild(el('small', 'pghint', 'Changes every ' + (S.NO_LIVE(S.page) ? 'French ' : '') + 'page at once. Live follows when you Promote each page.'));
  if (!mBase) { box.appendChild(el('small', 'pghint', 'Loading…')); list.appendChild(box); return; }
  var ul = el('div', 'pgmenu');
  mItems.forEach(function (it, i) {
    var r = el('div', 'pgmi'), inp = el('input', 'fld'); inp.value = it.label; inp.setAttribute('aria-label', 'Name of the ' + it.href + ' link');
    inp.oninput = function () { it.label = inp.value; };
    var up = el('button', 'mv', '↑'), dn = el('button', 'mv', '↓'); up.type = dn.type = 'button';
    up.setAttribute('aria-label', 'Move ' + it.label + ' up'); dn.setAttribute('aria-label', 'Move ' + it.label + ' down');
    up.disabled = i === 0; dn.disabled = i === mItems.length - 1;
    up.onclick = function () { mItems.splice(i - 1, 0, mItems.splice(i, 1)[0]); draw(); };
    dn.onclick = function () { mItems.splice(i + 1, 0, mItems.splice(i, 1)[0]); draw(); };
    r.appendChild(inp); if (it.hidden) r.appendChild(el('small', 'tag', 'Hidden'));
    r.appendChild(up); r.appendChild(dn); ul.appendChild(r);
  });
  box.appendChild(ul);
  if (mFoot) {
    var fl = el('label', '', 'Footer'), ft = el('input', 'fld'); ft.id = 'pgFootText'; ft.value = mFoot.text; ft.oninput = function () { mFoot.text = ft.value; };
    fl.appendChild(ft); box.appendChild(fl);
    if (mFoot.link != null) {
      var ll = el('label', '', 'Footer link'), lt = el('input', 'fld'); lt.id = 'pgFootLink'; lt.value = mFoot.link; lt.oninput = function () { mFoot.link = lt.value; };
      ll.appendChild(lt); box.appendChild(ll);
    }
  }
  var row = el('div', 'r'), cancel = el('button', 'btn', 'Cancel'), go = el('button', 'btn pgok', 'Save for every page');
  cancel.type = go.type = 'button'; go.id = 'pgMenuSave'; row.appendChild(cancel); row.appendChild(go); box.appendChild(row);
  cancel.onclick = function () { view = 'list'; draw(); };
  go.onclick = function () {
    if (JSON.stringify({ i: mItems, f: mFoot }) === mBase) { view = 'list'; draw(); return; }
    var was = JSON.parse(mBase);
    saveMenu(S.page, mItems.map(function (i) { return { href: i.href, label: i.label.trim() || i.label }; }), mFoot && footOut(mFoot), {
      i: was.i.map(function (i) { return { href: i.href, label: i.label }; }), f: was.f && footOut(was.f) });
  };
  list.appendChild(box);
}
function footOut(f) { // keep the spacing around the text as it was (" 2026 soundOFF … site by ")
  var lead = /^\s*/.exec(f.pad || '')[0], tail = /\s*$/.exec(f.pad || '')[0];
  return { text: lead + f.text.trim() + tail, link: f.link, pad: f.pad };
}
function saveMenu(p, items, foot, was) {
  var grp = O.group(p, S.PAGES);
  return doAct(grp, function (tk, head) {
    return Promise.all(grp.map(function (q) { return G.read(G.paths(q).html, tk, head); })).then(function (rs) {
      var files = [];
      rs.forEach(function (x, i) {
        if (!x) return;
        var t = O.setFooter(O.setMenu(x.text, items), foot);
        if (t !== x.text) files.push({ path: G.paths(grp[i]).html, text: t });
      });
      return { files: files, touched: grp, message: 'Update the menu and footer of ' + (S.NO_LIVE(p) ? 'the French pages' : 'the test pages') };
    });
  }, function () {
    return { text: 'Menu and footer updated on every page.', undo: function () { saveMenu(p, was.i, was.f, { i: items, f: foot }); } };
  }, 'saving the menu');
}
draw();
refresh();
})();
