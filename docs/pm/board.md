# Project board

Kept by the project manager, as [its playbook](playbook.md) says. Any session that takes on work claims it under "In progress" first, so two sessions don't do the same thing.

**Last updated:** 1 December 2026.

---

## Waiting on the owner

Decisions and blockers only the owner can clear. Each says what it holds up.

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

- **The owner's five requests (1 December 2026, [this session](https://claude.ai/code/session_013MW9u524CJwTrqR6phEqjQ)):** the safety net for errors; the eraser showing where it is; attachment points only on the object an end is near; objects snapping into line with others, with dashed guides, only when very close; a graph's gridlines set by its own zoom, not the board's, at half steps between labels (or every whole number when there's room).

---

## Up next

In order. Each step leaves the branch working.

1. **A safety net for errors:** the app has no error boundary, so any error while drawing takes the whole page down (the blank page the owner saw on 30 November). Catch it around the board and the panels, show a message with a Reload button, and keep the board's work, which is saved as it changes.
2. **1.1, the app shell (D7):** plan it from the prototype (the slim top bar, the tool dock, the "What do you want to do?" box, zoom, tool names as words, phone layouts) into steps in the canvas plan, then build them.
3. **1.2, the contextual bar (D7):** a bar beside what's selected, for every object type, in place of the style bar and the details for sighted users.
4. **2.9, the rest:** link a table of values to a graph, both ways.
5. **Sync: a shape left out after a rare merge.** The random three-store sync test (`sync.test.ts`) still finds, about once in 25,000 runs, a shape that merges into one with no `size`, so it's left out of the board. The test's Yjs client ids now come from its seed (28 November 2026), so a failure replays from the seed fast-check prints; 125,000 seeded runs haven't hit it yet. When CI or a stress run does, replay it, find which commands do it and keep that object whole as `shapeContent` does for kind and points. Low priority: about 1 in 25,000 runs, and it can no longer take CI down. The test no longer shrinks a failure, so it can't run CI out of memory meanwhile.

1.3 to 1.7 wait for the prototype tests (0.3).

---

## Done

Latest first. Keep the last 15; the git history has the rest.

- **1 December 2026:** The owner's latest reports: only Select and Move edit what's double-clicked (a drawing tool's first press no longer leads to editing the shape it drew, and Text or the Eraser no longer open a graph or equation); the page no longer goes blank when an object with a joined arrow is moved and let go quickly (the live lines read the drag after it had ended); a two-finger gesture on the board either pans or zooms, never both, and follows the fingers once a frame, so a fast pan no longer zooms or jumps. 252 e2e and 2032 unit tests pass. On `redesign`, so in pull request 15.
- **30 November 2026:** The owner's three reports: one Enter after typing starts a new line in text (an empty piece of text left by the split hid the new line); Remove last row or column with the caret in it keeps the table open, the caret moving to the row or column before; lines and arrows join only at attachment points (corners and side middles, shown on other objects while an end is dragged or a line drawn, joined only very near one, which is marked bigger and filled), and joined lines follow objects live while they're moved, resized or turned. Any object but a line can be joined now. Logged in the roadmap's Decisions. 251 e2e and 2029 unit tests pass. On `redesign`, so in pull request 15.
- **30 November 2026:** CI's WebKit failures fixed (a right-click on a board with no math, the edge-pan test's timing), and the board's blue outline after a click (Enter finishing an edit counted as the keyboard bringing the focus). Everything since pull request 14 is in [pull request 15](https://github.com/tpayne14/mathcanvas/pull/15), waiting on the owner's review; CI passed.
- **30 November 2026:** The owner's three reports: a new drawing is drawn above equations, graphs and text with formulas; a pen or finger held still with a drawing tool opens no menu; a line's end no longer jumps to the edge of a frame, graph or geometry it ends in, and lines and arrows are resized by their ends. 251 e2e and 2024 unit tests pass. Only on `redesign`.
- **30 November 2026:** More of the owner's reports: dragging an object to the board's edge moves the view; Shift + drag keeps its first direction; a click in text being edited moves the caret; every table change is its own undo step (Ctrl + Z works while editing), and Remove last row or column takes the bottom row or right column; Delete or Backspace selects nothing else afterwards. 250 e2e and 2020 unit tests pass. Only on `redesign`.
- **30 November 2026:** The owner's requests: a table of values (the Table tool, B, and Add object; rows and columns; cells typed on the board and in its details), the start of 2.9; text as in Excalidraw (a click types freely, a drag makes a wrapping box, side handles set its width, its focus box is its own size); side handles on boxes, pictures, graphs, tables and frames; bold, italic and underline (Ctrl + B, I, U, and the style bar); Shift + drag moves along one direction and no longer drops an object from the selection. 249 e2e and 2019 unit tests pass. The owner merged [pull request 14](https://github.com/tpayne14/mathcanvas/pull/14): on the test link.
- **30 November 2026:** The owner answered D7: yes, start 1.1 and 1.2 now, ahead of the prototype tests. Logged in the roadmap's Decisions; in Up next.
- **30 November 2026:** The owner's three requests: Select all (the right-click menu, Ctrl + A) picks the Select tool; a geometry's grid or dots can show on the board (Show grid in geometry on its menu, or Show it on the board in its details); a grid on the board itself (Show grid on the empty board's menu, or Ctrl + ', remembered in this browser). 247 e2e and 2015 unit tests pass. Only on `redesign`.
- **30 November 2026:** The owner's five board reports: the right-click menu has Excalidraw's items, all working (cut, copy, paste, pictures, styles, link, frames, order, flips, duplicate, lock, delete; on the empty board paste, pictures, select all, unlock all), with Excalidraw's shortcuts; objects lock and unlock (menu, Ctrl + Shift + L) and a locked one stays put and lets clicks through; the link icon follows a dragged object and hides while the details are open; a geometry wrapped in a frame no longer vanishes (frames cut off what's in them at the board's corner, not their own). Groups aren't in the menu: the board file has none. 247 e2e and 2014 unit tests pass. Only on `redesign`.
- **30 November 2026:** The owner merged pull request 12: the nine fixes are on the test link. CI on `main` then stopped at its 15-minute limit with the unit tests stuck partway, though the same code had passed twice on `redesign` and passes every time here (six full runs). Property tests now run fixed cases (one global fast-check seed), one taking over 30 seconds fails instead of running on, and a stuck unit test step stops after 6 minutes. Watch the next runs.
- **30 November 2026:** The owner's nine board reports fixed: Shift draws squares, circles and level or 45° lines; a drag with Select draws a selection box (two fingers pan); two fingers never erase, and the Eraser takes only pen drawings; graphs, equations and geometry resize and turn live; handles always at the corners, the dragged one following the pointer; text grows as in Excalidraw; a turn stays drawn; geometry keeps its proportions and its shapes stay in its box. The resize preview no longer edits the drawing behind React's back, which caused the last two. All 246 e2e and every unit test pass. Only on `redesign`: pull request 11 was merged before these were made, so the test link doesn't have them yet; they're in [pull request 12](https://github.com/tpayne14/mathcanvas/pull/12), waiting on the owner's review.
- **30 November 2026:** The owner merged pull request 11: the first three bug fixes (a turn staying drawn, picking the object behind, geometry resize) are on the test link.
- **30 November 2026:** Three of the owner's bug reports fixed: a turned object (or graph) stays drawn turned once the turn is done; a click on the selected object picks the one behind it there (clicks go round them, and a double-click still edits the front one); a geometry resized grows or shrinks its shapes with its box instead of cutting them off.
- **30 November 2026:** The owner's request: formulas inside text, as in Word. Alt + = while typing text starts a formula in the line, on a light blue highlight; the right arrow at its end (or Enter, Escape, Tab) goes back to the text. Said as words in descriptions and read-aloud, and included in copied pictures; only for looking at. All five of the owner's requests are done.
- **30 November 2026:** The owner's request: a shaded region on a graph keeps to its side of the graph's own functions too (curves typed on the board, inequalities by their edge), not only the lines placed in Interactive graphing. Its spoken description still names only the lines it's bounded by.
