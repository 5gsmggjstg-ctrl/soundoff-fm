# Make the real editor match the art board

Spec: the owner's ask (Dec 15): "Have it match this version of the builder" — the "Services art board" artifact (https://claude.ai/artifact/AL9ZcmjH66ZUFupyfAm1CH, version 1797286960-6c4f). A local copy of that artifact is at `/home/user/nb/` (outside the repo, read-only reference): `index.html` (shell markup, ALL its CSS, and the inspector code: `pagePanel`, `blockPanel`, `textPanel`, `entrance`, `secUI`, preview), `ed.js` (in-frame editing), `board.css`. The art board is a prototype: match its LOOK and LAYOUT and its inspector behaviour, but keep every real feature of the real editor (publishing, Promote, Versions, account, drafts, offline queue, the design layer). Where they differ, the art board's look wins and the real editor's capabilities stay.

## Context

The real editor (`edit/`) today: floating pills (`.fl.tl` Desktop/Phone + page pill `#pgBtn`; `.fl.tr` Publish `#publish`, Promote `#publishX`, `#addBtn`, Undo, Redo, Styles `#tsBtn`, Versions `#verBtn`, `#acctBtn`, help `#helpBtn`), cards in `pops` (`#ts` Styles with Text sizes / Interactions / Margins / Animations sections, `#ver`, `#acctCard`, `#help`, `#add`, `#pgCard`), a floating block toolbar `#sof-tb` with a `⋯` menu (`.mn` desktop / `#sof-mn` phone sheet) built in `edit/frame.js` `toolbar()`, a floating text toolbar built in `edit/text.js`, and `+` insert points (`#sof-ad`/`#sof-am`) in the frame overlay. Shell code in `edit/shell.js` (`S` = `window.SOFshell`, `S.visible()`, `S.reveal()`, `lay()`, `padTop()`, `pubLabel()`, `pops`, Styles card code `drawStyles`, `bzDraw`/`bzWire`, `tlDraw`/`tlWire`, `secWire`); frame API `window.SOFframe` in `edit/frame.js`; site-wide design model in `edit/lib/model.js` (hover looks: fill / underline / glow / none; `ix.hoverMs`, `ix.bez`, `fadeMs`, margins, styles sizes; page `en` entrance map).

The art board layout: a black top bar (`header.top`): soundOFF wordmark, page dropdown, centred Desktop/Phone segmented control with icons, then right: `+ Add`, Undo, Redo, separator, Help (?), `Preview` pill. A work area: dotted board (stage) on the left with the zoom pill bottom-left, and a right inspector panel (`aside.insp`, ~320px) with a header (kicker dot + "Page"/"Block"/"Typing", big title) and numbered collapsible sections (`01 TYPE`, `02 …`) with a caret, a right-side note and a `⋮⋮` grip to reorder. On phone the inspector is a bottom sheet with a grab handle (collapsed shows just the header; tap/drag to open).

Tests: `npm test` = `node --test "tests/**/*.test.js"` (Playwright, GitHub mocked via `tests/helpers.js`). Page content frozen from `tests/fixtures/site`. Phone = Playwright `devices['iPhone 13']`. Known: 3 failing migration tests (design links, migration, identical pages) and 1 test skipped on desktop by design. Expect pass = total − 4.

## Global Constraints

- Change only `edit/**`, `sw.js`, `tests/**`. Never change `site.js`, `styles.css`, `test/site.js`, `test/styles.css` or page HTML (except that published page HTML changes through the editor's normal save path, e.g. info labels).
- Look: copy the art board's CSS (colours, Courier Prime / its font stack, sizes, spacing, radii, icons as inline SVG) from `/home/user/nb/index.html` rather than inventing new styling. Never use a bare class name in the frame overlay that the site's CSS also uses (the site defines `.ph`, `.mn`, `.cl`, `.wm`, `.ln` etc.): prefix editor classes inside the frame with `sof-`.
- Keep these element IDs (tests and code rely on them): `#publish`, `#publishX`, `#pubDot`, `#pubXDot`, `#pubLbl`, `#pubXLbl`, `#undo`, `#redo`, `#vDesk`, `#vPhone`, `#addBtn`, `#helpBtn`, `#verBtn`, `#acctBtn`, `#pgBtn`, `#zOut`, `#zIn`, `#zFit`, `#zPct`, `#fr`, `#stage`, `#toast`, the token/sign-in IDs, the reset/draft/pub confirm cards. They may move and be restyled. `#tsBtn`/`#ts` may go away once the inspector replaces them (update tests).
- Publish stays the primary action and is always one tap away: in the top bar right after Preview, orangered, keeping `#pubDot`; Promote `#publishX` sits beside it (or in a small menu next to it on phone). Versions and Account stay reachable from the top bar (a `⋯` menu in the top bar is fine).
- Phone (max-width 600px): the top bar must never overlap itself (the art board's phone bar does — fix that: icons only, page name truncated, Preview as a dot, wrap or overflow menu as needed); every control ≥40 CSS px tall; inspector is a bottom sheet that never hides the selected block (use `S.visible()`/`S.reveal()`), and its header stays tappable above the home indicator.
- Desktop: inspector is a right panel; the board shrinks to make room (fit zoom accounts for it). Pills/controls never overlap at any width 601–1440.
- Nothing editor-made is ever written to the published HTML.
- `sw.js` CACHE becomes `sof-edit-v19` in Task 1 and stays there; any new `edit/` file is added to `EDITOR` (and `tests/e2e/offline.test.js`).
- Existing behaviour tests are moved to the new controls, never deleted or skipped. Every task adds Playwright coverage, including at least one real `page.mouse.click` at screen coordinates per new control group (geometry-only tests let clipped UI through before).
- No PNG screenshots committed. No new dependencies.

## Task 1: Top bar and work-area layout

Replace the floating pills with the art board's top bar and layout.
- `header.top` with: wordmark (reuse the site's wordmark SVG path, as the art board does), page dropdown (this is `#pgBtn` + its list; restyle to the art board's select-like button), Desktop/Phone segmented control (`#vDesk`/`#vPhone` with the icons), and right-hand actions: `#addBtn` (+ Add), `#undo`, `#redo`, separator, `#helpBtn`, Preview (`#pvBtn`, behaviour comes in Task 5 — render it now, disabled is fine), then Publish `#publish` (orangered pill) and Promote `#publishX`, then a `⋯` top-bar menu button holding Versions (`#verBtn`) and Account (`#acctBtn`). Existing cards (`#ver`, `#acctCard`, `#help`, `#add`, `#pgCard`) open as popovers under the top bar (desktop) or bottom sheets (phone), styled like the art board's help popover/`addm`.
- `.work` area: stage on the left, an empty `aside.insp#insp` on the right (desktop ~320px, phone bottom sheet with grab handle and header showing "Page" + page name; collapsed by default on phone). The zoom pill moves bottom-left. Fit zoom accounts for the inspector width (desktop) and the collapsed sheet height (phone). `S.visible()` excludes the top bar and the inspector/sheet.
- Keep the Styles card working for now (reachable from the inspector area or a temporary button) — Task 2 moves its content into the inspector.
- Phone: top bar fits 320–430px without overlap (icons only; page name truncated; Promote/Versions/Account in the `⋯` menu if needed).
- Bump `sw.js` CACHE to `sof-edit-v19`.
- Tests: top bar layout at 1440, 1024, 700 (desktop) and 320/375/390/430 (phone): all controls visible, inside the viewport, not overlapping, ≥40px tall on phone; real clicks on page dropdown → switch page, Desktop/Phone, Publish (mocked), ⋯ → Versions opens, ⋯ → Account opens; inspector panel present (desktop right, phone bottom sheet collapsed with header visible).

## Task 2: Inspector "Page" mode (replaces the Styles card)

When nothing is selected the inspector shows kicker "Page", title = page name, and numbered collapsible, reorderable sections in the art board's style:
- `Type`: Heading / Subheading / Body size steppers (existing text-size model, per screen), note "whole page".
- `Hover`: segmented Fill / Line / None (map Line to the model's existing `underline` look; keep `glow` out of the UI) plus a Speed slider (hoverMs) styled like the art board's range.
- `Entrance`: the curve editor (two handles + four number fields) and the timeline, ported from the current Styles card (`bzDraw`/`bzWire`/`tlDraw`/`tlWire`) and restyled like the art board's `entrance()`.
- `Margins`: the existing Margins controls restyled as steppers.
- Section collapse state and order persist (reuse the existing `sof-edit-sections` key or migrate it) and the numbers renumber after reordering, as in the art board's `secUI`.
- Remove the Styles card (`#ts`, `#tsBtn`) and move its tests to the inspector.
- Phone: same content in the bottom sheet.
- Tests: change each control from the inspector (real clicks), assert the design model/CSS changes exactly as the old Styles tests did; collapse + reorder persist across reload.

## Task 3: Inspector "Block" mode (replaces the floating block toolbar)

Selecting one or more blocks switches the inspector to kicker "Block" (or "Selection" with "× n"), title = kind name (Heading / Subheading / Body / Image / Mini player / Setlist …), sections like the art board's `blockPanel`:
- `Size`: current size, −/+ stepper (per screen), "own size" hint when overridden, `Select every <kind>` button (and Apply-to-all when overridden).
- `Style`: Bold, Italic toggles, align left/centre/right, `Edit text` button (enters typing; same as double-tap).
- `Image` / `Audio` for media blocks: Replace image / Choose audio.
- `Arrange`: Group / Ungroup, Duplicate, Reset, Delete (danger style), Open by default / Close by default for dropdown blocks.
- `Entrance` for blocks that have one: delay and duration number fields and Remove (port from the timeline model `page.en`).
- The frame exposes selection state to the shell (e.g. `SOFframe.state()` plus a callback the shell registers) and actions (`SOFframe.act(a)`); the inspector renders from that state. Remove the floating `#sof-tb` block toolbar and the `⋯` menu (`.mn`/`#sof-mn`) and their phone docking code; keep the frame's selection outline, resize handle, snapping guides and the `+` insert points (`#sof-ad`/`#sof-am`).
- Phone: the sheet opens to show the block panel when a block is selected, and the selected block is revealed above it.
- Move every test that used `#sof-tb`/`#sof-mn` controls to the inspector equivalents.
- Tests: real clicks on Size −/+, Bold, align, Select every, Duplicate, Delete, Group/Ungroup, Reset, Open by default, Replace image (file chooser), on desktop and phone.

## Task 4: Inspector "Typing" mode (replaces the floating text toolbar)

While typing in a block (double-tap or Edit text), the inspector shows kicker "Typing", title "<kind> text", sections like the art board's `textPanel`:
- `Format`: Bold, Italic, Underline, Orange accent, Clear (existing `edit/text.js` commands).
- `Link`: URL field + Add/Remove (existing link command).
- `Info label` (filled in Task 5; render the section placeholder "Highlight some words in the page to give them their own label." for now).
- A `Done` button that ends typing (same as today's Done).
- Remove the floating text bar from `edit/text.js` (its commands stay, called from the shell). Keep keyboard shortcuts working. On phone the sheet must stay above the on-screen keyboard (keep the `visualViewport` clamp).
- Tests: type, bold, italic, underline, accent, link, clear, Done via inspector clicks; output HTML identical to what the old toolbar produced.

## Task 5: Info labels and Preview

- Info labels: the site already shows `data-tip` text in a label that follows the pointer (`#tip` in site.js). Add editing as in the art board:
  - Block mode `Info label` section: textarea + "looks like" preview; sets/clears `data-tip` on the block element; saved through the normal text/structure save path into the HTML.
  - Typing mode: highlight words → "Add label to words" wraps them in a `span` with `data-tip`; editing/removing an existing labelled span.
  - Page mode `Info labels` section: list of every element with `data-tip` on the page (label, text), click to edit inline.
  - Publishing writes the attributes into the page HTML; nothing else.
- Preview: `#pvBtn` toggles visitor mode: selection, overlays and editing off; the page reacts to hover/tap/scroll like the live site; a bar "Preview: hover, tap and scroll like a visitor" shows; inspector shows "Preview / Visitor view" with a Back to editing button; links and the form do not navigate or send.
- Tests: add/edit/remove a block label and a word label, publish (mocked) and assert the exact `data-tip` HTML; Page list shows them; Preview on → clicking a block does not select it and the site's tooltip appears; Preview off restores editing.

## Task 6: Setlist "Listen on" links

For a selected setlist (`details.sl`) the Block inspector shows a `Listen on` section with three URL fields: Spotify, Apple Music, TIDAL, filled from the setlist's existing links (open.spotify.com, music.apple.com, tidal.com). Editing a field adds, updates or removes the matching `<a>` (text "open on spotify" / "open on apple music" / "open on tidal", `target="_blank" rel="noopener noreferrer"`) at the end of the setlist's paragraph, saved through the normal text save path; the site's listen switcher (test/site.js) then shows the tabs.
- Tests: add an Apple Music link, change the Spotify link, clear TIDAL; publish (mocked) and assert the exact anchors in the HTML.
