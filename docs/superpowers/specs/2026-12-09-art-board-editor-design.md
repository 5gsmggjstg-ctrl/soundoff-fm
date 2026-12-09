# soundOFF.fm art-board editor: design

Date: 2026-12-09. Status: draft for approval (reviewer check done).
Prototype everything below was tried on: "Services art board" artifact (claude.ai/artifact/AL9ZcmjH66ZUFupyfAm1CH), source of the sketch kept outside the repo.

## Why

The owner wants to change soundoff.fm by tapping on the page itself and changing it, never by explaining a change in chat. The site should eventually grow (more pages, client list, playlists, blog, SEO, social) and be "an easy bookmark", a place that makes the internet fun again. This phase is only the editor; it has to be painless, mostly used from a phone, and must not alter the existing design unless the owner changes something.

## Goals (this phase)

1. **Art board.** The real page (real CSS, wordmark, knockout, scroll effects, nav) shown inside a Desktop (1280x800) or Phone (390x844) screen on a dotted desk. Zoom with pinch, Ctrl/Cmd+scroll, Ctrl/Cmd +/-/0 and a floating -, %, +, Fit pill; zoom centres on the fingers/cursor. Pan by dragging the desk or scrolling it; the page scrolls inside its screen as normal.
2. **Free placement with snapping guides.** Drag any block anywhere. Yellow guide lines appear and snap (threshold 6 screen px) when a block's left/centre/right or top/middle/bottom lines up with another block, the page centre, or the content column's edges. Alt/Option disables snapping. A blue handle on the right edge changes width (snaps too). Height follows content. No column grid.
3. **Separate phone arrangement.** Desktop and Phone each keep their own positions, widths and text sizes (style sizes and per-block size overrides), so headings can be smaller on phones. Bold, italic, alignment, groups and interactions are shared by both. Phone starts as the site's own mobile layout; changing position, width or size on Phone never changes Desktop and vice versa. *Decided by the owner.*
4. **Selection and batch editing.** Tap to select; Shift/Cmd-click to add or remove; drag a box on empty page area (mouse) to marquee-select; "Select all" selects every block of the same text style (the phone route to batch editing). Every toolbar action applies to the whole selection. Group (Cmd/Ctrl+G, Shift to ungroup) keeps blocks together: selecting one selects the group, and they move together.
5. **Text styles.** Three site-wide styles: Heading (`#info h1`, `#book h1`), Subheading (dropdown titles `summary .lb`), Body (`.wrap>p`, `details>p`). The Styles card sets each style's size for the screen being viewed (Desktop or Phone); every block using it on that screen follows. Changing size from a block's toolbar overrides that block only; the number shows blue; "Apply to all" turns it into the style's new size. Reset returns a block to its original spot, size and format.
6. **Block toolbar (floating, simple).** Style name and size - / +, Bold, Italic, Align left/centre/right, Select all, Group/Ungroup (when relevant), Edit, Reset (only when something changed). No Hide.
7. **Text toolbar.** On double-tap or Edit: Bold, Italic, Underline, Orange accent (`span.accent`), Link (inline URL field, no prompt()), Clear formatting, Align left/centre/right, Done. Applies to the highlighted words.
8. **Interactions and animations (Styles card, collapsible sections).** Hover speed (`--in`, 0-600 ms), hover look (Orange fill = current, Underline, Glow, None), easing (`--ez`: Smooth = current, Linear, Snappy, Bouncy), page fade-in length (0-1500 ms, with Replay). No custom CSS box and no spinner control: the owner said they don't need them.
9. **Floating chrome only.** Pills: Desktop/Phone (top left); Undo, Styles, ? (top right; ? holds a five-line how-to and Reset everything); zoom (bottom right). Styles opens a floating card. No top bar, no instruction banner.
10. **Undo/redo** for every action above, Cmd/Ctrl+Z, plus drafts that survive reloads.
11. **One-tap sign-in** instead of pasting a GitHub token.
12. **Works without wifi.** On mobile data the editor works like any web page. With no connection at all: the editor opens from the phone (home-screen install), edits are kept on the device and publish automatically when the connection returns.
13. **Preview before publish.** Edits are drafts until Publish; the art board is the preview. /test pages keep working as a sandbox.

## Non-goals (later phases, already agreed in order)

- New pages, shared header/footer templates, collections (blog, client list, playlists), SEO pages: phase 2. Adding a page needs templates first.
- Social and connectors (Spotify, Instagram, Are.na): phase 3.
- The experimental "fun internet" layer: phase 4.
- Image upload/auto-shrink: deferred to phase 2 (the site has no images today). *Claude's call.*
- An "inspired by"/credits UI. Decided against: Claude names references in its own proposals; the owner does not post credits.
- Fixing the existing phone bug where "MUSIC CURATION" wraps into the intro line (fixed `h1` height of 22px): separate small fix, not part of this work.

## Anti-goals (failure even if it "works")

- Any change to a page's look or bytes when the owner changed nothing there. Saving with no edits must leave HTML files byte-identical (PR 3 already proves this for body saves).
- Visitors downloading editor code, or the public site getting slower in a noticeable way.
- Breaking the knockout wordmark, scroll-driven footer, dropdown animations, tooltip or form.
- A UI that needs instructions: if a feature needs a banner to explain it, it is wrong.
- Anyone other than the owner being able to publish.

## Constraints

- Static site on GitHub Pages from `main` of `5gsmggjstg-ctrl/soundoff-fm`; pages are hand-written `index.html`, `services.html`, `info.html` plus `test/` copies; `site.js` holds the effects; `styles.css` the design; mobile breakpoint is `max-width:600px`.
- The editor v1 (draft PR 3, branch `claude/project-thread-d12oo7`) already provides: `?edit` loader in `site.js` / inline in `index.html`, contenteditable text editing, byte-identical body serialisation (`bodyHTML`, `splice`), GitHub Contents API save with conflict check, local drafts, shadow-DOM UI. This phase builds on it.
- The owner already has a Vercel project (`list` repo, guestlist form at guestlist-eta.vercel.app) that can host small serverless functions.
- Owner mostly edits on an iPhone; test with Playwright's iPhone 13 profile and a 1280px desktop.

## Approaches considered

- **A. HTML stays; the editor writes a design layer (chosen by the owner).** Text edits change the HTML as v1 does; every visual change (position, width, size, bold/italic/align at block level, styles, interactions) is written to small editor-owned CSS files, generated from a JSON model. Fastest to a working editor on the real site, original design untouched underneath, any change removable by deleting a rule. Cost: new pages still need templates (phase 2).
- **B. Every page becomes data** (block list + positions), the site rebuilt on save. Cleanest base for collections, but a rewrite: every page must be rebuilt pixel-identical before anything new ships.
- **C. Move to Framer/Webflow.** Has art boards today, but monthly cost, the custom knockout/scroll effects rebuilt inside their limits, and the owner's "innovate on website culture" bounded by the platform.

## How it works (decided parts)

### Pages and the shell
- Opening any page with `?edit` (existing hook) sends the browser to the editor shell, `/edit/` with the page in the hash (e.g. `/edit/#services`). The shell is the art board; the page loads inside it in a same-origin iframe with an in-frame editor script, so `site.js` effects run exactly as for visitors (WYSIWYG).
- Device screens: Desktop 1280x800, Phone 390x844; switching reloads the frame at that size so media queries and `site.js` mobile logic apply.
- Links, the form and navigation inside the frame do nothing in edit mode. Dropdowns still open and close on tap when not dragged.

### Blocks
- A block is a direct child of `#info .wrap`, `#book>h1`, or `#book>form` (same as the sketch). A one-time migration gives each block a stable `data-b` id in the HTML (short, human-readable, e.g. `data-b="process"`), so design rules and text edits survive reordering. Duplicated/added blocks (v1 features kept in an overflow menu, *Claude's call*) get new ids.
- The knockout clone (`.cl`, built by `site.js` from `#info`) carries the same `data-b` ids, so design rules apply to it too and the knockout stays aligned.

### The design layer (approach A)
- `design/site.json` + generated `design/site.css`: text style sizes (Desktop and Phone sets, in the two media queries), interactions, fade-in. Linked from every page's `<head>` after `styles.css` (one-time migration adds the `<link>`; *Claude's call* that this one extra small request per page is acceptable).
- `design/<page>.json` + generated `design/<page>.css` (e.g. `design/services.css`): per-block offsets (`position:relative; left; top`), widths and size overrides inside `@media (min-width:601px)` (Desktop) or `@media (max-width:600px)` (Phone), so the two arrangements never leak into each other; bold/italic/align outside any media query (shared); groups in the JSON only.
- Offsets are relative to each block's natural place, so they move with the centred content column. Horizontal offsets and widths are stored as a fraction of the content column's width (vertical offsets in px), so a layout made at 1280 keeps its proportions at 1440, 1920 or a 700px window, and on 360-430px phones. Widths never exceed the column (`max-width:100%`). Only 1280 and 390 are previewed. *Claude's call.*
- Files with no rules are not created. A block with no entries gets no CSS. Removing a JSON entry removes its effect.
- Heading size changes also set `height:auto` and a line-height on headings (the base CSS fixes `h1` at 22px tall), only when the size differs from the original.

### Saving and publishing
- Text edits are applied to a clean copy of the page parsed from its source file (not the live DOM, which `site.js` has modified), then serialised with v1's byte-identical body serialiser.
- Publish makes one commit to `main` containing every changed file (HTML, JSON, CSS), using the Git Data API (blobs, tree, commit, ref update) so a publish is atomic. If `main` moved since the editor loaded and touched the same files, stop and ask before overwriting (v1 behaviour).
- `/test/` pages read and write `test/` copies and `test/design/`, never live files.
- Drafts (every unpublished change and the undo history) are kept on the device (IndexedDB, falling back to localStorage) per page and per device screen.

### Sign-in
- "Sign in with GitHub" via a small serverless function on the owner's Vercel account that completes the GitHub OAuth exchange and returns a token to the editor. Only the account `5gsmggjstg-ctrl` may publish; the function refuses others. The token is stored in that browser only, with Sign out in the ? card. The v1 fine-grained token path stays as a fallback.
- Build order: the editor ships first on the v1 token path; sign-in is added once the owner has done a one-time setup (register the GitHub App, paste its id/secret into Vercel environment settings). Claude writes those steps and deploys the function from a branch of the `list` repo or a new small Vercel project, whichever the owner's Vercel access allows. *Claude's call.*

### Offline
- The service worker is registered only from `/edit/` (scope `/`), so visitors never install it and public pages and `site.js` are unchanged. It caches the editor shell, editor scripts, the pages and their assets so `/edit/` opens with no connection after one online visit. *Claude's call.*
- `/edit/` links its own web manifest (start URL `/edit/`), so adding the editor to the home screen opens the editor, while a visitor adding soundoff.fm still gets the site. `site.webmanifest` is untouched. *Claude's call.*
- Offline Publish queues the commit on the device and shows "Waiting for connection". iPhone Safari has no background sync, so a queued publish goes out the next time the editor is open and online (after a sign-in refresh if the token expired), with the same conflict check. *Claude's call, stated to the owner.*

### Look of the editor
- Dark translucent pills and cards (blurred backdrop), orangered for active states, Courier Prime, 40-44px touch targets. Selection outline blue (#3d8bff), guides yellow (#ffd400), toolbars light (white, rounded) so they read on both the black and orange sections. References: Apple Pages/Keynote (snapping guides, paragraph styles, floating format bar), Figma (art board, zoom, marquee, groups, text styles), Squarespace Fluid Engine (separate phone arrangement).

## Left to the builder

- File layout of the editor code (shell, in-frame script, shared serialiser), and whether v2 continues on PR 3's branch or a new PR that supersedes it.
- JSON schema details and CSS generation format, as long as files stay small, readable and deterministic (same model gives same bytes).
- The GitHub OAuth flavour (GitHub App user token limited to this repo preferred over a broad OAuth App scope), its Vercel project/env names, and token lifetime handling.
- Service worker caching strategy details and cache versioning.
- Exact easing curves and the glow/underline hover CSS, matching the sketch.
- Keyboard shortcuts beyond those listed.
- Test structure, with GitHub mocked, on iPhone 13 and 1280px desktop, including the byte-identical no-edit save on all six pages.
