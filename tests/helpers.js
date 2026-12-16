'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
};

/* Static server on a free port. Extensionless path -> .html, directory -> index.html. */
function serve(root) {
  root = path.resolve(root);
  const server = http.createServer((req, res) => {
    let p;
    try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400); return res.end(); }
    let f = path.join(root, p);
    if (f !== root && !f.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
    const isFile = (x) => { try { return fs.statSync(x).isFile(); } catch (e) { return false; } };
    const isDir = (x) => { try { return fs.statSync(x).isDirectory(); } catch (e) { return false; } };
    if (isDir(f)) f = path.join(f, 'index.html');
    else if (!isFile(f) && isFile(f + '.html')) f += '.html';
    if (!isFile(f)) { // like GitHub Pages: the site's own 404.html, with status 404
      const nf = path.join(root, '404.html');
      if (!isFile(nf)) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(404, { 'content-type': TYPES['.html'] }); return fs.createReadStream(nf).pipe(res);
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({
      url: 'http://127.0.0.1:' + server.address().port,
      close: () => new Promise((r) => { server.closeAllConnections && server.closeAllConnections(); server.close(() => r()); }),
    }));
  });
}

/* Lazily launched, shared Chromium. Closed automatically when the process is done. */
let _browser = null;
function browser() {
  if (!_browser) {
    const { chromium } = require('playwright');
    _browser = chromium.launch().then((b) => {
      /* No test may reach the real network: every context created here aborts non-local requests by default
         (page.route handlers, e.g. mockGitHub, take precedence over this context-level one). */
      const newContext = b.newContext.bind(b);
      b.newContext = async (o, ...a) => {
        /* service workers are blocked unless a test asks for them (tests/e2e/offline.test.js): page.route does not see their requests */
        const ctx = await newContext(Object.assign({ serviceWorkers: 'block' }, o), ...a);
        /* the editor edits only test pages; the suite still drives its engine on live paths (opts.testOnly in mockGitHub undoes this) */
        await ctx.addInitScript(() => { window.SOF_EDIT_LIVE = 1; });
        await ctx.route((u) => !/^(https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)|data:|blob:|about:)/.test(u.href), (r) => r.abort());
        return ctx;
      };
      b.on('disconnected', () => { _browser = null; });
      return b;
    });
  }
  return _browser;
}
async function closeBrowser() {
  if (_browser) { const b = await _browser; _browser = null; await b.close(); }
}
if (typeof require('node:test').after === 'function') require('node:test').after(closeBrowser);

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const sha = (s) => crypto.createHash('sha1').update('blob ' + Buffer.byteLength(s) + '\0').update(s).digest('hex');

/* In-memory GitHub: contents GET/PUT and the Git Data API (refs, commits, trees, blobs, compare).
   files: {[path]: string}, mutated by commits. Returns (a promise of) state = {files, commits, user, ...}; always `await` it.
   commits entries are {message, files:{[path]: content|null}}.
   Conflict simulation, like GitHub: PATCH refs/heads/main answers 422 unless the new commit's parent is the current head.
   state.advance({path: content|null}, message) makes someone else's commit on main right now;
   state.onPatch = fn runs once, just before the next ref update is checked (use it to move main mid-publish).
   state.user is the login GET /user returns. state.head() is the current head sha. */
/* opts.testOnly: put the editor back in its real mode, where live pages open their test twin (see browser()). */
function mockGitHub(page, files, opts) {
  const ready = opts && opts.testOnly ? page.addInitScript(() => { window.SOF_EDIT_LIVE = 0; }) : Promise.resolve();
  const state = { files, commits: [], user: '5gsmggjstg-ctrl', onPatch: null, requests: [] };
  const blobs = {}, trees = {}, commitObjs = {};
  let n = 0;
  const id = () => crypto.createHash('sha1').update('o' + (++n)).digest('hex');
  let head = id();
  const json = (route, body, status) => route.fulfill({
    status: status || 200, contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body),
  });
  const snapshotTree = () => { const t = id(); trees[t] = Object.assign({}, state.files); return t; };
  let clock = Date.parse('2026-12-01T12:00:00Z');
  commitObjs[head] = { tree: snapshotTree(), message: 'initial', parent: null, date: new Date(clock).toISOString() };
  state.head = () => head;
  const diff = (prev, next) => {
    const changed = {};
    for (const k of Object.keys(next)) if (next[k] !== prev[k]) changed[k] = next[k];
    for (const k of Object.keys(prev)) if (!(k in next)) changed[k] = null;
    return changed;
  };
  state.advance = (changes, message) => {
    for (const k of Object.keys(changes)) { if (changes[k] === null) delete state.files[k]; else state.files[k] = changes[k]; }
    const c = id();
    commitObjs[c] = { tree: snapshotTree(), message: message || 'someone else', parent: head, date: new Date(clock += 60000).toISOString() };
    state.commits.push({ message: commitObjs[c].message, files: Object.assign({}, changes) });
    head = c;
    return c;
  };
  const filesAt = (ref) => (ref && commitObjs[ref] ? trees[commitObjs[ref].tree] : state.files) || {};

  return ready.then(() => page.route('https://api.github.com/**', async (route) => {
    const req = route.request();
    const method = req.method();
    const url = new URL(req.url());
    const m = url.pathname.replace(/^\/repos\/[^/]+\/[^/]+/, '');
    state.requests.push(method + ' ' + m);
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: {
      'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    let body = {};
    try { body = req.postDataJSON() || {}; } catch (e) { /* no body */ }
    let r;

    if (m === '/user' && method === 'GET') return json(route, { login: state.user });
    if ((r = /^\/contents\/(.+)$/.exec(m))) {
      const p = decodeURIComponent(r[1]);
      if (method === 'GET') {
        const f = filesAt(url.searchParams.get('ref'));
        if (!(p in f)) return json(route, { message: 'Not Found' }, 404);
        return json(route, { path: p, sha: sha(f[p]), encoding: 'base64', content: b64(f[p]) });
      }
      if (method === 'PUT') {
        const content = Buffer.from(body.content || '', 'base64').toString('utf8');
        state.files[p] = content;
        state.commits.push({ message: body.message, files: { [p]: content } });
        const c = id(); commitObjs[c] = { tree: snapshotTree(), message: body.message, parent: head }; head = c;
        return json(route, { content: { path: p, sha: sha(content) }, commit: { sha: head } });
      }
    }
    if (/^\/git\/(ref|refs)\/heads\/.+$/.test(m) && method === 'GET') {
      return json(route, { ref: 'refs/heads/main', object: { sha: head } });
    }
    if (/^\/git\/refs\/heads\/.+$/.test(m) && method === 'PATCH') {
      if (state.onPatch) { const f = state.onPatch; state.onPatch = null; f(); }
      if (!commitObjs[body.sha]) return json(route, { message: 'Unprocessable' }, 422);
      if (commitObjs[body.sha].parent !== head && !body.force) return json(route, { message: 'Update is not a fast forward' }, 422);
      const changed = diff(trees[commitObjs[head].tree] || {}, trees[commitObjs[body.sha].tree] || {});
      for (const k of Object.keys(state.files)) delete state.files[k];
      Object.assign(state.files, trees[commitObjs[body.sha].tree] || {});
      state.commits.push({ message: commitObjs[body.sha].message, files: changed });
      head = body.sha;
      return json(route, { ref: 'refs/heads/main', object: { sha: head } });
    }
    if ((r = /^\/git\/commits\/([0-9a-f]+)$/.exec(m)) && method === 'GET') {
      const c = commitObjs[r[1]];
      return c ? json(route, { sha: r[1], tree: { sha: c.tree }, parents: c.parent ? [{ sha: c.parent }] : [] }) : json(route, { message: 'Not Found' }, 404);
    }
    if ((r = /^\/compare\/([0-9a-f]+)\.\.\.([0-9a-f]+)$/.exec(m)) && method === 'GET') {
      if (!commitObjs[r[1]] || !commitObjs[r[2]]) return json(route, { message: 'Not Found' }, 404);
      const ch = diff(trees[commitObjs[r[1]].tree] || {}, trees[commitObjs[r[2]].tree] || {});
      return json(route, { files: Object.keys(ch).map((filename) => ({ filename })) });
    }
    if (m === '/git/blobs' && method === 'POST') {
      const s = id();
      blobs[s] = body.encoding === 'base64' ? Buffer.from(body.content, 'base64').toString('utf8') : body.content;
      return json(route, { sha: s }, 201);
    }
    if (m === '/git/trees' && method === 'POST') {
      const t = id();
      const files2 = Object.assign({}, trees[body.base_tree] || {});
      for (const e of body.tree || []) {
        if (e.sha === null) delete files2[e.path];
        else files2[e.path] = e.content !== undefined ? e.content : blobs[e.sha];
      }
      trees[t] = files2;
      return json(route, { sha: t }, 201);
    }
    if (m === '/git/commits' && method === 'POST') {
      const c = id();
      commitObjs[c] = { tree: body.tree, message: body.message, parent: (body.parents || [])[0] || null, date: new Date(clock += 60000).toISOString() };
      return json(route, { sha: c, html_url: 'https://github.com/5gsmggjstg-ctrl/soundoff-fm/commit/' + c }, 201);
    }
    if (m === '/commits' && method === 'GET') { // history of one path on main, newest first
      const p = url.searchParams.get('path'), out = [];
      for (let c = head; c && commitObjs[c]; c = commitObjs[c].parent) {
        const o = commitObjs[c], par = o.parent && commitObjs[o.parent];
        const now = (trees[o.tree] || {})[p], before = par ? (trees[par.tree] || {})[p] : undefined;
        if (!p || now !== before) out.push({ sha: c, html_url: 'https://github.com/5gsmggjstg-ctrl/soundoff-fm/commit/' + c,
          commit: { message: o.message, committer: { date: o.date || new Date(clock).toISOString() } } });
      }
      return json(route, out);
    }
    return json(route, { message: 'mock: unhandled ' + method + ' ' + m }, 404);
  })).then(() => state);
}

/* The site the tests run against: the repo's code with its page content frozen to tests/fixtures/site.
   Pages, styles and design layers change whenever the owner edits the live site, so tests never read them
   from the repo. Built once per test process in a temp dir, removed on exit. */
const CONTENT = ['index.html', 'info.html', 'services.html', 'styles.css', 'design',
  'test/index.html', 'test/info.html', 'test/services.html', 'test/styles.css', 'test/design', 'test/flyers.html', 'test/fr'];
const REPO = path.resolve(__dirname, '..');
const SITE = fs.mkdtempSync(path.join(require('os').tmpdir(), 'sof-site-'));
fs.cpSync(REPO, SITE, { recursive: true, filter: (src) => !/^(\.git|node_modules|tests)$/.test(path.relative(REPO, src).split(path.sep)[0]) });
for (const c of CONTENT) fs.rmSync(path.join(SITE, c), { recursive: true, force: true });
fs.cpSync(path.join(__dirname, 'fixtures', 'site'), SITE, { recursive: true });
process.on('exit', () => { try { fs.rmSync(SITE, { recursive: true, force: true }); } catch (e) {} });

/* Versions and Account live in the top bar's ⋯ menu: open the menu, then press the item (sel is '#verBtn' or '#acctBtn') */
async function menuItem(page, sel) { await page.click('#moreBtn'); await page.click(sel); }
/* The inspector's Page panel: on a phone the sheet is collapsed to its header, so open it first (a no-op on desktop or when open) */
async function inspector(page) {
  if (await page.evaluate(() => matchMedia('(max-width:600px)').matches && !document.querySelector('#insp').classList.contains('open'))) {
    await page.click('#ih'); await page.waitForFunction(() => !document.querySelector('#ib').inert);
    await page.waitForTimeout(450); // the sheet slides up
  }
}
/* Inspector button helpers: act() presses a visible, enabled [data-a] button (false if absent, disabled or hidden); has() only checks it */
const act = (s, a) => s.fr.evaluate((x) => { const b = parent.document.querySelector('#ib [data-a="' + x + '"]'); if (!b || b.disabled || b.closest('[hidden]')) return false; b.click(); return true; }, a);
const has = (s, a) => s.fr.evaluate((x) => { const b = parent.document.querySelector('#ib [data-a="' + x + '"]'); return !!b && !b.disabled && !b.closest('[hidden]'); }, a);
module.exports = { serve, browser, closeBrowser, mockGitHub, SITE, menuItem, inspector, act, has };
