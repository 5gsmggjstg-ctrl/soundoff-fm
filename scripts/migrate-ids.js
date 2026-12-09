#!/usr/bin/env node
'use strict';
/* One-time migration (re-runnable, idempotent): gives every editable block a stable data-b id
   and links the editor's design CSS from each page. String edits only, nothing else changes.
   Usage: node scripts/migrate-ids.js [page.html ...]   (default: the six site pages) */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_PAGES = ['index.html', 'services.html', 'info.html', 'test/index.html', 'test/services.html', 'test/info.html'];
const COMMENT = '/* written by the soundOFF editor */\n';
const ents = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };

const text = (h) => h.replace(/<[^>]*>/g, ' ').replace(/&[#\w]+;/g, (m) => ents[m] || ' ');
function slug(s, words) {
  let w = s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  if (words) w = w.slice(0, words);
  let r = w.join('-');
  if (r.length > 40) r = r.slice(0, 40).replace(/-[^-]*$/, '') || r.slice(0, 40);
  return r.replace(/-+$/, '') || 'block';
}

function migrate(rel) {
  const file = path.join(ROOT, rel);
  let html = fs.readFileSync(file, 'utf8');
  const pre = rel.startsWith('test/') ? '/test' : '';
  const stem = path.basename(rel, '.html');
  const used = new Set((html.match(/ data-b="[^"]*"/g) || []).map((m) => m.slice(9, -1)));
  const unique = (id) => { let r = id, n = 2; while (used.has(r)) r = id + '-' + n++; used.add(r); return r; };
  const lines = html.split('\n');
  let zone = null;
  let blocks = 0;
  for (let i = 0; i < lines.length; i++) {
    let l = lines[i];
    if (/<main id="info"><div class="wrap">/.test(l)) zone = 'info';
    else if (/^<section id="book">/.test(l)) zone = 'book';
    else if (/^<\/div><\/main>|^<\/section>/.test(l) || /<\/section>/.test(l)) { if (zone) { zone = null; continue; } }
    if (!zone) continue;
    const m = /^(?:<main id="info"><div class="wrap">)?<(h1|p|details|form)\b([^>]*)>/.exec(l);
    if (!m) continue;
    if (zone === 'book' && !/^<(h1|form)\b/.test(l)) continue;
    const tag = m[1];
    if (/ data-b="/.test(m[0])) continue;
    const inner = l.slice(m[0].length);
    let id;
    if (tag === 'form') id = 'form';
    else if (tag === 'h1') id = slug(text(inner.replace(/<button[\s\S]*?<\/button>/g, '')));
    else if (tag === 'details') {
      const t = /data-t="([^"]*)"/.exec(inner);
      const label = slug(text(t ? t[1] : inner));
      id = (/class="[^"]*\bpr\b/.test(m[2]) ? 'step-' : 'setlist-') + label;
      if (id.length > 40) id = id.slice(0, 40).replace(/-+$/, '');
    } else id = slug(text(inner), 4);
    l = l.slice(0, m[0].length - 1 + 0).replace(/^(.*<(?:h1|p|details|form)\b)/, '$1 data-b="' + unique(id) + '"') + l.slice(m[0].length - 1);
    lines[i] = l;
    blocks++;
  }
  html = lines.join('\n');
  const links = ['<link rel="stylesheet" href="' + pre + '/design/site.css">', '<link rel="stylesheet" href="' + pre + '/design/' + stem + '.css">'];
  let anchor = '<link rel="stylesheet" href="styles.css">\n';
  for (const l of links) { // each link goes right after the one before it: styles.css, site.css, <page>.css
    if (!html.includes(l)) html = html.replace(anchor, anchor + l + '\n');
    anchor = l + '\n';
  }
  fs.writeFileSync(file, html);
  return blocks;
}

function ensureDesignFiles(dir) {
  fs.mkdirSync(path.join(ROOT, dir), { recursive: true });
  const j = path.join(ROOT, dir, 'site.json');
  if (!fs.existsSync(j)) fs.writeFileSync(j, '{"v":1}\n');
  const ij = path.join(ROOT, dir, 'index.json'); // the home page's own layout file (it has no blocks yet, so it stays empty)
  if (!fs.existsSync(ij)) fs.writeFileSync(ij, '{"v":1}\n');
  for (const f of ['site', 'index', 'services', 'info']) {
    const c = path.join(ROOT, dir, f + '.css');
    if (!fs.existsSync(c)) fs.writeFileSync(c, COMMENT);
  }
}

const pages = process.argv.length > 2 ? process.argv.slice(2) : DEFAULT_PAGES;
for (const p of pages) console.log(p, migrate(p), 'blocks');
for (const d of new Set(pages.map((p) => (p.startsWith('test/') ? 'test/design' : 'design')))) ensureDesignFiles(d);
