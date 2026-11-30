# Project board

Kept by the project manager, as [its playbook](playbook.md) says. Any session that takes on work claims it under "In progress" first, so two sessions don't do the same thing.

**Last updated:** 30 November 2026.

---

## Waiting on the owner

Decisions and blockers only the owner can clear. Each says what it holds up.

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

- **The owner's five board reports of 30 November 2026** (claimed 30 November 2026, https://claude.ai/code/session_013MW9u524CJwTrqR6phEqjQ): the open-in-details button follows a moving object and hides while the details panel is open; lock and unlock from the right-click menu and Ctrl + Shift + L; the right-click menu gets Excalidraw's items, all working; wrapping in a frame never hides an object.

---

## Up next

In order. Each step leaves the branch working.

1. **Sync: a shape left out after a rare merge.** The random three-store sync test (`sync.test.ts`) still finds, about once in 25,000 runs, a shape that merges into one with no `size`, so it's left out of the board. The test's Yjs client ids now come from its seed (28 November 2026), so a failure replays from the seed fast-check prints; 125,000 seeded runs haven't hit it yet. When CI or a stress run does, replay it, find which commands do it and keep that object whole as `shapeContent` does for kind and points. Low priority: about 1 in 25,000 runs, and it can no longer take CI down. The test no longer shrinks a failure, so it can't run CI out of memory meanwhile.

After that, 1.1 to 1.7 wait for the prototype tests (0.3).

---

## Done

Latest first. Keep the last 15; the git history has the rest.

- **30 November 2026:** The owner merged pull request 12: the nine fixes are on the test link. CI on `main` then stopped at its 15-minute limit with the unit tests stuck partway, though the same code had passed twice on `redesign` and passes every time here (six full runs). Property tests now run fixed cases (one global fast-check seed), one taking over 30 seconds fails instead of running on, and a stuck unit test step stops after 6 minutes. Watch the next runs.
- **30 November 2026:** The owner's nine board reports fixed: Shift draws squares, circles and level or 45° lines; a drag with Select draws a selection box (two fingers pan); two fingers never erase, and the Eraser takes only pen drawings; graphs, equations and geometry resize and turn live; handles always at the corners, the dragged one following the pointer; text grows as in Excalidraw; a turn stays drawn; geometry keeps its proportions and its shapes stay in its box. The resize preview no longer edits the drawing behind React's back, which caused the last two. All 246 e2e and every unit test pass. Only on `redesign`: pull request 11 was merged before these were made, so the test link doesn't have them yet; they're in [pull request 12](https://github.com/tpayne14/mathcanvas/pull/12), waiting on the owner's review.
- **30 November 2026:** The owner merged pull request 11: the first three bug fixes (a turn staying drawn, picking the object behind, geometry resize) are on the test link.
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
