# Project board

Kept by the project manager, as [its playbook](playbook.md) says. Any session that takes on work claims it under "In progress" first, so two sessions don't do the same thing.

**Last updated:** 24 November 2026.

---

## Waiting on the owner

Decisions and blockers only the owner can clear. Each says what it holds up.

### D2. Should arrows stay joined to the shapes they point at?

- **The question:** today, inside one session, an arrow drawn to a shape follows it when the shape moves (Excalidraw does this), but the board file never saves it, so after a reload the arrow stays where it was. The new canvas drops Excalidraw in 1.8. Should MathCanvas keep arrows joined to shapes, and save it?
  1. **Yes, and save it in the board file.** _Recommended:_ diagrams (flowcharts, function machines, labelled parts) stay tidy when a student moves things, which helps students who find precise dragging hard, and it survives a reload. It's a small addition to the document format.
  2. Drop it: arrows always stay where they're drawn, as they already do after a reload.
  3. Decide after the prototype tests.
- **Holds up:** nothing in 1.0. It's needed before 1.8, when Excalidraw is removed.
- **Asked:** 24 November 2026. **Notified:** 24 November 2026.

### Not holding anything up yet

The owner's own items, from the roadmap. They're listed so nothing is forgotten; the project manager won't send notifications about them until they hold up work.

- **The cryptographer's review of the security design (0.1):** needed before any code that handles keys (Phase 3). The email asking two or three reviewers for a fixed-price quote, who to ask and what to attach are ready in [`security-review-request.md`](../security-review-request.md), for the owner to send when they choose.
- **Testing the prototype with teachers and students (0.3):** needed to finish Phase 0, and before Phase 1's UI. The session plan is ready: [`prototype-testing.md`](../prototype-testing.md). The prototype is private right now (checked 23 November 2026), so teachers and students can't open it: before the first session, share it by link from its Share menu. The project manager is first fixing the keyboard gaps it found (Up next).
- **Sharing the teacher page:** it's private too (checked 23 November 2026), so share it by link from its Share menu before sending it to teachers.
- **The final name:** before the teacher page is shared widely.
- **The free tier's limits:** before Phase 3.

---

## In progress

- **Make two e2e tests reliable under load:** `graphing.spec.ts:195` (holding Ctrl places a new piece) and the geometry test "a midpoint and a perpendicular bisector follow the side they're made from". Each failed once in a full run and passed alone. Find the race (a timing assumption, an animation, a missing wait) and fix it in the test or the app; never skip or weaken them. Claimed 23 November 2026 by the project manager ([session](https://claude.ai/code/session_013MW9u524CJwTrqR6phEqjQ)).
- **1.0, step 2 of 17 ([plan](../canvas-plan.md), section 9):** Functions evaluated without generating code. Claimed 24 November 2026 by the project manager ([session](https://claude.ai/code/session_013MW9u524CJwTrqR6phEqjQ)).
- **1.0, step 4 of 17 ([plan](../canvas-plan.md), section 9):** Drawn objects. Claimed 24 November 2026 by the project manager ([session](https://claude.ai/code/session_013MW9u524CJwTrqR6phEqjQ)).

---

## Up next

In order. Each step leaves the branch working.

1. **1.0, step 3 of 17 ([plan](../canvas-plan.md), section 9):** `'unsafe-eval'` dropped.
2. **1.0, step 5 of 17 ([plan](../canvas-plan.md), section 9):** Equations, geometry and graphs on the board.
3. **1.0, step 6 of 17 ([plan](../canvas-plan.md), section 9):** Tests run on both boards.
4. **1.0, step 7 of 17 ([plan](../canvas-plan.md), section 9):** Objects in the accessibility tree.
5. **1.0, step 8 of 17 ([plan](../canvas-plan.md), section 9):** Selecting with the pointer.
6. **1.0, step 9 of 17 ([plan](../canvas-plan.md), section 9):** Moving.
7. **1.0, step 10 of 17 ([plan](../canvas-plan.md), section 9):** Resizing and rotating.
8. **1.0, step 11 of 17 ([plan](../canvas-plan.md), section 9):** Shapes.
9. **1.0, step 12 of 17 ([plan](../canvas-plan.md), section 9):** The pen.
10. **1.0, step 13 of 17 ([plan](../canvas-plan.md), section 9):** Text.
11. **1.0, step 14 of 17 ([plan](../canvas-plan.md), section 9):** The editors in place.
12. **1.0, step 15 of 17 ([plan](../canvas-plan.md), section 9):** Graphs in our own SVG.
13. **1.0, step 16 of 17 ([plan](../canvas-plan.md), section 9):** Trusted Types on the new board, and speed.
14. **1.0, step 17 of 17 ([plan](../canvas-plan.md), section 9):** Finish 1.0.

---

## Done

Latest first. Keep the last 15; the git history has the rest.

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
