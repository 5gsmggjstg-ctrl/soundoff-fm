# Hide and Delete pages from the editor

Owner's ask (Dec 16): "How can I remove/hide pages?" — chose "Add Hide and Delete to the editor": the page dropdown gets Hide (the menu link goes away, the page still opens from a direct link, search engines don't index it) and Delete (the page goes away, restorable from Versions). Test first, then Promote.

## Context
- Editor: edit/shell.js (S = SOFshell; PAGES list at top, NO_LIVE for test/fr; page dropdown #pgBtn/#pgCard/#pgList built around line 927; runJob/copyBuild/liveFromTest/onPublished; readAll; KEYS5), edit/lib/github.js (G.commit: one Git Data API commit; G.paths(page) gives html/pageJson/pageCss/siteJson/siteCss paths), edit/lib/model.js (site model -> design/site.css), edit/frame.js + edit/history.js (undo/redo of the design state), Versions card #ver (G.history, Restore onto test).
- The editor edits only test pages; live changes only by Promote (#publishX). Every version must stay recoverable (git history).
- Site nav: `<nav class="navigation">` and a duplicate `.hd .navigation` in services; links `href="/test/<page>"` on test pages, `href="/<page>"` on live; site.js clones #info into `.cl`. Test pages already carry `<meta name="robots" content="noindex">`; liveFromTest strips it. There is no robots.txt or sitemap.
- Tests: `npm test` (Playwright, GitHub mocked by tests/helpers.js mockGitHub — extend the mock for tree deletions (sha:null) and commit-history lookups if needed). Baseline: 3 migration tests fail, 1 skipped.

## Design (binding)
1. Source of truth: the SITE model gets `pages`: `{ "<name>": "hidden" | "deleted" }`, name = page path without the `test/` prefix (e.g. `flyers`, `fr/flyers`). Stored in site.json, so test/design/site.json holds the test state and Promote (which copies siteJson) carries it to live. Changing it is an ordinary design edit: it goes through history (undo/redo), drafts and the dirty dot, and is published by Publish.
2. Site CSS (model.js) for each hidden or deleted name: `.navigation a[href="/test/<name>"],.navigation a[href="/<name>"]{display:none}` (also covers the .cl clone and the .hd copy). Home (`index`, `fr/index`) can never be hidden or deleted.
3. Reconcile on every publish/promote commit (in the same atomic commit), for the TARGET's pages (test pages on a test publish, live pages on Promote; never touch the other target):
   - hidden: the page's HTML head has `<meta name="robots" content="noindex">` (test pages already have it; add it on live). Un-hidden live page: remove it. (liveFromTest must keep noindex when the page is hidden.)
   - deleted: delete the page's HTML and its page design json/css (tree entries with `sha: null`; extend G.commit to accept `{path, delete:true}`). 
   - not deleted but the file is missing and the page existed before (Restore): recreate the HTML and design files from the last commit where they existed (GitHub commits API `?path=` then contents at the deleting commit's parent). For a live page missing because it was never promoted, do nothing (first Promote already creates it).
4. Page dropdown (#pgCard): each page row (except home) gets small Hide/Show and Delete controls (≥40px tall on phone, art-board styling); hidden pages show a "hidden" tag; deleted pages leave the main list and appear under a "Deleted" heading with a Restore button. Delete asks first (confirm card, like the existing confirm cards): "Delete the <name> page from test? Live keeps it until you Promote. You can Restore it here or from Versions." Deleting the page that is open: after Publish, the editor opens home.
5. Deleted pages are not openable (hash to a deleted page opens home with a toast). PAGES stays the list of known pages; the dropdown filters by the model.
6. Nothing editor-made in published HTML except the noindex meta for hidden pages. sw.js CACHE -> sof-edit-v20 (edit/ files change); new edit/ files go into EDITOR.

## Tests (Playwright, real clicks/taps, desktop and phone)
- Hide flyers on test: dropdown shows "hidden"; frame nav link is hidden (computed display none) on services; Publish (mocked) writes test/design/site.json with pages.flyers="hidden" and site.css rule; test/flyers.html unchanged (already noindex). Undo restores. Show reverses.
- Promote after hiding: live design/site.json carries it; live flyers.html (if exists) gains the noindex meta; un-hide + Promote removes it.
- Delete flyers on test: confirm card; Publish deletes test/flyers.html and test/design/flyers.json/.css in the same commit; live files untouched; dropdown lists it under Deleted; opening #test/flyers goes home.
- Restore: Restore + Publish recreates the deleted files with their previous content.
- Home rows have no Hide/Delete. Phone ≥40px controls in the card.

## Owner notes (Dec 16, 11 AM)
- Flyers is the first page the owner will remove (exists only on test; live has no flyers page or link). Use flyers as the main test case.
- French pages are not edited yet and must never be indexed: test/fr/* always keep `<meta name="robots" content="noindex">` whatever their Hide state (reconcile never removes it from a test page; fr pages have no live twin — NO_LIVE). Add a test asserting un-hiding fr/flyers and publishing keeps the meta.
