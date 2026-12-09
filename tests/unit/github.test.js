'use strict';
const test = require('node:test');
const assert = require('node:assert');
const gh = require('../../edit/lib/github.js');

/* A scripted fake of the Git Data API. `patchFail` = number of ref updates to answer 422; `moved(files)` runs when a 422 is issued. */
function fake(opts) {
  opts = opts || {};
  const log = [];
  let head = 'h1', n = 0;
  const trees = { t1: {} };
  const commits = { h1: { tree: 't1' } };
  let patchFail = opts.patchFail || 0;
  global.fetch = async (url, init) => {
    init = init || {};
    const method = init.method || 'GET', u = new URL(url), p = u.pathname.replace(/^\/repos\/[^/]+\/[^/]+/, '');
    const body = init.body ? JSON.parse(init.body) : null;
    log.push({ method, p, body, auth: init.headers && init.headers.Authorization });
    const ok = (j, status) => ({ ok: true, status: status || 200, json: async () => j });
    let r;
    if (p === '/git/ref/heads/main') return ok({ object: { sha: head } });
    if ((r = /^\/git\/commits\/(\w+)$/.exec(p)) && method === 'GET') return ok({ sha: r[1], tree: { sha: commits[r[1]].tree } });
    if (p === '/git/blobs') return ok({ sha: 'b' + (++n) }, 201);
    if (p === '/git/trees') { trees['t' + (++n)] = body; return ok({ sha: 't' + n }, 201); }
    if (p === '/git/commits') { commits['c' + (++n)] = { tree: body.tree }; return ok({ sha: 'c' + n, html_url: 'https://github.com/x/y/commit/c' + n }, 201); }
    if (p === '/git/refs/heads/main' && method === 'PATCH') {
      if (patchFail > 0) {
        patchFail--; head = 'h2'; commits.h2 = { tree: 't1' };
        return { ok: false, status: 422, json: async () => ({ message: 'Update is not a fast forward' }) };
      }
      head = body.sha; return ok({ object: { sha: head } });
    }
    if ((r = /^\/compare\/(\w+)\.\.\.(\w+)$/.exec(p))) return ok({ files: (opts.changed || []).map((filename) => ({ filename })) });
    if ((r = /^\/contents\/(.+)$/.exec(p))) {
      if (opts.contents && decodeURIComponent(r[1]) in opts.contents) return ok({ sha: 'sha1', encoding: 'base64', content: Buffer.from(opts.contents[decodeURIComponent(r[1])]).toString('base64') });
      return { ok: false, status: 404, json: async () => ({}) };
    }
    return { ok: false, status: 500, json: async () => ({ message: 'unhandled ' + method + ' ' + p }) };
  };
  return log;
}
const FILES = [{ path: 'services.html', text: '<p>hi é</p>' }, { path: 'design/services.json', text: '{}\n' }, { path: 'design/services.css', text: 'a{}\n' }];
const count = (log, m, p) => log.filter((x) => x.method === m && x.p === p).length;

test('commit sends every file in one tree and updates the ref once', async () => {
  const log = fake();
  const r = await gh.commit({ files: FILES, message: 'Edit services from the art-board editor', parentSha: 'h1', token: 'tok' });
  assert.strictEqual(count(log, 'POST', '/git/blobs'), 3);
  assert.strictEqual(count(log, 'POST', '/git/trees'), 1);
  assert.strictEqual(count(log, 'POST', '/git/commits'), 1);
  assert.strictEqual(count(log, 'PATCH', '/git/refs/heads/main'), 1);
  const tree = log.find((x) => x.p === '/git/trees').body;
  assert.strictEqual(tree.base_tree, 't1');
  assert.deepStrictEqual(tree.tree.map((e) => e.path).sort(), FILES.map((f) => f.path).sort());
  assert.ok(tree.tree.every((e) => e.mode === '100644' && e.type === 'blob' && /^b\d+$/.test(e.sha)));
  const blob = log.find((x) => x.p === '/git/blobs').body;
  assert.strictEqual(Buffer.from(blob.content, 'base64').toString('utf8'), FILES[0].text);
  const c = log.find((x) => x.p === '/git/commits').body;
  assert.deepStrictEqual(c.parents, ['h1']);
  assert.strictEqual(c.message, 'Edit services from the art-board editor');
  assert.strictEqual(log.find((x) => x.method === 'PATCH').body.force, false);
  assert.ok(log.every((x) => x.auth === 'Bearer tok'));
  assert.ok(/^c\d+$/.test(r.sha) && r.url.includes('/commit/' + r.sha));
});

test('ref 422 with an unrelated change on main: rebuilt on the new head, committed again', async () => {
  const log = fake({ patchFail: 1, changed: ['about.html'] });
  const r = await gh.commit({ files: FILES, message: 'm', parentSha: 'h1', token: 't' });
  assert.strictEqual(count(log, 'PATCH', '/git/refs/heads/main'), 2);
  assert.strictEqual(count(log, 'POST', '/git/commits'), 2);
  const cs = log.filter((x) => x.p === '/git/commits' && x.method === 'POST');
  assert.deepStrictEqual(cs[0].body.parents, ['h1']);
  assert.deepStrictEqual(cs[1].body.parents, ['h2']);
  assert.ok(r.sha);
});

test('ref 422 with a change to one of our files: stale, nothing more is written', async () => {
  const log = fake({ patchFail: 1, changed: ['design/services.css'] });
  await assert.rejects(gh.commit({ files: FILES, message: 'm', parentSha: 'h1', token: 't' }), (e) => e.stale === true);
  assert.strictEqual(count(log, 'PATCH', '/git/refs/heads/main'), 1);
});

test('read decodes UTF-8 and returns the sha; a missing file is null; headSha reads main', async () => {
  fake({ contents: { 'services.html': 'café ✓' } });
  assert.deepStrictEqual(await gh.read('services.html', 't'), { text: 'café ✓', sha: 'sha1' });
  assert.strictEqual(await gh.read('nope.html', 't'), null);
  assert.strictEqual(await gh.headSha('t'), 'h1');
});

test('other failures throw with the status', async () => {
  global.fetch = async () => ({ ok: false, status: 401, json: async () => ({ message: 'Bad credentials' }) });
  await assert.rejects(gh.read('x.html', 't'), (e) => e.status === 401);
  await assert.rejects(gh.headSha('t'), (e) => e.status === 401);
});

test('paths: test pages write under test/', () => {
  assert.deepStrictEqual(gh.paths('services'), { html: 'services.html', pageJson: 'design/services.json', pageCss: 'design/services.css', siteJson: 'design/site.json', siteCss: 'design/site.css' });
  assert.deepStrictEqual(gh.paths('test/services'), { html: 'test/services.html', pageJson: 'test/design/services.json', pageCss: 'test/design/services.css', siteJson: 'test/design/site.json', siteCss: 'test/design/site.css' });
  assert.strictEqual(gh.paths('index').html, 'index.html');
  assert.strictEqual(gh.paths('test/index').pageCss, 'test/design/index.css');
});
