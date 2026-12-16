/* Design model: page layout + site styles as plain data, compiled to CSS.
   Pure, no DOM. Browser: window.SOF.model. Node: module.exports. */
(function () {
'use strict';
var HEADER = '/* written by the soundOFF editor */\n';
var MQ = { desktop: '@media (min-width:601px)', phone: '@media (max-width:600px)' };
var STYLES = {
  heading: { sel: '#info h1,#book h1', def: 29 },
  sub: { sel: '#info summary .lb', def: 16 },
  body: { sel: '#info .wrap>p,#info details>p', def: 16 }
};
/* page margins of the text column, per screen; unset = styles.css's own (desktop sides are 5vw there, 64px on the 1280 board) */
var MARGINS = {
  top: { props: ['padding-top'], def: { desktop: 100, phone: 45 }, min: 0, max: 400 },
  side: { props: ['padding-left', 'padding-right'], def: { desktop: 64, phone: 25 }, min: 0, max: 400 },
  width: { props: ['max-width'], def: { desktop: 960, phone: 960 }, min: 240, max: 2400 }
};
var IX_DEF = { hoverMs: 90, hover: 'fill', ease: 'smooth', fadeMs: 200 };
var EASE = { smooth: 'cubic-bezier(.45,0,.55,1)', linear: 'linear', snappy: 'cubic-bezier(.2,.9,.1,1)', bouncy: 'cubic-bezier(.34,1.56,.64,1)' };
var HOVER = {
  underline: '#info a:hover,#info summary:hover,#info details[open] summary,.navigation a:hover,#info .ca:hover{background:none!important;box-shadow:none!important;color:orangered!important;text-decoration:underline!important;text-underline-offset:4px}',
  glow: '#info a:hover,#info summary:hover,.navigation a:hover{background:none!important;box-shadow:none!important;color:#fff!important;text-shadow:0 0 8px orangered,0 0 18px orangered}',
  none: '#info a:hover,#info summary:hover,.navigation a:hover,#info .ca:hover{background:none!important;box-shadow:none!important;color:inherit!important}'
};
var FADE_SEL = '#info .wrap,#book h1,.qf';

function clone(o) { return JSON.parse(JSON.stringify(o)); }
function keys(o) { return Object.keys(o || {}).sort(); }
function isEmpty(o) { return !o || Object.keys(o).length === 0; }
function r2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
function num(v) { return typeof v === 'number' && isFinite(v); }
function norm(m) { m = clone(m || {}); m.v = 1; return m; }
function prune(m, screen, id) { if (m[screen] && m[screen][id] && isEmpty(m[screen][id])) delete m[screen][id]; }

function emptyPage() { return { v: 1, desktop: {}, phone: {}, fmt: {}, groups: [] }; }
function emptySite() { return { v: 1, styles: { desktop: {}, phone: {} }, ix: {} }; }
function pageOf(m) { m = norm(m); m.desktop = m.desktop || {}; m.phone = m.phone || {}; m.fmt = m.fmt || {}; m.groups = m.groups || []; return m; }
function siteOf(s) { s = norm(s); s.styles = s.styles || {}; s.ix = s.ix || {}; return s; }
function tidySite(s) {
  ['desktop', 'phone'].forEach(function (k) { if (s.styles[k] && isEmpty(s.styles[k])) delete s.styles[k]; });
  if (s.margins) { ['desktop', 'phone'].forEach(function (k) { if (s.margins[k] && isEmpty(s.margins[k])) delete s.margins[k]; }); if (isEmpty(s.margins)) delete s.margins; }
  if (s.pages && isEmpty(s.pages)) delete s.pages;
  return s;
}

/* Pages the owner took off the menu: site.pages = {"<name>": "hidden" | "deleted"}, name = the page path without test/ (flyers, fr/flyers).
   Home can never be hidden or deleted. Unset = a normal page. */
var PAGE_STATES = { hidden: 1, deleted: 1 };
function homePage(name) { return name === 'index' || name === 'fr/index'; }
function pageNameOk(name) { return typeof name === 'string' && /^[a-z0-9-]+(\/[a-z0-9-]+)*$/.test(name); }
function setPage(site, name, state) {
  site = siteOf(site);
  if (!pageNameOk(name) || homePage(name)) return tidySite(site);
  var p = clone(site.pages || {});
  if (PAGE_STATES[state] === 1 && typeof state === 'string') p[name] = state; else delete p[name];
  if (isEmpty(p)) delete site.pages; else site.pages = p;
  return tidySite(site);
}
function pagesOf(site) {
  var out = {}, p = (site && site.pages) || {};
  Object.keys(p).forEach(function (k) { if (pageNameOk(k) && !homePage(k) && (p[k] === 'hidden' || p[k] === 'deleted')) out[k] = p[k]; });
  return out;
}

function setBox(m, screen, id, box) {
  m = pageOf(m);
  var e = m[screen][id] || (m[screen][id] = {});
  ['x', 'y', 'w'].forEach(function (k) {
    if (!(k in box)) return;
    if (num(box[k])) e[k] = k === 'y' ? Math.round(box[k]) : r2(box[k]); else delete e[k];
  });
  prune(m, screen, id);
  return m;
}
function setSize(m, screen, ids, px) {
  m = pageOf(m);
  ids.forEach(function (id) {
    var e = m[screen][id] || (m[screen][id] = {});
    if (num(px)) e.size = Math.round(px); else delete e.size;
    prune(m, screen, id);
  });
  return m;
}
function clearSize(m, screen, ids) { return setSize(m, screen, ids, null); }
function setFmt(m, ids, patch) {
  m = pageOf(m);
  ids.forEach(function (id) {
    var e = m.fmt[id] || (m.fmt[id] = {});
    ['b', 'i'].forEach(function (k) { if (k in patch) { if (patch[k]) e[k] = true; else delete e[k]; } });
    if ('al' in patch) { if (patch.al) e.al = patch.al; else delete e.al; }
    if (isEmpty(e)) delete m.fmt[id];
  });
  return m;
}
function group(m, ids) {
  m = pageOf(m);
  var set = {}, rest = [];
  ids.forEach(function (id) { set[id] = 1; });
  m.groups.forEach(function (g) {
    if (g.some(function (id) { return set[id]; })) g.forEach(function (id) { set[id] = 1; });
    else rest.push(g);
  });
  var merged = Object.keys(set).sort();
  m.groups = merged.length > 1 ? rest.concat([merged]) : rest;
  return m;
}
function ungroup(m, id) {
  m = pageOf(m);
  m.groups = m.groups.filter(function (g) { return g.indexOf(id) < 0; });
  return m;
}
function groupOf(m, id) {
  var gs = (m && m.groups) || [];
  for (var i = 0; i < gs.length; i++) if (gs[i].indexOf(id) >= 0) return gs[i].slice();
  return null;
}
function resetBlocks(m, screen, ids) {
  m = pageOf(m);
  ids.forEach(function (id) { delete m[screen][id]; delete m.fmt[id]; });
  return m;
}

function setStyle(site, screen, key, px) {
  site = siteOf(site);
  var s = site.styles[screen] || (site.styles[screen] = {});
  if (num(px) && Math.round(px) !== STYLES[key].def) s[key] = Math.round(px); else delete s[key];
  return tidySite(site);
}
function marginOf(site, screen, key) { var m = site && site.margins && site.margins[screen]; return m && num(m[key]) ? m[key] : MARGINS[key].def[screen]; }
function setMargin(site, screen, key, px) {
  site = siteOf(site); var k = MARGINS[key]; if (!k) return site;
  site.margins = site.margins || {}; var m = site.margins[screen] || (site.margins[screen] = {});
  if (num(px) && Math.round(px) !== k.def[screen]) m[key] = Math.max(k.min, Math.min(k.max, Math.round(px))); else delete m[key];
  return tidySite(site);
}
function applyToAll(page, site, screen, key, px, idsOfStyle) {
  return { site: setStyle(site, screen, key, px), page: clearSize(page, screen, idsOfStyle) };
}
/* entrance per block: en[id] = {d: delay ms, t: duration ms}; null removes it */
function setEn(m, id, v) {
  m = pageOf(m); m.en = m.en || {};
  if (v && num(v.d) && num(v.t)) m.en[id] = { d: Math.max(0, Math.round(v.d)), t: Math.max(50, Math.round(v.t)) }; else delete m.en[id];
  if (isEmpty(m.en)) delete m.en;
  return m;
}
/* the curve: [x1, y1, x2, y2] of a cubic-bezier, x kept in 0..1 as CSS requires */
function bezOf(b) {
  if (!Array.isArray(b) || b.length !== 4 || !b.every(num) || b[0] < 0 || b[0] > 1 || b[2] < 0 || b[2] > 1) return null;
  return 'cubic-bezier(' + b.map(function (v) { return r2(v); }).join(',') + ')';
}
function setIx(site, patch) {
  site = siteOf(site);
  Object.keys(patch).forEach(function (k) {
    var v = patch[k];
    if (v == null || v === IX_DEF[k]) delete site.ix[k]; else site.ix[k] = v;
  });
  return site;
}

function sortDeep(v) {
  if (Array.isArray(v)) return v.map(sortDeep);
  if (v && typeof v === 'object') { var o = {}; keys(v).forEach(function (k) { o[k] = sortDeep(v[k]); }); return o; }
  return v;
}
function stringify(m) { return JSON.stringify(sortDeep(m), null, 2) + '\n'; }

/* Three-way merge of a design model (page or site JSON). base = what the editor started from, mine = the editor's model now,
   theirs = main's copy now. Per leaf (screen > block id > property, or style/ix key): a leaf the editor changed (or cleared) since
   base takes the editor's value, otherwise main's value stands. Arrays (groups) are leaves. */
function plain(v) { return v && typeof v === 'object' && !Array.isArray(v); }
function same(a, b) { return JSON.stringify(sortDeep(a === undefined ? null : a)) === JSON.stringify(sortDeep(b === undefined ? null : b)); }
function m3(b, m, t) {
  if (same(m, b)) return t;
  if (same(t, b) || same(m, t)) return m;
  var ok = function (v) { return v === undefined || plain(v); };
  if (ok(b) && ok(m) && ok(t)) {
    var out = {}, seen = {};
    [b, m, t].forEach(function (o) { Object.keys(o || {}).forEach(function (k) { seen[k] = 1; }); });
    Object.keys(seen).forEach(function (k) {
      var v = m3(b && b[k], m && m[k], t && t[k]);
      if (v !== undefined && !(plain(v) && isEmpty(v))) out[k] = v;
    });
    return out;
  }
  return m; // the same leaf changed on both sides (or its shape did): the editor wins
}
function merge3(base, mine, theirs) { var r = m3(clone(base || {}), clone(mine || {}), clone(theirs || {})) || {}; r.v = 1; return r; }

function q(id) { return '[data-b="' + id + '"]'; }
/* doubled attribute + :is(#info,#book) outranks styles.css rules like #book h1 (1,0,1) without !important */
function hiq(id) { return ':is(#info,#book) ' + q(id) + q(id); }
var AL_SUB = { left: 'margin-left:0;margin-right:auto', center: 'margin-left:auto;margin-right:auto', right: 'margin-left:auto;margin-right:0' };

function pageCSS(m, kindOf) {
  m = m || {};
  var out = [];
  keys(m.fmt).forEach(function (id) {
    var f = m.fmt[id], d = [], sub = kindOf && kindOf(id) === 'sub';
    if (sub) {
      var t = [];
      if (f.b) t.push('font-weight:700');
      if (f.i) t.push('font-style:italic');
      if (t.length) out.push(hiq(id) + ' summary .lb>span{' + t.join(';') + '}');
      if (f.al && AL_SUB[f.al]) out.push(hiq(id) + ' summary{' + AL_SUB[f.al] + '}');
      return;
    }
    if (f.b) d.push('font-weight:700');
    if (f.i) d.push('font-style:italic');
    if (f.al) d.push('text-align:' + f.al);
    if (d.length) out.push(hiq(id) + '{' + d.join(';') + '}');
  });
  ['desktop', 'phone'].forEach(function (screen) {
    var scr = m[screen] || {};
    keys(scr).forEach(function (id) {
      var e = scr[id], d = [], rules = [];
      if (num(e.x)) d.push('left:' + r2(e.x) + '%');
      if (num(e.y)) d.push('top:' + Math.round(e.y) + 'px');
      if (num(e.w)) d.push('width:' + r2(e.w) + '%');
      if (d.length) rules.push(hiq(id) + '{position:relative;' + d.join(';') + ';max-width:100%}');
      if (num(e.size)) {
        var k = kindOf ? kindOf(id) : null, px = Math.round(e.size) + 'px';
        var hi = hiq(id);
        if (k === 'sub') rules.push(q(id) + ' summary .lb{font-size:' + px + '}');
        else if (k === 'heading') rules.push(hi + '{font-size:' + px + ';height:auto;line-height:1.1}');
        else if (k === 'body') rules.push(hi + '{font-size:' + px + '}');
      }
      rules.forEach(function (r) { out.push(MQ[screen] + '{' + r + '}'); });
    });
  });
  if (!isEmpty(m.en)) { // entrance: each listed block fades up after its own delay, on the site's curve (--ez)
    out.push('@keyframes sofIn{from{opacity:0;transform:translateY(16px)}}');
    keys(m.en).forEach(function (id) { var e = m.en[id]; out.push(hiq(id) + '{animation:sofIn ' + e.t + 'ms var(--ez,ease) ' + e.d + 'ms both}'); });
  }
  return HEADER + out.map(function (l) { return l + '\n'; }).join('');
}

function siteCSS(site) {
  site = site || {};
  var ix = site.ix || {}, out = [], vars = [];
  if (num(ix.hoverMs) && ix.hoverMs !== IX_DEF.hoverMs) vars.push('--in:' + ix.hoverMs + 'ms');
  if (bezOf(ix.bez)) vars.push('--ez:' + bezOf(ix.bez));
  else if (ix.ease && ix.ease !== IX_DEF.ease && EASE[ix.ease]) vars.push('--ez:' + EASE[ix.ease]);
  if (vars.length) out.push(':root{' + vars.join(';') + '}');
  if (HOVER[ix.hover]) out.push(HOVER[ix.hover]);
  if (num(ix.fadeMs) && ix.fadeMs !== IX_DEF.fadeMs) out.push(FADE_SEL + '{animation-duration:' + ix.fadeMs + 'ms}');
  ['desktop', 'phone'].forEach(function (screen) {
    var st = (site.styles && site.styles[screen]) || {};
    ['heading', 'sub', 'body'].forEach(function (key) {
      if (!num(st[key]) || st[key] === STYLES[key].def) return;
      var px = Math.round(st[key]) + 'px', body;
      if (key === 'heading') body = STYLES.heading.sel + '{font-size:' + px + ';height:auto;line-height:1.1}';
      /* :where() keeps the site rule weaker than per-block overrides */
      else if (key === 'sub') body = ':where(#info) summary .lb{font-size:' + px + '}';
      else body = STYLES.body.sel + '{font-size:' + px + '}';
      out.push(MQ[screen] + '{' + body + '}');
    });
  });
  keys(pagesOf(site)).forEach(function (n) { out.push('.navigation a[href="/test/' + n + '"],.navigation a[href="/' + n + '"]{display:none}'); }); /* hidden and deleted pages leave the menu (the .hd copy and site.js's .cl clone too) */
  ['desktop', 'phone'].forEach(function (screen) {
    var mg = (site.margins && site.margins[screen]) || {}, d = [];
    ['top', 'side', 'width'].forEach(function (key) {
      if (!num(mg[key]) || mg[key] === MARGINS[key].def[screen]) return;
      MARGINS[key].props.forEach(function (p) { d.push(p + ':' + Math.round(mg[key]) + 'px'); });
    });
    if (d.length) out.push(MQ[screen] + '{#info .wrap.wrap{' + d.join(';') + '}}'); /* .wrap.wrap outranks styles.css's #info .wrap */
  });
  return HEADER + out.map(function (l) { return l + '\n'; }).join('');
}

var api = {
  STYLES: STYLES, MARGINS: MARGINS, setPage: setPage, pagesOf: pagesOf, marginOf: marginOf, setMargin: setMargin, emptyPage: emptyPage, emptySite: emptySite, setBox: setBox, setSize: setSize, clearSize: clearSize,
  setFmt: setFmt, group: group, ungroup: ungroup, groupOf: groupOf, resetBlocks: resetBlocks,
  setStyle: setStyle, applyToAll: applyToAll, setIx: setIx, setEn: setEn, bezOf: bezOf, EASE: EASE, pageCSS: pageCSS, siteCSS: siteCSS, stringify: stringify, merge3: merge3
};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else { window.SOF = window.SOF || {}; window.SOF.model = api; }
})();
