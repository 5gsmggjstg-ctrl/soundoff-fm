# Art-board editor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the v1 in-page editor with an art-board editor at `/edit/` that shows the real page in a Desktop or Phone screen, lets the owner move, size, format and restyle blocks with snapping guides, and publishes text to the HTML and design changes to editor-owned CSS files in one commit, offline-capable.

**Architecture:** `/edit/` is a shell page (zoom, pan, floating pills, Styles card) holding the real page in a same-origin iframe; the shell injects `edit/frame.js` into the frame, so `site.js` effects run exactly as for visitors. All visual changes live in a JSON model per page plus one for the site, compiled to `design/<page>.css` and `design/site.css`; text changes are applied to a clean parse of the page source and serialised with v1's byte-identical serialiser. Publishing is one Git Data API commit to `main`.

**Tech Stack:** Plain browser JavaScript (no build step, no dependencies, same style as `site.js`); pure modules usable from Node for tests; tests with `node --test` and the preinstalled `playwright` (Chromium, iPhone 13 profile and 1280px desktop); a Vercel serverless function in the `list` repo for sign-in.

**Spec:** `docs/superpowers/specs/2026-12-09-art-board-editor-design.md`

## Global Constraints

- Static site on GitHub Pages from `main` of `5gsmggjstg-ctrl/soundoff-fm`; no build step; visitors never download editor code.
- Saving with no edits leaves every HTML file byte-identical.
- Screens: Desktop 1280x800, Phone 390x844. Breakpoint: Phone rules `@media (max-width:600px)`, Desktop rules `@media (min-width:601px)`.
- Per screen: position, width, text sizes (style sizes and per-block size overrides). Shared: bold, italic, align, groups, interactions, fade-in.
- Snap threshold 6 screen px (divide by zoom for page px). Alt/Option disables snapping. Targets: other blocks' left/centre/right and top/middle/bottom, page centre, content column edges.
- Zoom range 20%-400%; pinch, Ctrl/Cmd+scroll (step `exp(-clamp(deltaY,-25,25)*0.01)`), Ctrl/Cmd + = / - / 0, pill - % + Fit.
- Text styles and defaults: Heading `#info h1,#book h1` 29px; Subheading `#info summary .lb` 16px; Body `#info .wrap>p,#info details>p` 16px.
- Interactions: hover speed `--in` 0-600 ms (default 90); hover look fill (default) | underline | glow | none; easing `--ez`: smooth `cubic-bezier(.45,0,.55,1)` (default), linear `linear`, snappy `cubic-bezier(.2,.9,.1,1)`, bouncy `cubic-bezier(.34,1.56,.64,1)`; page fade-in 0-1500 ms (default 200) with Replay. No custom CSS box, no spinner control, no Hide, no credits UI.
- Colours: selection #3d8bff, guides #ffd400, accent orangered; editor type Courier Prime; touch targets 40-44px.
- Only GitHub account `5gsmggjstg-ctrl` may publish.
- `/test/` pages read and write only `test/` files and `test/design/`.
- Commit messages end with the session's Co-Authored-By / Claude-Session lines. Work on branch `claude/project-thread-u9mxa6`.

## Review Focus

1. A block dragged far outside the page or the column: expect it clamped so at least 40px of it stays inside the page width; test in Task 6.
2. Windows between 601 and 1279px wide (tablet, small laptop): expect moved blocks to keep proportions inside the column and never cause horizontal scroll; test in Task 3 (percent units) and Task 6 (800px e2e).
3. Tapping a dropdown title without moving: expect it to open/close as on the live site, not to start a drag or swallow the tap; test in Task 6.
4. A draft saved before someone (or another device) published the same page: expect the draft offered as "set aside" with Restore anyway / Discard, never silently applied; test in Task 9.
5. Two-finger pinch that begins while one finger is dragging a block: expect the drag cancelled and the block back where it was, then zoom; test in Task 6.

---

## File structure

| Path | Responsibility |
|---|---|
| `edit/index.html` | Shell markup and styles: frame, floating pills, Styles card, help card. |
| `edit/shell.js` | Hash routing, device screens, zoom/pan/pinch, pills, Styles card wiring, frame injection, publish button, SW registration. |
| `edit/frame.js` | In-frame UI: selection, marquee, groups, drag/resize with guides, block toolbar, text toolbar, live CSS. |
| `edit/lib/model.js` | Pure design model ops and CSS compiler. |
| `edit/lib/snap.js` | Pure snapping maths. |
| `edit/lib/serialize.js` | v1 serialiser (clean, bodyHTML, splice) generalised to a parsed Document; `applyTextEdits`. |
| `edit/lib/github.js` | Read files and atomic multi-file commit via Git Data API; conflict detection. |
| `edit/lib/store.js` | Drafts, undo history and publish queue in IndexedDB (localStorage fallback). |
| `edit/edit.webmanifest` | Home-screen manifest for the editor (start_url `/edit/`). |
| `sw.js` | Service worker, registered only by `/edit/`, scope `/`. |
| `design/site.css`, `design/<page>.css`, `design/*.json`, `test/design/*` | Editor-owned design layer. |
| `site.js`, `test/site.js`, `index.html`, `test/index.html` | `?edit` now redirects to `/edit/#<page>`. |
| `edit.js` | Removed (v1). |
| `tests/unit/*.test.js`, `tests/e2e/*.test.js`, `tests/helpers.js` | Tests (`node --test tests/`). |
| `list` repo: `api/github-auth.js`, `docs/editor-sign-in.md` | Sign-in function and owner setup steps. |

Module convention for `edit/lib/*.js`: an IIFE that assigns `window.SOF.<name>` in the browser and `module.exports` in Node (`typeof module!=='undefined'`). Pages are named by path without extension: `index`, `services`, `info`, `test/index`, `test/services`, `test/info`.

---

### Task 1: Start from v1, test harness, serialiser module

**Files:**
- Merge: `origin/claude/project-thread-d12oo7` into `claude/project-thread-u9mxa6`
- Create: `edit/lib/serialize.js`, `tests/helpers.js`, `tests/unit/serialize.test.js`, `package.json` (`{"private":true,"scripts":{"test":"node --test tests/"}}`)

**Interfaces:**
- Produces: `SOF.serialize.cleanBodyHTML(doc: Document) -> string`; `SOF.serialize.splice(src: string, bodyHtml: string) -> string`; `SOF.serialize.applyTextEdits(src: string, edits: {[id: string]: string}, parse: (s)=>Document) -> string` (sets `innerHTML` of `[data-b=id]`, returns `splice(src, cleanBodyHTML(doc))`).
- Produces (`tests/helpers.js`): `serve(root) -> Promise<{url, close}>` (static server on a free port, `.html` fallback for extensionless paths); `browser()` -> shared Chromium; `mockGitHub(page, files: {[path]: string}) -> {commits: Array}` (routes `api.github.com` contents/git endpoints over the in-memory files).

- [ ] **Step 1:** `git fetch origin claude/project-thread-d12oo7 && git merge --no-edit FETCH_HEAD`; expect `edit.js` present.
- [ ] **Step 2: Write the failing test** `tests/unit/serialize.test.js` → `test('no-edit round trip is byte-identical on all six pages')`: in Chromium, for each of the six HTML files, `assert.equal(splice(src, cleanBodyHTML(new DOMParser().parseFromString(src,'text/html'))), src)`. Also `test('applyTextEdits changes only the edited block')`: on `services.html` with a temporary `data-b="t"` on the first `.wrap>p`, edit to `'Hello'`; expect the output to differ from the source only inside that `<p>`.
- [ ] **Step 3:** Run `node --test tests/unit/serialize.test.js` → FAIL (module missing).
- [ ] **Step 4:** Move v1's `clean`, `BOOL`, `SVGVOID`, `bodyHTML`, `splice` into `edit/lib/serialize.js`, taking a Document instead of the live `document.body`; add `applyTextEdits`.
- [ ] **Step 5:** Run → PASS. **Step 6:** Commit "Editor v2: serialiser module and test harness".

### Task 2: Block ids and design links (one-time migration)

**Files:**
- Create: `scripts/migrate-ids.js` (Node, run once, kept for test pages created later), `design/site.json` `{"v":1}`, `design/site.css`, `test/design/site.json`, `test/design/site.css`
- Modify: all six HTML pages (attributes and one `<link>` only)
- Test: `tests/unit/migration.test.js`

**Interfaces:**
- Produces: every block (`#info .wrap>*`, `#book>h1`, `#book>form`) carries a unique, readable `data-b` (slug of its text, e.g. `music-curation`, `process`, `setlist-sunrays-on-cold-skin`, `start-here`, `form`; suffix `-2` on clashes). Each page `<head>` gets `<link rel="stylesheet" href="/design/site.css">` (test pages: `/test/design/site.css`) right after `styles.css`, and pages with blocks also `/design/<page>.css`. Empty CSS files hold one comment line `/* written by the soundOFF editor */` so links never 404. (This deliberately differs from the spec's "files with no rules are not created": a linked file that does not exist would cost visitors a failed request on every page.)

- [ ] **Step 1: Write the failing tests:** `test('every block has a unique data-b')`; `test('migration changes nothing but data-b attributes and design links')` (strip both from migrated files with a regex and compare to `git show main:<file>`); `test('pages look identical after migration')` (Playwright screenshots of each page at 1280x800 and iPhone 13 before/after, pixel-equal with animations disabled).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Write and run `scripts/migrate-ids.js` (string edits on the source, not DOM serialisation). **Step 4:** Run → PASS. **Step 5:** Commit.

### Task 3: Design model and CSS compiler

**Files:** Create `edit/lib/model.js`; Test `tests/unit/model.test.js`

**Interfaces:**
- Page model: `{v:1, desktop:{[id]:{x?,y?,w?,size?}}, phone:{...}, fmt:{[id]:{b?,i?,al?}}, groups:string[][]}` — `x`,`w` in percent of the parent's content width (2 decimals), `y` and `size` in px (integers). Site model: `{v:1, styles:{desktop:{heading?,sub?,body?}, phone:{...}}, ix:{hoverMs?,hover?,ease?,fadeMs?}}`. Only non-default values stored; empty objects removed.
- Produces: `SOF.model.STYLES` (selectors and defaults from Global Constraints); `emptyPage()`, `emptySite()`; `setBox(m, screen, id, {x,y,w})`, `setSize(m, screen, ids, px)`, `clearSize(m, screen, ids)`, `setFmt(m, ids, patch)`, `group(m, ids)`, `ungroup(m, id)`, `groupOf(m, id) -> string[]|null`, `resetBlocks(m, screen, ids)` (clears box, size and fmt), `setStyle(site, screen, key, px)`, `applyToAll(page, site, screen, key, px, idsOfStyle)` (sets style, clears those overrides), `setIx(site, patch)` — all return a new model (no mutation). `pageCSS(m, kindOf: (id)=>'heading'|'sub'|'body'|null) -> string`; `siteCSS(site) -> string`; `stringify(m) -> string` (sorted keys, 2-space JSON, trailing newline).

- [ ] **Step 1: Write the failing tests** with exact outputs:
  - `pageCSS` of `{desktop:{process:{x:12.5,y:-8,w:50}}}` contains `@media (min-width:601px){[data-b="process"]{position:relative;left:12.5%;top:-8px;width:50%;max-width:100%}}` and no phone block.
  - phone size override on a `sub` block targets `[data-b="id"] summary .lb{font-size:22px}`; on a `heading` adds `height:auto;line-height:1.1`.
  - `fmt {b:true, al:'center'}` emits outside any media query `[data-b="id"]{font-weight:700;text-align:center}`.
  - `siteCSS` with `ix:{hoverMs:200, ease:'bouncy'}` emits `:root{--in:200ms;--ez:cubic-bezier(.34,1.56,.64,1)}`; `hover:'underline'` emits the underline rules; `fadeMs:600` sets `animation-duration:600ms` on `#info .wrap,#book h1,.qf`; phone heading 22 emits it inside the phone media query with `height:auto`.
  - `pageCSS(emptyPage())` and `siteCSS(emptySite())` equal the one-line header comment.
  - Determinism: same model in different key order gives identical strings.
  - Immutability: `setBox` leaves the input unchanged.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS. **Step 5:** Commit.

### Task 4: Snapping maths

**Files:** Create `edit/lib/snap.js`; Test `tests/unit/snap.test.js`

**Interfaces:**
- Produces: `SOF.snap.targets(rects: Rect[], pageWidth, column:{l,r}) -> {xs:number[], ys:number[]}`; `snapMove(r: Rect, t, threshold) -> {dx, dy, gx:number|null, gy:number|null}` (tries r.l, centre, r.r against xs and r.t, middle, r.b against ys; nearest within threshold wins; ties go to the earlier candidate); `snapResize(r, t, threshold) -> {dw, gx}` (right edge only). `Rect = {l,t,r,b}` in page px.

- [ ] **Step 1: Write the failing tests:** left edge 4px from a target snaps with dx=4 and gx=target; 7px with threshold 6 does not snap; centre snaps to page centre 640 on a 1280 page; nearest of two candidates wins; resize right edge snaps to column right; threshold scales: at zoom 2, threshold passed is 3.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS. **Step 5:** Commit.

### Task 5: Art-board shell and the `?edit` redirect

**Files:**
- Create: `edit/index.html`, `edit/shell.js`, `tests/e2e/shell.test.js`
- Modify: `site.js`, `test/site.js` (the `?edit` hook now does `location.replace('/edit/#'+page)`), `index.html`, `test/index.html` (inline loader likewise); Delete: `edit.js`

**Interfaces:**
- Consumes: none from earlier tasks at runtime except injecting `edit/lib/*.js` and `edit/frame.js` into the frame.
- Produces (on the shell's `window`, used by `frame.js` as `parent.SOFshell`): `{screen:'desktop'|'phone', page:string, zoom:number, wheel(deltaY, x, y), pinch(scale, x, y), key(k), changed()}`; frame coordinates are converted with the iframe's rect and the zoom.
- Hash: `#services`, `#info`, `#index`, `#test/services`… ; unknown page shows the page list. Screen choice remembered in localStorage `sof-edit-screen`; phones (<600px) default to Phone.

- [ ] **Step 1: Write the failing e2e tests:** `/services?edit` lands on `/edit/#services` with the page in the frame and `site.js` effects present (`.cl` knockout layer exists); Desktop frame is 1280x800 and Phone 390x844; zoom buttons change the % label, Fit returns to fit; Ctrl+wheel zoom keeps the point under the cursor within 2px; dragging the desk pans; switching to Phone reloads the frame at 390 wide; visitors loading `/services` without `?edit` request no `/edit/` file (check network log).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement the shell following the sketch's shell (pills top-left/top-right, zoom bottom-right, Styles card and ? card as floating cards; no top bar). **Step 4:** Run → PASS. **Step 5:** Commit.

### Task 6: Selection, groups, drag and resize with guides

**Files:** Create `edit/frame.js`; Test `tests/e2e/layout.test.js`

**Interfaces:**
- Consumes: `SOF.model.*`, `SOF.snap.*`, `parent.SOFshell`.
- Produces (frame `window.SOFframe`): `{state():{page, site, text}, load(state), select(ids: string[]), selected(): string[], onChange(fn)}`; live CSS = a `<style id="sof-live">` appended last in `<head>` holding `siteCSS(site)+pageCSS(page)`; after each change dispatch `resize` so `site.js` rebuilds the knockout clone.

- [ ] **Step 1: Write the failing e2e tests** (desktop 1280 and iPhone 13):
  - drag `process` by (+120,+40) → model desktop `process` has x≈120/columnWidth*100, y=40; phone model untouched; the knockout clone's `[data-b=process]` sits at the same offset.
  - drag near another block's left edge → a `#ffd400` guide is shown and the block lands exactly on that edge; with Alt held it does not snap.
  - resize handle widens the block; width stored in percent; never exceeds 100.
  - Shift-click adds and removes; marquee over three blocks selects three; Group then tapping one selects all three and dragging moves all three by the same offset; Ungroup.
  - Review Focus 1: drag a block 3000px right → clamped so 40px stays within the page.
  - Review Focus 2: after a desktop move at 1280, load the page at 800px wide: no horizontal scroll, block within the column.
  - Review Focus 3: tapping a dropdown title without moving toggles `open`.
  - Review Focus 5: start a one-finger drag then a second finger → block returns to its start and zoom changes.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement (pointer events, `setPointerCapture`, marquee only for mouse on empty page area, 4px move threshold before a drag starts). **Step 4:** Run → PASS. **Step 5:** Commit.

### Task 7: Block toolbar, text styles and the Styles card

**Files:** Modify `edit/frame.js`, `edit/shell.js`, `edit/index.html`; Test `tests/e2e/styles.test.js`

**Interfaces:**
- Consumes: Task 3 `setSize`, `clearSize`, `applyToAll`, `setFmt`, `setStyle`, `setIx`, `resetBlocks`; Task 6 `SOFframe`.
- Block toolbar order: `[Style name (×n)] − NNpx +` · `B` `I` `⇤` `↔` `⇥` · `Select all` · `Group`/`Ungroup` (when relevant) · `Edit` (one block) · `Reset` (only if the selection has a box, size or fmt) · overflow `⋯` with v1's Duplicate, Add text below, Delete, Open by default. Size shows #3d8bff when overridden, with `Apply to all` next to it. Mixed-style selections show "N selected" and no size.
- Styles card sections (collapsible): Text sizes (Heading/Subheading/Body − px +, for the current screen), Interactions (Hover speed slider, Hover look select, Easing select), Animations (Fade-in slider + Replay).

- [ ] **Step 1: Write the failing e2e tests:** `+` twice on Heading `music-curation` on Desktop → override 31, phone unchanged; `Apply to all` → site desktop heading 31, overrides cleared; Styles Body + on Phone changes phone body only; Bold on a 3-block selection sets `fmt.b` on all three and shows on both screens; centre on a dropdown centres its summary; hover look Underline changes the computed hover style of a setlist title; easing Bouncy sets `--ez`; fade slider 600 sets animation-duration 600ms and Replay restarts the animation; Reset clears box, size and fmt for the selection.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit.

### Task 8: Text editing toolbar

**Files:** Modify `edit/frame.js`; Test `tests/e2e/text.test.js`

**Interfaces:**
- Consumes: v1 behaviours moved from the old `edit.js`: `accent()` (toggle `span.accent`), link field (no `prompt()`, `https://` / `mailto:` auto-prefix, `target=_blank rel="noopener noreferrer"` for http links), clear formatting also removes `.accent`, Enter inserts `<br>` except in headings/labels, paste as plain text.
- Produces: `state().text = {[id]: html}` for every edited block (cleaned of editing attributes), consumed by Task 10.
- Toolbar while editing: `B` `I` `U` `A`(orange) `Link` `Clear` · `⇤` `↔` `⇥` · `Done`.

- [ ] **Step 1: Write the failing e2e tests:** double-tap a paragraph, select a word, Bold → `<b>` around it in `state().text[id]`; Accent → `span.accent`; Link `soundoff.fm` → `href="https://soundoff.fm"` with target/rel; Clear removes both; Align centre sets `fmt.al` (shared); Done ends editing and the block toolbar returns; duplicated block (overflow) gets a new unique `data-b`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit.

### Task 9: Undo/redo and drafts

**Files:** Create `edit/lib/store.js`; Modify `edit/frame.js`, `edit/shell.js`; Test `tests/unit/store.test.js`, `tests/e2e/drafts.test.js`

**Interfaces:**
- Produces: `SOF.store.getDraft(page) -> Promise<{baseSha, state, t}|null>`, `putDraft(page, draft)`, `clearDraft(page)`, `enqueue(job)`, `queue() -> Promise<job[]>`, `dequeue(id)`; IndexedDB db `sof-edit`, stores `drafts`, `queue`; falls back to localStorage keys `sof-edit:draft:<page>`, `sof-edit:queue`.
- History: up to 80 snapshots of `SOFframe.state()` per page; Undo/Redo pill and Cmd/Ctrl+Z / Shift+Cmd/Ctrl+Z cover layout, size, fmt, styles, interactions, text.

- [ ] **Step 1: Write the failing tests:** unit: put/get/clear round trip; queue order preserved. e2e: move, resize, bold, then Undo ×3 returns to the original state and Redo ×3 restores it; reload keeps the unpublished state and history position; Review Focus 4: a draft whose `baseSha` differs from the current file sha is offered with "Restore anyway" / "Discard" and not applied until chosen.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit.

### Task 10: Publish (one atomic commit)

**Files:** Create `edit/lib/github.js`; Modify `edit/shell.js`; Test `tests/unit/github.test.js`, `tests/e2e/publish.test.js`

**Interfaces:**
- Produces: `SOF.github.read(path, token) -> Promise<{text, sha}>`; `SOF.github.headSha(token) -> Promise<string>`; `SOF.github.commit({files:[{path, text}], message, parentSha, token}) -> Promise<{sha, url}>` (blobs → tree on parent's tree → commit → `PATCH refs/heads/main`; a 422 on the ref update means `main` moved: re-check whether any of our paths changed since `parentSha`; if not, rebuild on the new head; if so, throw `{stale:true}`).
- Publish builds: HTML via `applyTextEdits` (only if `text` non-empty and output differs), `design/<page>.json`+`.css` and `design/site.json`+`.css` (only if changed); test pages use `test/...` paths. Message: `Edit <page> from the art-board editor`. No changed files → toast "Nothing to publish", no commit.
- Token: v1 path kept (localStorage `sof-edit-token`, ? card has "Use a token" and "Sign out").

- [ ] **Step 1: Write the failing tests:** unit (fetch mocked): commit sends one tree with all files and updates the ref once; ref 422 with unrelated change → retries on new head; with a change to our file → `stale`. e2e (GitHub mocked): no edits → no commit and all files unchanged; a move + a text edit on `services` → exactly one commit touching `services.html`, `design/services.json`, `design/services.css`; the HTML differs from the original only inside the edited block; on `#test/services` paths are under `test/`; stale shows "Changed on GitHub since you opened it" with Publish anyway / Cancel.
- [ ] **Step 2:** FAIL. **Step 3:** Implement; the Publish control lives in the top-right pill (dot when there are unpublished changes; Cmd/Ctrl+S). **Step 4:** PASS. **Step 5:** Commit.

### Task 11: Offline editor and home-screen install

**Files:** Create `sw.js`, `edit/edit.webmanifest`; Modify `edit/index.html`, `edit/shell.js`; Test `tests/e2e/offline.test.js`

**Interfaces:**
- `/edit/` registers `/sw.js` (scope `/`); public pages never register it. Cache `sof-edit-v1` (bump the number when editor files change): editor files on install; pages, `styles.css`, `site.js`, fonts, `spiral.svg`, `design/*` network-first with cache fallback. Requests to `api.github.com` are never cached.
- Manifest: name "soundOFF editor", start_url `/edit/`, display `standalone`, existing icons; linked only from `/edit/index.html`.
- Offline Publish: `enqueue({page, files, parentSha})`, pill shows "Waiting for connection"; on `online` event and on every editor start, drain the queue through Task 10's commit (refreshing sign-in first if needed).

- [ ] **Step 1: Write the failing e2e tests:** after one online visit, `context.setOffline(true)` then reload `/edit/#services` → art board and page render; a move + Publish while offline queues one job and shows the waiting state; going online drains it into exactly one commit; loading `/services` (no `?edit`) in a fresh context registers no service worker.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit.

### Task 12: Sign in with GitHub

**Files:**
- `list` repo (branch `claude/project-thread-u9mxa6`): Create `api/github-auth.js`, `docs/editor-sign-in.md`; Test `scripts/github-auth.test.js`
- soundoff-fm: Modify `edit/shell.js`, `edit/index.html` (? card: "Sign in with GitHub", "Sign out", "Use a token instead")

**Interfaces:**
- `GET /api/github-auth?code=…&state=…` → exchanges the code with `GITHUB_APP_CLIENT_ID` / `GITHUB_APP_CLIENT_SECRET` (GitHub App user-to-server token, app installed only on soundoff-fm with Contents read/write), fetches `/user`, refuses any login other than `5gsmggjstg-ctrl`, and returns a tiny page that `postMessage`s `{token, expires_at, refresh_token}` to `https://soundoff.fm` only, then closes. `GET /api/github-auth?refresh=…` returns a refreshed token (JSON, CORS for `https://soundoff.fm`).
- Editor opens the sign-in in a popup, stores the token like the v1 token, refreshes it before publish when expired.

- [ ] **Step 1: Write the failing test** (`node --test`, fetch mocked): good code + owner login → page posts the token to `https://soundoff.fm`; other login → 403 with "Only the site owner can publish"; missing env → 500 naming the missing variable names.
- [ ] **Step 2:** FAIL. **Step 3:** Implement; write `docs/editor-sign-in.md`: the owner's one-time steps (create the GitHub App with callback URL, install on soundoff-fm only, paste the two values into Vercel → Project → Settings → Environment Variables, redeploy). **Step 4:** PASS. **Step 5:** Commit in `list`; commit editor changes in soundoff-fm.

### Task 13: Whole-flow check and hand-off

**Files:** Modify `docs/superpowers/specs/…` only if behaviour changed; project memory note `site-editor.md`.

- [ ] **Step 1:** Run `node --test tests/` → all pass (report the count).
- [ ] **Step 2:** On iPhone 13 and 1280 desktop: `/services?edit` → move a heading on Phone, bold a paragraph, change Body size on Desktop, edit a word, Publish (mocked) → one commit; screenshots of both screens before/after for the owner.
- [ ] **Step 3:** Open the PR from `claude/project-thread-u9mxa6` (supersedes PR 3; note that in the description) and update project memory `site-editor.md` (how v2 saves, where the design layer lives, sign-in setup status).
