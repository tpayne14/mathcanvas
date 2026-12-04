# Project board

Kept by the project manager, as [its playbook](playbook.md) says. Any session that takes on work claims it under "In progress" first, so two sessions don't do the same thing.

**Last updated:** 4 December 2026 (Phase 1 Step 1).

---

## Waiting on the owner

Decisions and blockers only the owner can clear. Each says what it holds up.

### Not holding anything up yet

The owner's own items, from the roadmap. (The prototype testing, 0.3, was judged good enough on 4 December 2026 and is off this list. The screen-reader checks of Phase 1 will join it at Step 13.) They're listed so nothing is forgotten; the project manager won't send notifications about them until they hold up work.

- **The cryptographer's review of the security design (0.1):** needed before any code that handles keys (Phase 3). The email asking two or three reviewers for a fixed-price quote, who to ask and what to attach are ready in [`security-review-request.md`](../security-review-request.md), for the owner to send when they choose.
- **Sharing the teacher page:** it's private too (checked 23 November 2026), so share it by link from its Share menu before sending it to teachers.
- **The final name:** before the teacher page is shared widely.
- **The free tier's limits:** before Phase 3.
- **Trying the new board on an iPad:** open the test link (the new board is on it since 28 November 2026) and pan a full board, draw, select, move and type. In CI's WebKit (no GPU) a 500-object board pans in about 150 ms against 30 ms in Chrome, which may only be the missing GPU ([canvas plan](../canvas-plan.md), section 8). Best before 1.8.

---

## In progress

- **Step 10** (4 December 2026, this session: https://claude.ai/code/session_013MW9u6RLwJVvdSk93YrtAL): solving steps under the equation.

---

## Up next

In order. Each step leaves the branch working.

Phase 1 (1.1 to 1.7), steps in [`phase1-plan.md`](../phase1-plan.md), decided 4 December 2026:

1. **Step 11:** course workspaces, Simple and Advanced (1.6).
2. **Step 12:** teacher and student modes (1.7).
3. **Step 13:** whole-suite and accessibility checks; the screen-reader checklist.
4. **Step 14:** ask the owner whether to open the PR.
5. **2.9, the rest:** link a table of values to a graph, both ways; and Link Function to Graph (select just an equation and a graph, right-click): the graph follows the equation as it's typed. The owner chose to build it here, after 1.1 and 1.2 (1 December 2026), logged in the roadmap's Decisions.
6. **Sync: a shape left out after a rare merge.** The random three-store sync test (`sync.test.ts`) still finds, about once in 25,000 runs, a shape that merges into one with no `size`, so it's left out of the board. The test's Yjs client ids now come from its seed (28 November 2026), so a failure replays from the seed fast-check prints; 125,000 seeded runs haven't hit it yet. When CI or a stress run does, replay it, find which commands do it and keep that object whole as `shapeContent` does for kind and points. Low priority: about 1 in 25,000 runs, and it can no longer take CI down. The test no longer shrinks a failure, so it can't run CI out of memory meanwhile.

---

## Done

Latest first. Keep the last 15; the git history has the rest.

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
