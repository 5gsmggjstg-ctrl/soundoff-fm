# Editor UX fixes (six tasks)

Spec: the "Website builder UX review" (Claude Doc, https://claude.ai/artifact/PFMpi1TiF9fKUZF1AdYQ71), findings 1-6.
The owner picked "All six, in order". This plan is the argument for that spec; where they differ, the spec wins.

## Context

soundoff.fm is a static GitHub Pages site. The in-page editor lives in `edit/`:
- `edit/index.html`: the shell's HTML and all shell CSS (floating pills `.fl.tl` top-left and `.fl.tr` top-right, cards `.card`, zoom pill `.zm`, page list `nav#pages`). Phone rules are in `@media(max-width:600px)`.
- `edit/shell.js`: the shell (`window.SOFshell` = `S`). Pages are in `PAGES`; `pageName(p)`; `isTest(p)`; `pubLabel()` sets the Publish/Promote labels; `pops` is the list of [button, card] pairs that open as cards (one at a time; bottom sheets on phone); `S.visible()` gives the part of the frame not under a pill or sheet on phone (null on desktop); `S.reveal(rect)` scrolls a block into it; `narrow()` = max-width 600px.
- `edit/frame.js`: runs inside the page iframe (`SH = parent.SOFshell`). `toolbar(u)` builds the block toolbar `#sof-tb` (buttons via `btn(action, label, title, pressed)`, actions handled by `act(a)`), `placeTb(t,u)` positions it (phone branch uses `SH.visible()`), the `⋯` menu is `.mn` inside the toolbar when `menuOpen`. Overlay elements live in `ov` and are never saved. Insert actions: `add` (text), `addh` (heading), `addimg` (image), `addmp` (mini player): each inserts below the single selected block inside `#info`.
- `edit/text.js` (typing), `edit/history.js`, `edit/lib/*`.
- `sw.js`: offline cache for the editor. `CACHE` must be bumped when any `edit/` file changes; new `edit/` files must be added to `EDITOR`. `tests/e2e/offline.test.js` names the cache.

Tests: `npm test` runs `node --test "tests/**/*.test.js"` (Playwright with the preinstalled Chromium, GitHub always mocked by `tests/helpers.js` `mockGitHub`). Page content is frozen from `tests/fixtures/site`. Phone tests use Playwright's `devices['iPhone 13']`. Three tests already fail on main and are known leftovers: "design links and css files exist", "migration changes nothing but data-b attributes and design links", "pages look identical after migration". Run single files with `node --test tests/e2e/<file>.test.js`.

## Global Constraints

- Change only `edit/**`, `sw.js` and `tests/**`. Never change `site.js`, `styles.css`, `test/site.js`, `test/styles.css` or any page HTML.
- Look: Courier Prime, orangered (`--o`) controls on the dark shell, same pill and card styling as today. Plain English labels.
- Phone means `max-width:600px` (`narrow()` in the shell, `SH.visible()` non-null in the frame). Desktop behaviour must not regress unless a task says so.
- Touch targets on phone are at least 40 CSS px tall on screen (after the frame's counter-scale).
- Every editor control that is not page content lives in the overlay / shell and is never written into the published HTML.
- `sw.js` CACHE becomes `sof-edit-v18` in Task 1 and stays there for the rest of the plan; any new `edit/` file is added to `EDITOR`; update `tests/e2e/offline.test.js` accordingly.
- No new dependencies. No PNG screenshots committed.
- Every behaviour change gets Playwright coverage. Existing tests that relied on moved controls are updated to the new location, never deleted or skipped.
- After each task: the whole suite passes except the three known failures.

## Task 1: Phone block bar and bottom-sheet menu

Finding 1. On phone the block toolbar wraps into four rows and the `⋯` menu runs under the zoom pill and off screen.

- In `placeTb` phone branch: the toolbar is one row that never wraps (`white-space:nowrap`; horizontal scroll inside the bar if it is wider than the visible area), docked at the bottom of the visible area (just above the zoom pill / open sheet), left and right 8 screen px in. Its counter-scale keeps buttons at least 40 screen px tall; no shrink loop.
- When the docked bar would cover the selected block, scroll the board so the block sits above the bar (use `SH.reveal` with the block rect extended by the bar height).
- The `⋯` menu on phone opens as a sheet directly above the docked bar, the bar's width, rows at least 44 screen px, `max-height` = the visible height above the bar, `overflow-y:auto`. Every item is reachable and tappable.
- Desktop placement is unchanged.
- Bump `sw.js` CACHE to `sof-edit-v18` and the name in `tests/e2e/offline.test.js`.
- Tests (iPhone 13, `/edit/#test/services`): select a body block → toolbar is one row (its height ≤ 60 screen px) and its bottom is above the zoom pill's top; open `⋯` → every menu item's on-screen rect is inside the viewport and not under the zoom pill; tapping "Delete" with a real mouse click at its on-screen centre deletes the block.

## Task 2: + insert points and a + Add button

Finding 2. Adding is only reachable through `⋯` as "Add … below".

- Frame overlay: on desktop, hovering a block inside `#info` shows a small round orangered `+` (24 screen px) centred on the gap just below that block, at the block's left edge. On phone, the `+` shows below the selected block instead (no hover). It is never shown while typing.
- Tapping a `+` opens a small floating menu with four items: Text, Heading, Image, Player. Each runs the existing insert (`add`, `addh`, `addimg`, `addmp`) below that block and selects the new block.
- Shell: a `+ Add` button (`#addBtn`, label "+ Add", short label "+" on phone) in the top-right pill before Undo. It opens the same four-item menu (a shell card in `pops`, bottom sheet on phone). It inserts below the current selection when one block inside `#info` is selected, otherwise after the last block of `#info .wrap`. Expose what is needed on `SOFframe` (for example `SOFframe.insert(kind)`).
- Remove the four "Add … below" items from `⋯` (Duplicate, Replace image, Choose audio, Open/Close by default and Delete stay).
- Update existing tests that used the `⋯` add items to use the new entry points.
- Tests: desktop hover shows a `+` under the hovered block and inserting a heading through it puts a new `h1` right after that block; `#addBtn` with nothing selected appends a text block at the end of `#info .wrap`; with a block selected inserts below it; phone `+` appears under the selected block; no `+` element ends up in the published HTML (publish and check).

## Task 3: Page pill

Finding 3. The shell never shows which page you are on and cannot switch pages.

- Top-left pill gets a page button (`#pgBtn`) after Desktop/Phone showing the current page's name and `▾`: Home, Services, Info, Flyers; French pages as "Home · FR", "Services · FR", "Info · FR", "Flyers · FR". (The test suite's live-page mode, `LIVE_OK`, may show raw paths.)
- Tapping opens a card (`#pgCard`, in `pops`, bottom sheet on phone) listing the same pages as `nav#pages` (same filter), current page marked with `aria-current="page"`. Tapping a page sets `location.hash` to it (existing hash flow keeps drafts).
- Tests: the pill shows "Services" on `#test/services`; picking Flyers from the card navigates to `#test/flyers` and the pill then shows "Flyers"; on phone the card is a bottom sheet and the list includes "Services · FR".

## Task 4: Slimmer block toolbar

Finding 4.

- The toolbar keeps: kind name, `−` size `+` (and "Apply to all" when shown), B, I, the three align buttons, Type (renamed from Edit; same action `edit`; title "Type in this block (or double-tap)"), and `⋯`.
- Move Select all, Group/Ungroup and Reset into the top of the `⋯` menu (same actions and conditions as today).
- Update tests that clicked those controls directly to open `⋯` first.
- Tests: toolbar no longer contains `[data-a=all]`, `[data-a=reset]`, `[data-a=group]` until `⋯` is open; they work from the menu; the Type button starts typing.

## Task 5: Account pill; Reset behind its own area

Finding 5.

- New account button `#acctBtn` in the top-right pill after Versions: label "Sign in" when there is no token, "Account" when signed in (short label on phone may be an icon-like "●"/"○" with an aria-label).
- New card `#acctCard` (in `pops`): holds the existing `#ghIn`, `#tokUse`, `#tokOut`, `#tokRow`, `#tokField`, `#tokSave`, `#tokMsg` (move them; keep their IDs and behaviour), and, separated under a "Danger" label, the existing `#reset` button (which still opens the existing reset confirm card).
- The help card keeps only the how-to list; remove its Versions link (`#verOpen`) and account controls. The Versions button stays.
- Where the code today opens help to ask for a token (`needToken` or similar), open the account card instead.
- Update tests that opened help for sign-in or reset.
- Tests: signed out → `#acctBtn` says "Sign in" and opens the card with "Use a token instead"; saving a token flips it to "Account"; Sign out flips back; Reset still asks first; help no longer contains `#reset` or `#tokUse`.

## Task 6: Clearer test / live labels

Finding 6.

- Phone short labels: own button on a test page "Publish" (was "Test"), Promote "Go live" (was "Live"). Desktop labels unchanged ("Publish test", "Promote to live").
- `#pubXDot` keeps its show/hide logic but is restyled as a muted grey dot (not yellow); when it shows, Promote's title becomes "Live is behind test. Promote to make live the same as this test page". The own-button `#pubDot` stays yellow (unsaved edits).
- Update the help card's sentence about the yellow dot to explain both dots.
- Update tests that asserted the old short labels.
- Tests: phone labels; `#pubXDot` computed colour is grey; Promote title text when behind.
