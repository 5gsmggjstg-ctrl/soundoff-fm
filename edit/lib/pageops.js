/* Page-level operations of the editor's page list: Hide from menu, Show in menu, Delete, Restore, Remove from live.
   Pure text helpers (no DOM, no network) so the shell and the unit tests share them. Browser: window.SOF.pageops. Node: module.exports.

   A page is "hidden" when its test file carries <meta name="sof-menu" content="hidden"> and every menu link to it in its group
   (the pages of the same site and language) has the hidden attribute. It stays reachable by its address and is never indexed:
   test pages always carry noindex, and a hidden page promoted to live gets noindex too (removed again once it is shown). */
(function () {
'use strict';
var MARK = '<meta name="sof-menu" content="hidden">';
var NOINDEX = '<meta name="robots" content="noindex">';

var isTest = function (p) { return p.indexOf('test/') === 0; };
var isFr = function (p) { return /^(test\/)?fr\//.test(p); };
/* the address a menu links to: test/index -> /test/, test/fr/flyers -> /test/fr/flyers, services -> /services */
function href(page) { return '/' + page.replace(/(^|\/)index$/, '$1'); }
/* the pages whose menus link to each other: same site (test or live) and same language */
function group(page, all) {
  return all.filter(function (p) { return isTest(p) === isTest(page) && isFr(p) === isFr(page); });
}
/* each menu (class="navigation", a <nav> or a <div>) in html, as [start, end) */
function menus(html) {
  var out = [], re = /<(nav|div)\b[^>]*\bclass="[^"]*\bnavigation\b[^"]*"[^>]*>/g, m;
  while ((m = re.exec(html))) {
    var end = html.indexOf('</' + m[1] + '>', re.lastIndex);
    if (end < 0) break;
    out.push([m.index, end]); re.lastIndex = end;
  }
  return out;
}
/* Every menu link to `to` gets (on) or loses (off) the hidden attribute. Links outside the menus are left alone. */
function setLinks(html, to, on) {
  if (html == null) return html;
  var want = href(to), alt = want === '/' ? null : want + '.html';
  var parts = menus(html), out = '', at = 0;
  parts.forEach(function (r) {
    out += html.slice(at, r[0]);
    out += html.slice(r[0], r[1]).replace(/<a\b[^>]*>/g, function (tag) {
      var h = /\shref="([^"]*)"/.exec(tag); if (!h || (h[1] !== want && h[1] !== alt)) return tag;
      var bare = tag.replace(/\s+hidden(="[^"]*")?(?=[\s>])/g, '');
      return on ? bare.replace(/>$/, ' hidden>') : bare;
    });
    at = r[1];
  });
  return out + html.slice(at);
}
/* any menu link to `to` that is still shown? (null when no menu links to it) */
function linkShown(html, to) {
  if (html == null) return null;
  var want = href(to), alt = want === '/' ? null : want + '.html', seen = null;
  menus(html).forEach(function (r) {
    (html.slice(r[0], r[1]).match(/<a\b[^>]*>/g) || []).forEach(function (tag) {
      var h = /\shref="([^"]*)"/.exec(tag); if (!h || (h[1] !== want && h[1] !== alt)) return;
      var hid = /\shidden(="[^"]*")?(?=[\s>])/.test(tag);
      seen = seen || !hid;
    });
  });
  return seen;
}
function isHidden(html) { return html != null && html.indexOf(MARK) >= 0; }
/* the page's own mark; on a live page also its noindex (a live page that is shown has none: live pages are indexed) */
function setMark(html, on, live) {
  if (html == null) return html;
  var had = isHidden(html), t = html.split(MARK + '\n').join('').split(MARK).join('');
  if (live && (had || on)) t = t.replace(/[ \t]*<meta name="robots" content="noindex">\n?/g, '');
  if (!on) return t;
  var add = (live ? NOINDEX + '\n' : '') + MARK + '\n';
  return /<head>\n/.test(t) ? t.replace(/<head>\n/, '<head>\n' + add) : t.replace(/<head>/, '<head>' + add.replace(/\n$/, ''));
}
/* noindex present? (French pages must always have it) */
function noindex(html) { return html != null && /<meta name="robots" content="noindex">/.test(html); }


/* ---- menus and footer, edited once for a whole group ---- */
var linkRe = /<a\b[^>]*>[\s\S]*?<\/a>/g;
function hrefIn(tag) { var h = /\shref="([^"]*)"/.exec(tag); return h ? h[1] : null; }
/* the label of a menu link: its one visible text (the equaliser spans hold none) */
function labelOf(a) { var m = /(^|>)([^<]*[^<\s][^<]*)(<|$)/.exec(a.replace(/^<a\b[^>]*>/, '').replace(/<\/a>$/, '')); return m ? m[2].trim() : ''; }
function relabel(a, label) {
  var open = /^<a\b[^>]*>/.exec(a)[0], inner = a.slice(open.length, -4), done = false;
  inner = inner.replace(/(^|>)([^<]*[^<\s][^<]*)(?=<|$)/, function (all, pre, txt) {
    done = true; var lead = /^\s*/.exec(txt)[0], tail = /\s*$/.exec(txt)[0]; return pre + lead + esc(label) + tail;
  });
  if (!done) inner += esc(label);
  return open + inner + '</a>';
}
function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function unesc(t) { return String(t).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'); }
/* the first menu of a page, as [{href, label, hidden}] in order */
function menuOf(html) {
  var r = html == null ? null : menus(html)[0]; if (!r) return [];
  return (html.slice(r[0], r[1]).match(linkRe) || []).map(function (a) {
    var tag = /^<a\b[^>]*>/.exec(a)[0];
    return { href: hrefIn(tag), label: unesc(labelOf(a)), hidden: /\shidden(="[^"]*")?(?=[\s>])/.test(tag) };
  });
}
/* every menu of html follows `items` ([{href, label}]): links put in that order and renamed; links not in items keep their place at
   the end; a link to a page in items that a menu lacks is not added (Duplicate adds links). */
function setMenu(html, items) {
  if (html == null) return html;
  var parts = menus(html), out = '', at = 0, order = items.map(function (i) { return i.href; });
  parts.forEach(function (r) {
    out += html.slice(at, r[0]);
    var seg = html.slice(r[0], r[1]), links = seg.match(linkRe) || [];
    if (links.length) {
      var first = seg.indexOf(links[0]), last = seg.lastIndexOf(links[links.length - 1]) + links[links.length - 1].length;
      var between = seg.slice(first, last).replace(linkRe, '');
      if (!between.trim()) { // only links side by side: safe to reorder
        var sorted = links.slice().sort(function (a, b) {
          var ia = order.indexOf(hrefIn(a)), ib = order.indexOf(hrefIn(b));
          return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib);
        }).map(function (a) {
          var it = items[order.indexOf(hrefIn(a))];
          return it && it.label && it.label !== unesc(labelOf(a)) ? relabel(a, it.label) : a;
        });
        seg = seg.slice(0, first) + sorted.join(between ? '' : '') + seg.slice(last);
      }
    }
    out += seg; at = r[1];
  });
  return out + html.slice(at);
}
/* add a menu link to `to` at the end of every menu that has none (hidden: a new page starts hidden) */
function addLink(html, to, label, hidden) {
  if (html == null) return html;
  var want = href(to), parts = menus(html), out = '', at = 0;
  parts.forEach(function (r) {
    out += html.slice(at, r[0]);
    var seg = html.slice(r[0], r[1]);
    var has = (seg.match(/<a\b[^>]*>/g) || []).some(function (t) { return hrefIn(t) === want; });
    var aria = /aria-hidden="true"/.test(/^<[^>]*>/.exec(seg)[0]);
    if (!has) seg += '<a href="' + want + '"' + (aria ? ' tabindex="-1"' : '') + (hidden ? ' hidden' : '') + '>' + esc(label) + '</a>';
    out += seg; at = r[1];
  });
  return out + html.slice(at);
}
/* footer: <p class="cr"> ... <span class="r"> TEXT <a ...>LINK</a></span></p> */
var crRe = /(<p class="cr"[^>]*>[\s\S]*?<span class="r">)([^<]*)(<a\b[^>]*>)?([^<]*)(<\/a>)?(<\/span><\/p>)/;
function footerOf(html) {
  var m = html == null ? null : crRe.exec(html); if (!m) return null;
  return { text: unesc(m[2]), link: m[3] ? unesc(m[4]) : null };
}
function setFooter(html, f) {
  if (html == null || !f) return html;
  return html.replace(crRe, function (all, a, text, open, link, close, end) {
    return a + esc(f.text) + (open ? open + esc(f.link != null ? f.link : unesc(link)) + close : '') + end;
  });
}
/* the address-safe name of a new page: "Past Events!" -> "past-events" */
function slug(name) {
  return String(name).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}
/* a page's file as a new page `to` named `name`: title and share tags follow, hidden from the menu until shown */
function duplicate(html, from, to, name) {
  var live = 'https://soundoff.fm' + href(to.replace(/^test\//, ''));
  var t = html.replace(/<title>[^<]*<\/title>/, '<title>soundOFF · ' + esc(name.toLowerCase()) + '</title>')
    .replace(/(<meta property="og:title" content=")[^"]*(")/, '$1soundOFF · ' + esc(name.toLowerCase()) + '$2')
    .replace(/(<meta property="og:url" content=")[^"]*(")/, '$1' + live + '$2')
    .split('/design/' + from.replace(/^test\//, '') + '.css').join('/design/' + to.replace(/^test\//, '') + '.css');
  return setMark(t, true, false);
}
/* redirects: {"/test/flyers": "/test/info"}; the 404 page sends a visitor of a gone address on */
function setRedirect(json, from, to) {
  var m = {}; try { m = JSON.parse(json || '{}') || {}; } catch (e) { m = {}; }
  if (to) m[from] = to; else delete m[from];
  return Object.keys(m).length ? JSON.stringify(m, null, 1) + '\n' : null;
}

var api = { MARK: MARK, href: href, group: group, setLinks: setLinks, linkShown: linkShown, isHidden: isHidden, setMark: setMark, noindex: noindex, isFr: isFr,
  menuOf: menuOf, setMenu: setMenu, addLink: addLink, footerOf: footerOf, setFooter: setFooter, slug: slug, duplicate: duplicate, setRedirect: setRedirect };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else { window.SOF = window.SOF || {}; window.SOF.pageops = api; }
})();
