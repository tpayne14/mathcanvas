# Project board

Kept by the project manager, as [its playbook](playbook.md) says. Any session that takes on work claims it under "In progress" first, so two sessions don't do the same thing.

**Last updated:** 9 December 2026 (Phase 1 merged into `main`; Phase 2 starts in two tracks, [`phase2-plan.md`](../phase2-plan.md)).

---

## Waiting on the owner

Decisions and blockers only the owner can clear. Each says what it holds up.

### Needs a decision

Nothing now.

### Not holding anything up yet

The owner's own items, from the roadmap. (The prototype testing, 0.3, was judged good enough on 4 December 2026 and is off this list. The screen-reader checks of Phase 1 are below.) They're listed so nothing is forgotten; the project manager won't send notifications about them until they hold up work.

- **The cryptographer's review of the security design (0.1):** needed before any code that handles keys (Phase 3). The email asking two or three reviewers for a fixed-price quote, who to ask and what to attach are ready in [`security-review-request.md`](../security-review-request.md), for the owner to send when they choose.
- **Sharing the teacher page:** it's private too (checked 23 November 2026), so share it by link from its Share menu before sending it to teachers.
- **The screen-reader checks of the new interface:** section 11 of [`screen-reader-checklist.md`](../screen-reader-checklist.md), with NVDA and VoiceOver, when you have time. Nothing is held up on it.
- **The final name:** before the teacher page is shared widely.
- **The free tier's limits:** before Phase 3.
- **Retrying the iPhone reports, and a look by eye:** the Phase 1 follow-ups (iPhone reports 5, 6 and 11 in the plan, and the compact UI) were fixed as far as Chromium's phone emulation shows. Retry them on the iPhone and iPad when you can, with screenshots of anything still wrong. Still open from them: the context bar is tall on a phone; the Graph tool staying chosen after Return on the math keyboard; text in a graph not following the dark theme.
- **Trying the new board on an iPad:** open the test link (the new board is on it since 28 November 2026) and pan a full board, draw, select, move and type. In CI's WebKit (no GPU) a 500-object board pans in about 150 ms against 30 ms in Chrome, which may only be the missing GPU ([canvas plan](../canvas-plan.md), section 8). Best before 1.8.

---

## In progress

- **M1. Accommodation profiles (2.1)** (9 December 2026, Sonnet worker for the project manager session https://claude.ai/code/session_013MW9u524CJwTrqR6phEqjQ), Track M.

---

## Up next

Phase 2, in two tracks at once (the owner's decision, 9 December 2026). Steps are in [`phase2-plan.md`](../phase2-plan.md); each is built by a Sonnet agent, one per track, and reviewed by the project manager.

**Track M, motor and writing (in order):**

1. **M2. No precision or timing (2.5).**
2. **M3. Dwell to click (2.3).**
3. **M4. Switch scanning: the engine and the shell (2.2).**
4. **M5. Switch scanning: the board and the contextual bar (2.2).**
5. **M6. A big-key math keyboard (2.4).**
6. **M7. More by voice (2.6).**
7. **M8. Math prediction (2.7).**
8. **M9. Check the track.**

**Track G, the rest of 2.9 (in order):**

1. **G2. Table to graph.**
2. **G3. Graph to table.**
3. **G4. Link Function to Graph** (the owner's request, 1 December 2026).
4. **G5. Check the track.**

**Low priority, whenever it turns up:** **Sync: a shape left out after a rare merge.** The random three-store sync test (`sync.test.ts`) finds, about once in 25,000 runs, a shape that merges into one with no `size`. Its client ids come from the seed, so a failure replays from the seed fast-check prints: replay it, find the commands, and keep that object whole as `shapeContent` does for kind and points.

---

## Done

- **9 December 2026:** Phase 2, Step G1 (links in the document): a table or an equation can be linked to a graph in the document (`graphLink`, set by the new `linkGraph` and `unlinkGraph` commands only); deleting either end removes the link and undo restores both; loading drops a link to a missing graph; the random sync test now makes tables and link commands. No UI yet (G2 to G4). Unit tests pass; Chromium e2e passes (one flaky context-bar test passed on rerun).
- **9 December 2026:** Phase 1 is merged into `main` (pull requests 19 and 20), and CI is green on both branches. The owner decided: `redesign` stays the shared branch; Phase 2 runs in two tracks (2.1 to 2.7, and the rest of 2.9); Sonnet agents build, one per track. Logged in the roadmap's Decisions; `CLAUDE.md` and the playbook say so; [`phase2-plan.md`](../phase2-plan.md) written; the teacher page shows Phase 2 in progress (republished).
- **9 December 2026:** Closed the Phase 1 claims: the compact UI (Direction C) and the Phase 1 follow-ups are done in the app, with WebKit covered by CI; the owner's device retries are under "Not holding anything up".

- **9 December 2026:** The owner's five fixes: key hints draw each key as a small boxed monospace key; text size goes down to 75% and 87.5%; the text context bar follows the box as lines are added; no resize handles or selection outline while typing (the editor's own outline shows the box); the command field's focus ring is one ring round the whole field. Unit tests and the shell and text-box e2e pass in Chromium.

- **9 December 2026:** Ready to make the repository public (the owner's request, so CI is free): scanned the files and all 176 commits for secrets, emails and personal details (none found); added `CONTRIBUTING.md`, `CLA.md` with a signing check on pull requests (`.github/workflows/cla.yml`), `SECURITY.md` and a pull request template; CI also runs fork pull requests, without secrets and never the deploy. **Set up by the owner on 9 December 2026, once public:** Actions permissions allow only `actions/checkout`, `actions/setup-node` and `actions/upload-artifact`, each pinned to the commit in `ci.yml` and `cla.yml` (a new action, or a new pin, must be added there too, or every run fails at startup); `main` is protected by a ruleset that requires the `check`, `e2e (chromium)`, `e2e (webkit-board)` and `cla` checks. **The owner's checklist before going public:** read `CLA.md` (it needs a lawyer's look and a governing-law clause), then in GitHub's settings turn on private vulnerability reporting, set "Require approval for all outside collaborators" for workflows, and protect `main`.

- **9 December 2026:** The owner's iPhone report, six fixes: the table's bar is centered under the table and scrolls sideways; key hints say what a finger does on a touch-only device; Solve moves the equation to the top middle on a phone; "Solving step by step" is now "Solve"; no "Heard" strip for typed commands or buttons; on a phone the List and Details drawers hide the dock and zoom, start under the top row, and the hint becomes a "Back to board" button. 347 of 347 e2e pass in Chromium; needs a retry on the iPhone.

- **9 December 2026:** Shared parts ([`shared-parts-plan.md`](../shared-parts-plan.md)): the old `Button` and `--mc-target` are gone, fields and sliders share one look, the flaky solving test is fixed (it was the test, and a focus race in the app), and the four modes are checked on a phone and with Accessible sizes. Waiting: CI's WebKit.

- **9 December 2026:** The four modes in Direction C ([`modes-plan.md`](../modes-plan.md)): Solving is written on the board, the graph edit panel is a Functions panel, Interactive graphing and Geometry have a mode dock at the bottom, a top bar and corner zoom and undo, and Geometry's snap and label switches are in a Snap panel. `Island.tsx` is gone. 346 of 347 e2e pass in Chromium; one solving test (`solving.spec.ts:55`) is flaky, about 1 run in 10 (it did so before Geometry too). Not done: WebKit (this container can't run it; CI does), and phone and Accessible-sizes screenshots of the four modes.
- **8 December 2026:** The table editor redesign and key hints on every tool ([`table-and-hints-plan.md`](../table-and-hints-plan.md)), the key hint moved into the top row, and the four dialogs in Direction C ([`dialogs-plan.md`](../dialogs-plan.md)): Settings (sections on the left, no Save button), Keyboard shortcuts (search, Keys and Voice commands), Add object (tiles, a button naming what it adds, `Modal.tsx` deleted) and the error screens. The math keyboard now stays down on a desktop unless its icon is clicked, and on phones comes up only when the field is tapped. Chromium and WebKit e2e pass in CI.

- **8 December 2026:** The board items in Direction C, to the canvas's On the board page: one menu style for the main menu, the right-click menus (titled by what's selected) and every More menu; Full screen left the main menu for the zoom bar; what the mic hears shows in the command field (a pill only on a phone and in the modes); reading aloud is one island under the top corners; placing a formula has an island with fraction, power, root, π, the math keyboard and Done (no Cancel); selection handles are small squares. The shell's islands now sit above the contextual bar, so an open menu is never covered. Not built from the designs: Pause and Next for reading aloud, and the mic in the formula island (two mics would share a test id). 340 of 344 e2e pass in Chromium before the last fixes, then the three new failures were fixed and pass; the skip-link test fails as before.
- **8 December 2026:** The drawers in Direction C, to the canvas's Drawers page: the drawer header (title, a quiet note such as "2 things" or "Rectangle", a quiet X); the List with Find, Board order / A–Z, one-line rows (selected ringed) and a key hint at the bottom; Details in hairline sections (Size and place, Style with the bars' swatches and widths, a graph's and a geometry's own groups first), with fields as captions and the old buttons in the base look.

- **8 December 2026:** The dialogs now look as designed (the owner's report on Keyboard shortcuts): a quiet Close X, segmented controls in a tray with the choice ringed, switches as drawn, caption labels; Keyboard shortcuts in one-line rows with key caps, the search and Keys / Voice commands in the header; Settings' text size and font as segmented controls; Add object's tiles. Checked by screenshot against the canvas in light, dark and on a phone. 2160 unit and 343 of 344 e2e tests pass in Chromium; the one failure, keyboard.spec's "skip links are the first things on the page", fails the same before this change (in the e2e build only: the first Tab doesn't reach Skip to outline) and is left for whoever has the shell.

- **8 December 2026:** Designs for every "To do" interface in [`interface-inventory.md`](../interface-inventory.md): 16 artboards on the design canvas (https://claude.ai/artifact/EmqLxKwq9AmfMbt83Ucsa8), on Dialogs, Drawers, On the board and Modes pages, each with its reasoning in a note. Next: the owner's review, then a plan per interface, in the inventory's suggested order.

- **7 December 2026:** The owner's request: three compact directions for the toolbars and settings, on the existing tokens, each with an Accessible sizes switch, on a Design canvas (https://claude.ai/artifact/EmqLxKwq9AmfMbt83Ucsa8). The choice is under "Needs a decision". No app code changed.

- **5 December 2026:** Phase 1, Step 13: the whole suite passes in Chromium and WebKit; accessibility checks cover the new shell in every theme; the screen-reader checklist has a section for the new interface (section 11); the roadmap and the teacher page show what is done and what is still to come. Only on `redesign`.

- **4 December 2026:** Phase 1, Steps 11 and 12: course workspaces (the dock shows a course's tools), a Simple view that trims the bar over a selection, and Student and Teacher modes (in the Aa panel; Teacher adds a Class button that says classes come in Phase 3). Student starts in the Simple view, Teacher in Advanced. Only on `redesign`.

Latest first. Keep the last 15; the git history has the rest.

- **4 December 2026:** Phase 1, Step 11: a Workspace select (Elementary, Middle school, Algebra, Geometry, Precalculus and calculus, Statistics, or All tools, the default) shows that course's tools in the dock after the everyday ones, and a Simple or Advanced view in the Aa panel trims the selected object's bar. Every tool stays one command or key away. Only on `redesign`.
- **4 December 2026:** Phase 1, Step 10: solving step by step opens over the board: the board zooms to the equation above the steps, with Done at the top left. Steps drawn directly on the board under the equation are still to do. Only on `redesign`.
- **4 December 2026:** Phase 1, Steps 8 and 9: Interactive graphing now opens over the board the same way: zoomed to the graph, the rest dimmed, Done at the top left. Dragging a graph's points straight on the board (without opening it) is still to do and is listed as a follow-up. Only on `redesign`.
- **4 December 2026:** Phase 1, Step 7: Geometry mode now opens over the board: the board zooms to the figure, the rest is dimmed, Done is at the top left, and closing zooms back. Its tools stay in its header and shapes panel (not yet in the floating bar). Only on `redesign`.
- **4 December 2026:** Phase 1, Step 6: the board can zoom to an object and back, with a dim and a Done button ready (not shown yet; they appear with Step 7, when Geometry mode moves onto the board). Only on `redesign`.
- **4 December 2026:** Phase 1, Step 5: the style controls moved into the contextual bar (the old floating style bar is gone), with Solve step by step on equations, Listen and Make square on graphs, and a longer More menu. Text size, graph Describe, table, picture, frame and align controls are still in Details, listed as follow-ups. Only on `redesign`.
- **4 December 2026:** Phase 1, Step 4: a bar floats over the selected object, named for its type, with Edit, Read aloud, Delete and More (Duplicate, Lock, Details); arrow keys move along it and Esc returns to the object. Per-type controls come in Step 5. Only on `redesign`.
- **4 December 2026:** Phase 1, Step 3: the "What do you want to do?" box: `/`, Ctrl/⌘+K (not on the canvas, where it still links), or the top bar button; tools, adding things, voice commands, typed math (add or solve it) and "graph y = 3x − 2", all through the same runner as spoken commands. Ctrl + K on the canvas keeps its link job (a call for the owner to overrule). Only on `redesign`.
- **4 December 2026:** Phase 1, Step 2: the tool dock (icon above word, always), zoom and undo bottom left, the outline and details as List and Details drawers (closed by default), and the phone layouts; `e2e/shell.spec.ts` added. Only on `redesign`.
- **4 December 2026:** Phase 1, Steps 0 and 1: the decision, the plan ([`phase1-plan.md`](../phase1-plan.md)) and the new top bar (menu, command box button, read aloud, mic, full screen, List, Aa). 271 e2e and 2075 unit tests pass. Only on `redesign`.
- **4 December 2026:** The owner's eight requests: (1) a Full screen button at the bottom right of the board, in the graph editor and in the main menu; (2) the grey + on line crossings are always clickable (placed clear of handles and shown values) and (6) a line can be drawn without the buttons; (3) line, ray and segment letters and points are hidden by default, with switches in the geometry editor only; (4) text sizes are remembered per kind, for new objects of that kind only; (5) Snap to edges, a fourth switch; (7) the geometry editor opens with the origin in the middle, and Axes can be drawn bold; (8) a text box's focus box, outline and handles match the drawn text (formula text is measured, not guessed) and a corner resize keeps the opposite corner still. The screenshot for the last request did not come through at first; it arrived later and was used. On the teacher page and prototype (republished).
- **2 December 2026:** The owner's eight geometry requests: (1) emptying the text written for a measurement shows its value again, as Show does; (2) automatic angle arcs use as few as tell the angles apart (one each on an equilateral triangle, one on an isosceles one's base angles and two on the third), for every polygon; (3) a circle's edge drags its radius from anywhere on it, its center moves it, and a press inside selects it or draws a box; (4) with Integer sides the radius stays whole when dragged or nudged; (5) Snap to grid works for a circle's center (a point with no neighbors skipped snapping), and a dragged radius snaps to grid steps; (6) a circle's options show its radius, diameter, circumference or area (any of them) and hide its center or letter; (7) a Line tool (9: tap two points), and Parallel and Perpendicular line take a whole line; (8) a grey + on every angle and length where a line crosses another line or a shape's side, to show its value, write x, or mark it with arcs or ticks (saved as the geometry's `crossingMarks`). This also answers the question on sides: constructed lines needed it. On the teacher page (republished). 261 e2e and 2046 unit tests pass. Only on `redesign`.
- **2 December 2026:** The owner's report: a tool shortcut pressed with a toolbar button focused (one just clicked) left that button's focus outline on; the focus now goes to the board, where the tool is used. In [pull request 18](https://github.com/tpayne14/mathcanvas/pull/18).
- **1 December 2026:** The owner's request: an AI connection for teachers (an MCP server: ask an AI assistant to build a lesson board or problems) is on the roadmap as 6.7, for later, logged in the Decisions, and on the teacher page (republished). Nothing to build for it now. The owner merged [pull request 17](https://github.com/tpayne14/mathcanvas/pull/17).
- **1 December 2026:** The owner's request: a Highlighter tool (H). It draws a wide band, 40% see-through and blended so writing under it stays dark, in its own color (yellow first, with marker colors to pick), named "Highlight" in the outline; the Eraser takes highlights by their width. In the prototype's dock too, and on the teacher page; both republished. The owner merged [pull request 17](https://github.com/tpayne14/mathcanvas/pull/17): on the test link.
- **1 December 2026:** The owner's request: "Show as" is gone from a graph's and a number line's editor and details, now that they're separate tools (the voice command to switch stays). In [pull request 16](https://github.com/tpayne14/mathcanvas/pull/16).
- **1 December 2026:** The owner answered: Link Function to Graph is built with the rest of 2.9, after 1.1 and 1.2. Logged in the roadmap's Decisions; in Up next with 2.9.
- **1 December 2026:** The owner's five requests: the Eraser takes exactly what's drawn under its ring (it went by strokes' wider hit areas); a right-click on the empty board keeps the selection; Make square shows only on a graph that isn't square; Graph and Number line are separate tools (N; the Add object dialog too), Graph always on the plane; Link Function to Graph added to the roadmap under 2.9 (Planned; when to build it is asked above), and the teacher page republished. Also: CI's WebKit failure (a text edit's late focus handback closed a new one) and the right-click test's flakiness fixed. The owner merged [pull request 16](https://github.com/tpayne14/mathcanvas/pull/16): on the test link.
- **1 December 2026:** The owner's four requests: objects line up with other objects only, not pen drawings; while a graph (or equation, or geometry) is edited, drawings over it don't take the pointer, so pans and drags reach it; a number line's ray starts where it's pressed and points the way it's dragged; a formula in text is edited again by an arrow key beside it, a press on its highlight, or a double-click on it on the board. Also fixed a race that closed a new editor opened by a double-click straight after Done (the View section test's flakiness). 255 e2e and 2036 unit tests pass. The owner merged [pull request 16](https://github.com/tpayne14/mathcanvas/pull/16): on the test link.
- **1 December 2026:** The owner's five requests: a safety net for errors (the board stops with a message, Show the board again, Reload and Save a copy, instead of the page going blank; the whole app has one too); the Eraser shows a ring where it is, and takes what the ring touches; attachment points show only on objects a dragged end comes within 32 pixels of; objects line up with others' edges and middles as they're moved, within 6 pixels, with dashed guides only while snapped; a graph's gridlines no longer change with the board's zoom, and between numbers there's a line at every whole number when there's room, else one halfway. 254 e2e and 2036 unit tests pass. The owner merged [pull request 15](https://github.com/tpayne14/mathcanvas/pull/15) with these: on the test link.
- **1 December 2026:** The owner's latest reports: only Select and Move edit what's double-clicked (a drawing tool's first press no longer leads to editing the shape it drew, and Text or the Eraser no longer open a graph or equation); the page no longer goes blank when an object with a joined arrow is moved and let go quickly (the live lines read the drag after it had ended); a two-finger gesture on the board either pans or zooms, never both, and follows the fingers once a frame, so a fast pan no longer zooms or jumps. 252 e2e and 2032 unit tests pass. On `redesign`, so in pull request 15.
- **30 November 2026:** The owner's three reports: one Enter after typing starts a new line in text (an empty piece of text left by the split hid the new line); Remove last row or column with the caret in it keeps the table open, the caret moving to the row or column before; lines and arrows join only at attachment points (corners and side middles, shown on other objects while an end is dragged or a line drawn, joined only very near one, which is marked bigger and filled), and joined lines follow objects live while they're moved, resized or turned. Any object but a line can be joined now. Logged in the roadmap's Decisions. 251 e2e and 2029 unit tests pass. On `redesign`, so in pull request 15.
- **30 November 2026:** CI's WebKit failures fixed (a right-click on a board with no math, the edge-pan test's timing), and the board's blue outline after a click (Enter finishing an edit counted as the keyboard bringing the focus). Everything since pull request 14 is in [pull request 15](https://github.com/tpayne14/mathcanvas/pull/15), waiting on the owner's review; CI passed.
- **30 November 2026:** The owner's three reports: a new drawing is drawn above equations, graphs and text with formulas; a pen or finger held still with a drawing tool opens no menu; a line's end no longer jumps to the edge of a frame, graph or geometry it ends in, and lines and arrows are resized by their ends. 251 e2e and 2024 unit tests pass. Only on `redesign`.
- **30 November 2026:** More of the owner's reports: dragging an object to the board's edge moves the view; Shift + drag keeps its first direction; a click in text being edited moves the caret; every table change is its own undo step (Ctrl + Z works while editing), and Remove last row or column takes the bottom row or right column; Delete or Backspace selects nothing else afterwards. 250 e2e and 2020 unit tests pass. Only on `redesign`.
- **30 November 2026:** The owner's requests: a table of values (the Table tool, B, and Add object; rows and columns; cells typed on the board and in its details), the start of 2.9; text as in Excalidraw (a click types freely, a drag makes a wrapping box, side handles set its width, its focus box is its own size); side handles on boxes, pictures, graphs, tables and frames; bold, italic and underline (Ctrl + B, I, U, and the style bar); Shift + drag moves along one direction and no longer drops an object from the selection. 249 e2e and 2019 unit tests pass. The owner merged [pull request 14](https://github.com/tpayne14/mathcanvas/pull/14): on the test link.
