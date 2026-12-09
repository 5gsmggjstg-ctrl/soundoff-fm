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
    if (!isFile(f)) { res.writeHead(404); return res.end('not found'); }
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
      b.newContext = async (...a) => {
        const ctx = await newContext(...a);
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

/* In-memory GitHub: contents GET/PUT and git data (refs, commits, trees, blobs).
   files: {[path]: string}, mutated by commits. Returns (a promise of) {files, commits};
   commits entries are {message, files:{[path]: content|null}}. Always `await` it. */
function mockGitHub(page, files) {
  const state = { files, commits: [] };
  const blobs = {}, trees = {}, commitObjs = {};
  let n = 0;
  const id = () => crypto.createHash('sha1').update('o' + (++n)).digest('hex');
  let head = id();
  commitObjs[head] = { tree: null, message: 'initial' };
  const json = (route, body, status) => route.fulfill({
    status: status || 200, contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body),
  });
  const snapshotTree = () => { const t = id(); trees[t] = Object.assign({}, state.files); return t; };
  commitObjs[head].tree = snapshotTree();

  return page.route('https://api.github.com/**', async (route) => {
    const req = route.request();
    const method = req.method();
    const url = new URL(req.url());
    const m = url.pathname.replace(/^\/repos\/[^/]+\/[^/]+/, '');
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: {
      'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    let body = {};
    try { body = req.postDataJSON() || {}; } catch (e) { /* no body */ }
    let r;

    if ((r = /^\/contents\/(.+)$/.exec(m))) {
      const p = decodeURIComponent(r[1]);
      if (method === 'GET') {
        if (!(p in state.files)) return json(route, { message: 'Not Found' }, 404);
        return json(route, { path: p, sha: sha(state.files[p]), encoding: 'base64', content: b64(state.files[p]) });
      }
      if (method === 'PUT') {
        const content = Buffer.from(body.content || '', 'base64').toString('utf8');
        state.files[p] = content;
        state.commits.push({ message: body.message, files: { [p]: content } });
        head = id(); commitObjs[head] = { tree: snapshotTree(), message: body.message };
        return json(route, { content: { path: p, sha: sha(content) }, commit: { sha: head } });
      }
    }
    if (/^\/git\/(ref|refs)\/heads\/.+$/.test(m) && method === 'GET') {
      return json(route, { ref: 'refs/heads/main', object: { sha: head } });
    }
    if (/^\/git\/refs\/heads\/.+$/.test(m) && method === 'PATCH') {
      if (!commitObjs[body.sha]) return json(route, { message: 'Unprocessable' }, 422);
      const prev = trees[commitObjs[head].tree] || {}, next = trees[commitObjs[body.sha].tree] || {};
      const changed = {};
      for (const k of Object.keys(next)) if (next[k] !== prev[k]) changed[k] = next[k];
      for (const k of Object.keys(prev)) if (!(k in next)) changed[k] = null;
      for (const k of Object.keys(state.files)) delete state.files[k];
      Object.assign(state.files, next);
      state.commits.push({ message: commitObjs[body.sha].message, files: changed });
      head = body.sha;
      return json(route, { ref: 'refs/heads/main', object: { sha: head } });
    }
    if ((r = /^\/git\/commits\/([0-9a-f]+)$/.exec(m)) && method === 'GET') {
      const c = commitObjs[r[1]];
      return c ? json(route, { sha: r[1], tree: { sha: c.tree } }) : json(route, { message: 'Not Found' }, 404);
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
      commitObjs[c] = { tree: body.tree, message: body.message };
      return json(route, { sha: c }, 201);
    }
    return json(route, { message: 'mock: unhandled ' + method + ' ' + m }, 404);
  }).then(() => state);
}

module.exports = { serve, browser, closeBrowser, mockGitHub };
