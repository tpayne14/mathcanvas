# Project board

Kept by the project manager, as [its playbook](playbook.md) says. Any session that takes on work claims it under "In progress" first, so two sessions don't do the same thing.

**Last updated:** 27 November 2026.

---

## Waiting on the owner

Decisions and blockers only the owner can clear. Each says what it holds up.

- **Merging [pull request 10](https://github.com/tpayne14/mathcanvas/pull/10)**, which brings the owner's five requests of 30 November 2026 to the test link: review and merge it on GitHub when ready.

### D7. Start the prototype's new layout (1.1 to 1.7) before the prototype tests? (asked 30 November 2026)

**Question:** The owner asked when the prototype's layout comes (the toolbars and editing options right beside what's selected, as in the prototype). It's roadmap 1.1 to 1.7, which by the owner's decision of 24 November 2026 waits for the prototype tests (0.3), since what teachers and students say could change it. Start it now instead?

1. **Yes, start with 1.1 and 1.2 now (recommended if the tests are more than a couple of weeks off).** The app shell (1.1) and the contextual bar (1.2) are the core of the prototype; what the tests change can be changed after. Risk: some rework.
2. **No, keep waiting for the prototype tests.** Nothing is built twice, but building stays stopped until then.

**Holds up:** all building (only small fixes are left otherwise).

**Notified:** 30 November 2026 (asked in the session).

### Not holding anything up yet

The owner's own items, from the roadmap. They're listed so nothing is forgotten; the project manager won't send notifications about them until they hold up work.

- **The cryptographer's review of the security design (0.1):** needed before any code that handles keys (Phase 3). The email asking two or three reviewers for a fixed-price quote, who to ask and what to attach are ready in [`security-review-request.md`](../security-review-request.md), for the owner to send when they choose.
- **Testing the prototype with teachers and students (0.3):** needed to finish Phase 0, and before Phase 1's UI. The session plan is ready: [`prototype-testing.md`](../prototype-testing.md). The prototype is private right now (checked 23 November 2026), so teachers and students can't open it: before the first session, share it by link from its Share menu. The project manager is first fixing the keyboard gaps it found (Up next).
- **Sharing the teacher page:** it's private too (checked 23 November 2026), so share it by link from its Share menu before sending it to teachers.
- **The final name:** before the teacher page is shared widely.
- **The free tier's limits:** before Phase 3.
- **Trying the new board on an iPad:** open the test link (the new board is on it since 28 November 2026) and pan a full board, draw, select, move and type. In CI's WebKit (no GPU) a 500-object board pans in about 150 ms against 30 ms in Chrome, which may only be the missing GPU ([canvas plan](../canvas-plan.md), section 8). Best before 1.8.

---

## In progress

_Nothing claimed._

---

## Up next

In order. Each step leaves the branch working.

1. **Sync: a shape left out after a rare merge.** The random three-store sync test (`sync.test.ts`) still finds, about once in 25,000 runs, a shape that merges into one with no `size`, so it's left out of the board. The test's Yjs client ids now come from its seed (28 November 2026), so a failure replays from the seed fast-check prints; 125,000 seeded runs haven't hit it yet. When CI or a stress run does, replay it, find which commands do it and keep that object whole as `shapeContent` does for kind and points. Low priority: about 1 in 25,000 runs, and it can no longer take CI down. The test no longer shrinks a failure, so it can't run CI out of memory meanwhile.

After that, 1.1 to 1.7 wait for the prototype tests (0.3).

---

## Done

Latest first. Keep the last 15; the git history has the rest.

- **30 November 2026:** Three of the owner's bug reports fixed: a turned object (or graph) stays drawn turned once the turn is done; a click on the selected object picks the one behind it there (clicks go round them, and a double-click still edits the front one); a geometry resized grows or shrinks its shapes with its box instead of cutting them off.
- **30 November 2026:** The owner's request: formulas inside text, as in Word. Alt + = while typing text starts a formula in the line, on a light blue highlight; the right arrow at its end (or Enter, Escape, Tab) goes back to the text. Said as words in descriptions and read-aloud, and included in copied pictures; only for looking at. All five of the owner's requests are done.
- **30 November 2026:** The owner's request: a shaded region on a graph keeps to its side of the graph's own functions too (curves typed on the board, inequalities by their edge), not only the lines placed in Interactive graphing. Its spoken description still names only the lines it's bounded by.
- **30 November 2026:** Three of the owner's requests: the board itself shows no focus outline while tools are used (only when Tab, the skip link or F6 brings the focus, so keyboard users still see it); the corner handles stay visible and follow the object while it's resized or turned; the pen draws the same thickness however fast or slow it moves.
- **28 November 2026:** The owner merged pull request 9: the test link (`main`) has MathCanvas's own board. `redesign` carries on from it.
- **28 November 2026:** The owner answered D6: option 1. A pull request from `redesign` into `main` puts the new board on the test link; it's waiting on the owner's review. Logged in the roadmap's Decisions.
- **28 November 2026:** 1.8 is done (D5): Excalidraw is removed from `redesign`, with its package (233 packages in all), scripts, policy exceptions and the hidden board setting; the Eraser works on MathCanvas's own board; Trusted Types cover the whole page; `npm audit` finds nothing. 240 e2e and 1995 unit tests pass.
- **28 November 2026:** 1.8: MathCanvas's own board is the default on `redesign` (D5). Saved settings move onto it; `?canvas=excalidraw` still opens the old board until it's removed. All 478 e2e and 2043 unit tests pass.
- **28 November 2026:** The owner answered D5: option 1, finish 1.8 now (the new board as the default, then Excalidraw removed). Logged in the roadmap's Decisions; the work is in Up next.
- **28 November 2026:** 1.8's board-only part (D4) is done: frames are made on the new board (Wrap selection in frame and Remove all elements from frame on its right-click menu, renamed by double-clicking the name, moved by the name). Every test that waited for 1.8 now runs on both boards.
- **28 November 2026:** 1.8's board-only part (D4): pictures pasted or dropped onto the new board, and its own clipboard: Ctrl + C, X and V copy, cut and paste objects (every pasted object checked as a loaded board is), and a formula copied on the board pastes into a math field as its math.
- **28 November 2026:** 1.8's board-only part (D4): copy as picture on the new board. A right-click menu (also Shift + F10 or the Menu key) with Copy to clipboard as PNG and as SVG, and Shift + Alt + C; the picture is the board's own SVG drawing, with equations and graphs as pictures of themselves. The 4 copy tests run on both boards.
- **28 November 2026:** The owner answered D4: option 1, the new board's last Excalidraw-only features now. Logged in the roadmap's Decisions; the work is in Up next.
- **28 November 2026:** Fixed CI's unit tests running out of memory: a real sync bug. Two people's edits could merge a shape's kind from one (arrow) with its points from the other (none), an arrow with no points, left out of the board; fast-check's shrinking of that failure used up the memory. A shape's kind and points are now stored together (`shapeContent`, as geometry's `geoContent`); boards saved before still load and move over on their next change. 50,000 random sync runs pass; a rarer case is next in Up next.
- **27 November 2026:** 1.0 is done. Trusted Types are required on the new board (the owner's answer to D3): equations keep the strict allowlist, and MathLive's editor gets a second one with exactly what it writes, no scripts, event handlers or links; every e2e test on the new board fails if that allowlist removes anything. Security design section 8, item 2 updated for the review. 1.0 marked Done on the roadmap and the teacher page. 462 e2e and 2031 unit tests pass.
- **27 November 2026:** The owner answered D3: option 1, a second allowlist for MathLive's editor. Logged in the roadmap's Decisions; the work is in Up next.
- **27 November 2026:** Fixed the flaky frames test: it copied before Excalidraw had the frame selected (the outline's selection reaches it a moment later); it now waits for that, and passes 12 of 12 under parallel load. CI runs `board.spec.ts` in WebKit too.
- **27 November 2026:** Arrows joined to shapes (the owner's decision D2): a line's or arrow's ends can be joined to shapes, saved in the board file and checked on load; when a joined shape moves, is resized or is deleted, the ends follow in the same undo step, from the board, the outline or the details panel. On the new board, an arrow drawn from or to a shape is joined to it, and the outline says what it joins.
- **27 November 2026:** 1.0, step 16, speed half: a 500-object board pans and zooms within two frames (about 30 ms) and draws an arrow-key move in about 60 ms; `board.spec.ts` keeps it within loose bounds.
- **27 November 2026:** 1.0, step 16, Trusted Types half: the policy module is in and tested; turned on, MathLive's editor broke, so it's installed but not required until the owner answers D3.
- **27 November 2026:** 1.0, step 15 of 17: graphs on the new board are our own SVG, not JSXGraph: curves sampled per pixel and split at jumps and gaps (`src/math/plot.ts`), grid, axes, dashed boundaries and edge arrows as SVG, looking the same as on the Excalidraw board. All 456 e2e and 2018 unit tests pass.
- **27 November 2026:** 1.0, step 14 of 17: the editors in place on the new board. Double-click and Enter open the equation, graph and geometry editors; a graph being edited plots as typed, takes the pointer and has a border; Ctrl + click opens a link. All 23 tests that waited on this run on both boards; only 9 Excalidraw-only tests (for 1.8) are left out of the new board. 455 e2e and 2010 unit tests pass.
- **27 November 2026:** 1.0, step 13 of 17: text on the new board. The Text tool places text with a tap; Enter or a double-click edits a text or a shape's text in place, in a field that moves with the board; text in shapes wraps to them. Both tests that waited on this run on both boards; 430 e2e and 2010 unit tests pass.
- **27 November 2026:** 1.0, step 12 of 17: the pen on the new board: a smooth live stroke from every coalesced pointer event, added when it lifts; "Only a stylus draws" lets fingers move the board once a stylus has drawn; a second finger cancels and pinches. The five tests that waited on this run on both boards; all 429 e2e and 2003 unit tests pass. Real pen pressure isn't used yet, since the board file keeps none (noted in the plan).
- **27 November 2026:** 1.0, step 10 of 17: resizing and rotating on the new board. Handles as big as the Button size's target (44, 56 or 64 px) at the selected object's corners, or one below a small one, and one above to turn it (15° steps, Alt for free). Each drag is one undo step; equations and text keep their proportions. All 419 e2e tests pass.
- **27 November 2026:** 1.0, step 9 of 17: moving on the new board. Dragging a selected object moves the selection (and a frame's contents) with a live preview, as one undo step; arrow keys move the focused object 10 units (Shift, 1), a run of presses one undo step. All 416 e2e tests pass.
- **27 November 2026:** Fixed a bug the store's fuzz test found, which twice crashed CI by running out of memory while it shrank the failure: an object whose id is a name every JavaScript object inherits (`valueOf`, `constructor`, `__proto__`…) broke adding, deleting and undoing, and `__proto__` could replace a record's prototype. Ids can come from files and other devices, so the document layer now only looks up and stores objects as their own entries (`objectOf`, `setObject`), with a regression test for each such id.
- **27 November 2026:** 1.0, step 8 of 17: selecting with the pointer on the new board: click, Shift + click, a Shift + drag box, Ctrl + A, Escape and Delete, with an accent outline. Thin lines, pen strokes and frame edges can be picked 16 screen pixels wide, and unfilled shapes anywhere inside. The three tests that waited on this run on both boards; all 415 e2e tests pass.
- **27 November 2026:** 1.0, step 5 of 17: equations, graphs (with their sliders) and geometry show on the new board, in place at every pan and zoom; Enter edits the selected one, as on Excalidraw. 27 of the 32 tests that waited on this now run on both boards; the 5 that edit a graph in place wait for step 14. All 409 e2e tests pass (228 on Excalidraw, 181 on the new board). CI now runs each board's e2e tests in its own job, after running both in one job outran its time limit.
- **27 November 2026:** 1.0, step 6 of 17: the end-to-end tests run on both boards. CI runs every test on Excalidraw (228) and every test not tagged `@excalidraw` on the new board (152); each tagged test names the step that will clear it (`@needs-step-5` to `@needs-1.8`). Board-neutral helpers read the document and what each board draws.
- **27 November 2026:** 1.0, step 7 of 17: every object on the new board is in the accessibility tree (a named group with its description), Tab and Shift + Tab walk them in reading order (rows, then columns, top down), focus selects with a visible ring, and Enter, Escape and Delete work. 13 keyboard tests, 8 reading-order tests, and an axe check in every theme. `keyboard.spec.ts` runs on both boards once step 6 lands.
- **27 November 2026:** The owner asked the project manager to work alone, one item at a time, once the two running helpers finish; the playbook says so.
- **27 November 2026:** 1.0, step 3 of 17: `'unsafe-eval'` is gone from the Content-Security-Policy (security design 8.1). JSXGraph now interprets instead of compiling (its own `jc.compile` option); two harmless caught attempts inside Excalidraw (pica's WebAssembly check, font subsetting when copying as SVG) are allowed by name in the e2e guard until 1.8. All 224 e2e tests pass.
- **27 November 2026:** 1.0, step 4 of 17: the new board draws shapes, lines and arrows, pen strokes (`perfect-freehand` 1.2.0, MIT), text in the student's font, frames and pictures, one SVG group per object in order, redrawing only what changed; fit, scroll and bounds work. Equations, graphs and geometry are empty boxes until step 5. 224 e2e tests pass.
- **27 November 2026:** 1.0, step 2 of 17: graph functions are evaluated without generating code (`src/math/evaluate.ts`), matching the Compute Engine's `compile` on 279 tests and random expressions, as fast or faster, and building a function 35 times faster. The engine itself, JSXGraph and Excalidraw still try generated code in places, which step 3 checks before dropping `'unsafe-eval'`.
- **27 November 2026:** The two unreliable e2e tests were real timing bugs in the app, now fixed: on a slow device a graph piece could land where the pointer was a moment earlier, and picking a geometry construction by keyboard could steal focus back late, so arrow keys moved the wrong thing. Both tests pass 50 of 50 under load.
- **27 November 2026:** The owner answered D2: arrows stay joined to shapes and the board file saves it. Logged in the roadmap's Decisions; the work is in Up next. (Development was paused 24 to 27 November by the weekly usage limit.)
- **24 November 2026:** 1.0, step 1 of 17: the new SVG board, empty, behind a hidden `canvas` setting (`?canvas=svg`), with pan (drag, two fingers, scroll, arrow keys) and zoom (Ctrl + scroll, pinch, buttons), 10% to 3000%. Excalidraw stays the default. 24 unit tests and 9 e2e tests.
- **24 November 2026:** 1.0: the plan for the new canvas is written ([`canvas-plan.md`](../canvas-plan.md)): one SVG behind a setting until 1.8, the same canvas interfaces so the rest of the app doesn't change, equations in an HTML layer (for iPads), a small evaluator so `'unsafe-eval'` can go, graphs drawn in our own SVG, and `perfect-freehand` 1.2.0 (MIT) for the pen. Its 17 steps are in Up next. Trusted Types go on for the new board in 1.0 and the whole page in 1.8, when Excalidraw goes.
- **24 November 2026:** The owner answered D1: start the new canvas (1.0) now, and hold 1.1 to 1.7 until the prototype tests. Logged in the roadmap's Decisions.
- **23 November 2026:** 0.4, step 7 of 7: 0.4 is Done on the roadmap and the teacher page (as groundwork: syncing between devices comes with classes); the security design notes that local rows are compacted, so replay can't come from them.
- **23 November 2026:** 0.4, step 6 of 7: saved updates are compacted into one row per board on load and past 100 rows (deleted content, like old pictures, is dropped); two tabs compacting at once lose nothing. Fixed a step 5 bug where a row another tab added during load could be missed. `z` re-keying is documented, not done (it would break undo). All 211 e2e tests pass.
- **23 November 2026:** 0.4, step 5 of 7: boards save as Yjs updates in Dexie version 2 (400 ms batches; bad rows set aside; a per-tab page-close backup in localStorage). Two open tabs now see each other's saved changes within about half a second, and each undoes only its own. Boards saved by today's app move over on first load (the old row is kept). All 211 e2e tests pass, including a new two-tab test.
- **23 November 2026:** 0.2 is Done on the roadmap and the teacher page: every token, rule and base component it lists is built (spacing follows the design system's 4px Tailwind steps, so no new tokens were needed).
- **23 November 2026:** 0.4, step 4 of 7: 18 tests with two or three stores exchanging changes (random edits, undo and redo apart, then merged in any order, always converge and stay valid). They found and fixed 3 store bugs: undo could skip a step and speak the wrong label; undoing a delete after someone edited the object made it vanish everywhere; an object that turned invalid kept its place in the order. A second e2e test (`a midpoint and a perpendicular bisector follow the side…`) failed once under load and passed 15 of 15 alone: watch it with `graphing.spec.ts:195` in CI.
- **23 November 2026:** 0.4, step 3 of 7: the app's store runs on a `Y.Doc` with `Y.UndoManager` (only your own changes are undone; slider bursts still merge; the 200-step cap holds). A move, undo or redo takes about 1–2 ms on a 500-object board; the bundle grew 27 KB gzipped. Opening a file identical to the board no longer makes an empty undo step. All 210 e2e tests pass.
- **23 November 2026:** `npm audit`: 19 warnings down to 5 (typescript-eslint 8.74.0; overrides for lodash-es 4.18.1 and Excalidraw's nanoid 3.3.20). None reachable from the app. The 5 left are in Excalidraw's hidden Mermaid dialog and wait for an Excalidraw release on mermaid 12; keep that dialog unreachable. Details in `security-design.md`, section 9.
- **23 November 2026:** 0.4, step 2 of 7: `writeDiff` in `src/doc/ydiff.ts` writes only what a command changed, in one transaction (moving one object writes one key; moving a picture doesn't rewrite it), and keeps order with the fewest new `z` keys; property tests match it to `applyCommand` over random command sequences, with generators in `src/test/commands.ts` for step 3. Not used by the app yet.
- **23 November 2026:** 0.4, step 1 of 7: `yjs` 13.6.33 and `fractional-indexing` 4.0.0 added (MIT, CC0), with `toYDoc`/`fromYDoc` in `src/doc/ydoc.ts` and `validateObject`; any valid document round-trips (property tests), bad objects are left out and reported. It found that half an emoji didn't survive Yjs's encoding, now fixed and in the plan. Not used by the app yet.
- **23 November 2026:** 0.2: base components, part 4: `Dialog` (native `<dialog>` with `showModal()`, focus kept in and returned, Escape and Close go through `onClose`, a `cannotClose` reason, backdrop click off by default) and `Drawer` (non-modal, as in the prototype: a named landmark, focus moves in and back without trapping), with 33 tests; a `--mc-scrim` token for the dialog's dim. The base components section 9 lists are all built.
- **23 November 2026:** 0.1, section 8.2: equation markup is sanitized with DOMPurify 3.4.17 (pinned, a direct dependency) against an allowlist of exactly what MathLive produces, in one function every HTML-setting path uses; 53 tests, including XSS and mutation-XSS cases and property tests. Trusted Types waits for 1.0. One graphing e2e test (`graphing.spec.ts:195`, holding Ctrl to place a piece) failed once under load and passed 3 of 3 alone: watch it in CI.
- **23 November 2026:** 0.2: base components, part 3: `Field` (a labelled input; hint and error linked to it, the error in words with an icon) and `Menu` (the WAI-ARIA menu button pattern, with one-letter type-ahead and no timer), with unit and axe tests. Its review found that the prototype's Aa menu holds settings (switches, button sizes), which can't sit in a `role="menu"`: in Phase 1 it becomes a popover built from `Switch` and `SegmentedControl`.
- **23 November 2026:** 0.2: base components, part 2: `SegmentedControl` (a radio group, as section 9 says: arrow keys move and choose, the chosen one has a check mark and bold text) and `Switch` (a `role="switch"` button whose whole row is the target, showing On or Off in words), with 30 unit and axe tests.
- **23 November 2026:** 0.4: the plan for moving the document to Yjs is written ([`yjs-plan.md`](../yjs-plan.md)); its seven build steps are in Up next, and 0.4 is In progress on the roadmap and the teacher page.
- **23 November 2026:** 0.3: the prototype's graph dots stop at the edge of the graph, by keyboard and dragging, and their slider ranges say so; republished.
- **23 November 2026:** 0.3: the prototype's keyboard gaps are fixed and it's republished: Tab and Shift + Tab go through the board's objects in reading order, each followed by its bar (one stop, arrow keys inside); the graph's dots are keyboard sliders; the Shift + Space hint is gone. The session plan matches.
- **23 November 2026:** 0.2: base components, part 1: `Button`, `ToggleButton`, `ToolButton` and `ButtonGroup` in `src/ui/base/`, tokens only, the words-or-icon rule enforced by their types, `aria-disabled` so unavailable buttons stay focusable, with 31 unit and axe tests. Not used by the current UI yet. There are no spacing tokens yet, so padding inside buttons uses Tailwind's spacing scale; add tokens if the design system needs them.
- **23 November 2026:** 0.3: the session plan for testing the prototype is written ([`prototype-testing.md`](../prototype-testing.md)): 18 student tasks checked against the prototype, a teacher session, privacy and consent, what only pretends, a notes sheet, and how to pass findings back.
- **23 November 2026:** 0.1, section 8.4: the board-file checks are fuzzed (fast-check 4.10.2, MIT, a dev dependency); two faults it found are fixed.
- **23 November 2026:** 0.1, section 8.3: the CI workflow's GitHub Actions are pinned by full commit, with the tag in a comment.
- **23 November 2026:** 0.1: the request for the cryptographer's review is written ([`security-review-request.md`](../security-review-request.md)): who to ask, what to attach and the email; linked from the design and the roadmap.
- **23 November 2026:** The project manager is set up: this board, [its playbook](playbook.md), and a check-in every hour.
