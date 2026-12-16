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

var api = { MARK: MARK, href: href, group: group, setLinks: setLinks, linkShown: linkShown, isHidden: isHidden, setMark: setMark, noindex: noindex, isFr: isFr };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else { window.SOF = window.SOF || {}; window.SOF.pageops = api; }
})();
