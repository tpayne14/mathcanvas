# The owner's list of 16 December 2026: bugs and changes

**Written:** 16 December 2026, by a third Claude session (https://claude.ai/code/session_01DrsTcgVg3kd89gcrtD5GRr), at the owner's request. It sorts the owner's 54 items into batches. A batch is built by a Sonnet subagent of that session, one batch at a time per lane. Items marked **Plan** carry a plan below that the builder follows. Items marked **Opus** wait for the Opus planner. Items marked **Ask** wait for the owner.

Every batch is claimed on the board under "In progress" before work starts, and moved to "Done" when pushed. The other Sonnet worker should leave these items alone while they are claimed.

## How each batch is built

1. Start from the latest `redesign`. Read `CLAUDE.md`, `docs/design-system.md` and section 2 of `docs/pm/sonnet-handoff.md` (the build rules) first.
2. Build to the rules: tokens, 44 px targets 8 px apart, color never the only cue, nothing under 14 px; keyboard, voice, command box, switch scanning and dwell keep working; keep existing shortcuts, voice commands and test ids; settings changes bump the schema in `src/settings/settings.ts` with a migration test; board changes go through the command layer and Yjs.
3. Add or update tests for each item: a unit test where the logic lives, an e2e test where the owner saw the bug. Never skip, delete or weaken a test; when an item deliberately changes behaviour, replace the old assertion with an equally strict one.
4. Check before each push: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, and the e2e specs the batch touched (`PW_CHROMIUM=/opt/pw-browsers/chromium npx playwright test <specs> --trace off`). The full e2e suite runs in CI on push; check the run when it finishes and fix failures in tests the batch touched.
5. Commit one item or a few related items at a time, and push to `redesign` (`git push origin HEAD:redesign`; on a rejection, fetch, merge `origin/redesign`, recheck and push again; never force-push).
6. Tick the item below (`[x]`) in the same commit. If an item changes a roadmap item, update `docs/roadmap.md` and `docs/roadmap-teachers.html`, and add "republish the teacher page" under "In progress" on the board (this session can't reach the published page).

## Batches

### S1. Math entry and graph functions (Sonnet)

- [x] **1.** Clicking inside an inline function box in a text object moves the cursor to that place.
- [x] **2.** The text object's key hint names Alt+= for a function.
- [x] **14.** Solving step by step shows the same math key buttons as the ordinary equation field (√ and the rest).
- [x] **44.** A ≠ graph and inequalities shade with the ordinary light fill, not hatching. Keep a non-color cue where the boundary differs (dashed edge for strict, solid for ≤ / ≥, and the ≠ line dashed), so color is never the only cue.
- [x] **45.** Absolute value: typing `|` inserts a plain bar, not a nested sub-box; the student types both bars. The pair is read as absolute value when it is parsed. Remove the illegible highlighted child box.
- [x] **46.** In a graph's function field, a compound inequality with `<=` or `>=` shows ≤ or ≥, not both signs.

### S2. Add Object menu and command bar (Sonnet)

- [x] **3.** The tooltip of the keyboard button at the right of the Formula choice shows above the menu. If that button does the same as the blue keyboard button inside the field, remove the outer one.
- [x] **4.** The Image choice's file field looks like a modern upload button (a drop zone or a clear "Choose a picture" button, with the file name shown once chosen). Cancelling the system file picker leaves the Add Object menu open.
- [x] **9.** Voice from inside the command box works as well as the voice shortcut. Find why it is worse (focus, the box's text being sent along, a second recognizer) and make both go through the same path.
- [x] **10.** The command box is always wide enough for its placeholder and the `/` icon, at every text size.
- [x] **22.** By keyboard, Tab and the arrow keys reach every object type in the Add Object menu, not only the chosen one. (If they are a radio group, arrows move between them; make that discoverable in the hint, and make Tab order sensible.)
- [x] **31.** The command box says "What would you like to do?" (update tests and the prototype).
- [x] **42.** Command box errors show in their own panel that slides in from the left just under the command box, as wide as the box at most, with the text wrapping. Reduced motion: no slide. Still announced to screen readers.
- [x] **53.** On an iPhone the Add Object menu is big enough to use (check with Playwright's iPhone emulation: full width, targets 44 px, nothing clipped).

### S3. Tooltips, top bar and keyboard navigation (Sonnet)

- [x] **6, 18.** Every tooltip in the app is the same dark tooltip the Construct tool has: the geometry dock's tools, the zoom percentage button, and any other control still using the browser's `title` tooltip. Find them all (`title=` in `src/ui`), move them to the shared tooltip, and add a unit test that fails if a control uses a bare `title` instead.
- [x] **11.** The top bar's Aa button becomes a gear (Settings) icon, with the name "Settings".
- [x] **21.** A key moves the focus from the board to the toolbars and back: F6 cycles the regions (board, tools dock, command box, top bar, open panels), Shift+F6 backwards, as desktop apps do. Add it to the key hint, the shortcuts dialog and a voice command ("go to toolbar").
- [x] **29.** The zoom bar and the undo/redo bar stand vertically, to leave more room.

### S4. Context bars (Sonnet; run before P5)

- [x] **5.** Opening the More (three dots) menu on a geometry shape's context bar doesn't move the bar.
- [x] **7.** Context bars and docks keep the same layout whatever is toggled on: a toggled button takes no more room than when it is off (fixed widths, or the pressed state shown without extra text).
- [x] **8.** A click anywhere outside the More menu closes it, close to the menu too.
- [x] **12.** The text size buttons in the formula and text context bars show "A+" and "A−" (bigger / smaller), with names to match.
- [x] **13.** With an object selected, the arrow keys nudge it (Shift for a bigger step) instead of panning the view; Escape first to pan again. The Move and resize button shows only when a motor profile, switch scanning, dwell, or a larger button size is on. Make sure nudging is undoable as one step per key press or run, and said for screen readers.
- [x] **15.** With reduced motion, the graph's edit panel (and every other floating panel and menu opened from a context bar) appears at its place the first time, with no frame at the top left. Find the shared cause (positioned before measured) and fix it there.
  - Rest of item 15 (17 December 2026): the shared cause was `src/index.css`, where reduced motion set transitions to 0.01 ms, which still paints a frame at the old value, so any panel moved into place as it opens (a class flip, a clamp) was drawn at its first place, then jumped. Reduced motion now sets no transition at all. The panels and menus placed in code (context bars, edit panels, More menus, popovers, flyouts) were already hidden until placed. `e2e/floating-first-paint.spec.ts` opens the context bar, More menu, More colors popover, right-click menu, graph edit panel and geometry More panel with reduced motion and checks the first painted position is the final one.
- [x] **17.** A shape with text inside shows the text options in its context bar, and every shape shows its color options there.
  - Follow-up (17 December 2026, the owner's answer: yes): a geometry object on the board has color options in its context bar too. The color goes to every shape in it, through `restyle` (`src/doc/actions.ts`; `styleParts` and `strokeOf` in `src/doc/style.ts`), one undo step, stored in each shape's own style color, so no new field and no sync change. The Details panel's Style uses the same path. Each shape's own color is still set in Geometry mode. Voice: there is no color command for shapes yet (only for sticky notes), so "make it red" has nothing to reach; not added here. Tests: `src/doc/geometryActions.test.ts`, `e2e/geometry-polish.spec.ts`.
  - Follow-up 2 (17 December 2026, the owner's answer: yes to both, "color shapes individually and add voice colors"): (a) one shape of a geometry takes its own color. That was already how Geometry mode works: select the shape (tap, or Tab to it and Enter) and its options bar has Color, which sets only that shape's `style.color` through `restyleFigures`, one undo step, reachable by keyboard, switch scanning and dwell, and the shape keeps its letters (color is never the only cue); the whole-object color above stays for an object selected on the board with no shape inside. No new behavior, so no sync change; now tested ("coloring one shape of a geometry" in `src/doc/geometryActions.test.ts`, "color one shape at a time" in `e2e/geometry-polish.spec.ts`). (b) Voice and command box: "make it red", "make this dark green", "color it blue", "change the color to purple" color what is selected: shapes, lines, arrows, pen strokes, text, a geometry object (every shape in it) and, in Geometry mode, the selected shape (all shapes when none is selected). A sticky note keeps its six colors ("make it pink"; "make it red" on a note is answered politely). Color names are the palette's (`colorByName` in `src/doc/palette.ts`: a hue is its darkest shade, "light blue" and "dark orange" are shades). Unknown color, nothing selected, or nothing that can take a color each get a polite spoken answer. Listed in the voice help and as "Make it red" and nine more in the command box. Tests: `src/voice/commands.test.ts`, `src/voice/geometryCommands.test.ts`, `src/voice/boardCommands.test.ts`, `e2e/voice-color.spec.ts`.
- [x] **34.** The frame's "Empty frame" button works (or is removed if it has no meaning; say which in the commit).
- [x] **35.** "Make square" shows on a graph's context bar only when its plane isn't already square.
- [x] **36.** "Put in a frame" leaves the context bars; it stays in the right-click menu.

### S5. Wires and the graph edit panel (Sonnet)

- [x] **23.** Wires connect by dragging from one connection point to another (check what N3 built and fill the gap), and wires are drawn behind every object on the board.
- [x] **24.** Dragging a wire's end to empty board removes the link. By clicks: click a connected point, then empty board, removes it. Undoable, and said.
- [x] **25.** Two settings: Show wires (on by default) and Show wire letters (off by default). Settings schema bump and migration test.
- [x] **26.** Wire letters show as a bare letter, no box (keep enough contrast: a halo in the board's color, not a box).
- [x] **27.** The graph's edit panel no longer shows each function's description; the details drawer still does.
- [x] **30.** Lines and arrows don't snap or attach to pen and highlighter strokes.
- [x] **37.** A table row linked to a graph with a missing value shows only the "not plotted" icon, with "Not plotted: missing x or y value" as its tooltip and accessible name. While the table is being edited the icon isn't drawn twice.

### S6. Pages and the list drawer (Sonnet)

- [x] **47.** "Add a page" in the list drawer is an icon button with a tooltip.
- [x] **48.** Pages can be renamed (from the list drawer, the page controls, voice and the command box); the name is stored in the document through a command and shown where pages are listed.
- [x] **50.** A Delete page button: red (danger token), asks to confirm, undoable, not offered when there is only one page.
- [x] **51.** Print and Save as PDF (and the print-friendly worksheet) show what is on each page. Find why the pages come out empty, fix it, and add an e2e test that checks the printed pages hold the objects.

### P1. Editing the color slots (Plan, Sonnet)

- [x] **16.**

The owner's wish: clicking the color that is already chosen opens the palette, where every color slot of that tool can be changed; a small Reset button in the palette, shown only when a slot differs from the original, puts all slots back.

Plan:

1. Find where each tool's color slots come from (`src/doc/palette.ts`, the tools' settings, the color buttons in the dock and context bars). The slots stay a list of `NamedColor`s, so every color keeps a spoken name.
2. Store changed slots per tool in settings (`colorSlots: Record<toolId, (string | null)[]>`, `null` = the default), with a schema bump and migration test. A document never depends on them: an object stores its color value as now.
3. Choosing the already-chosen swatch (click, Enter, voice "change color", switch selection) opens the palette popover anchored to that swatch, with that slot marked as being edited. Picking a color replaces the slot and selects it. The palette is the existing named-color grid, so every choice has a name.
4. The Reset button (small, still 44 px, "Reset colors") appears only when any slot of this tool is not the default; it restores them all and says so.
5. Tests: unit tests of the slot store and reset; an e2e test that clicks the chosen color twice, changes a slot, sees it used for the next stroke, resets, and checks Reset has gone. Add the palette's key hint.

Follow-up (17 December): the voice and command box ways in were added: "change color" / "edit colors" opens the palette for the chosen color, and "reset colors" puts every slot back (`src/voice/colorSlotCommands.ts`, tests in `commands.test.ts` and `colorSlotCommands.test.ts`; listed in the voice help).

### P2. Show functions on a graph (Plan, Sonnet)

- [x] **28.**

  - Built (17 December 2026): each function's label beside a graph with Show equations is typeset math (`EquationView`), not plain text, and can be dragged to any side of the graph: on release it snaps to the nearest side and stays clear of the other labels (`src/canvas/svg/labelPlaces.ts`: `snapLabel`, `placeLabels`, stacking along the side, a further row outside when a side is full). The place is stored on the graph as `labelPlaces` (function id → side and 0 to 1 along it; missing = today's default column on the right; checked on load in `validate.ts`; changed through the `update` command by `setGraphLabel`, one undo step, Yjs). By keyboard, Tab to a label, the arrow keys move it along its side (Shift further) and M moves it to the next side; the key hint says so while it has the focus. By voice and the command box: "move label to the top / right / bottom / left" (the label last used, else the selected graph's first). The graph's own function labels keep their attachment points, which move with the label; the functions of a linked equation or system (P6) get the same labels, placed and moved the same way, with no output point because they aren't the graph's own. Tests: `src/canvas/svg/labelPlaces.test.ts`, `connectionPoints.test.ts`, `sync.test.ts` (the command and the load check), `commands.test.ts`, `e2e/function-labels.spec.ts` (typeset, drag and undo, keyboard, command box). `e2e/connect-points.spec.ts` and `e2e/track-n.spec.ts` pass unchanged. The prototype doesn't show Show equations, so it is unchanged.

The owner's wish: the functions shown on a graph ("Show equations") are typeset as math, and can be dragged, snapping to the sides of the graph.

Plan:

1. Draw each shown function with the same math rendering the equation objects use (the MathLive static markup or `mathPicture.tsx`), not plain text.
2. Each label's place is stored on the graph as a side (`top`, `right`, `bottom`, `left`) and a position along it from 0 to 1, through a command (patchable field, Yjs, checked on load; missing = today's default place).
3. Dragging a label moves it along the graph's edge; on release it snaps to the nearest side and stays clear of the other labels (stack them if two land on the same spot). By keyboard: focus the label, arrows move it along the side, and a key or command moves it to the next side; voice: "move label to the top".
4. Labels keep the wire attachment points working (Track N): if a label is an attachment point, the point moves with it.
5. Tests: the snap and stacking maths in a unit test, the command in `sync.test.ts`, an e2e drag and a keyboard move.

### P3. Grouping pen strokes in the list drawer (Plan, Sonnet)

- [x] **32.**

The owner's wish: in the list drawer, pen and highlighter strokes that belong together are one entry, not one per stroke.

Plan:

1. The grouping is computed for the list only; it changes nothing in the document. Write it as a pure function in `src/canvas/svg/` or `src/doc/` with unit tests: strokes group when they have the same tool, color and width, and each is within a gap (about 1.5 × the stroke height of the group, or a fixed board distance) of another stroke in the group, and they were drawn within a few seconds of each other or next to each other in the board order. Use a union-find over the strokes' padded bounding boxes so it stays fast with hundreds of strokes.
2. A group shows as one entry ("Pen writing, 7 strokes, blue") that selects all its strokes; it can be expanded to list each stroke. Single strokes show as now.
3. The reading order and the screen reader descriptions use the same grouping, so a word written with the pen is one thing to step over.
   Built (17 December): `src/canvas/svg/strokeGroups.ts`, used by `src/ui/OutlinePanel.tsx`. Strokes group when they sit next to each other in the list with nothing between, share tool, color, width, frame and lock, and are within about one stroke height of another in the group (there is no stroke time in the document, so board order stands in for it). A group is one entry, "Pen writing, 7 strokes, blue", that selects, deletes and moves all its strokes; Right and Left arrows (or the chevron) list or hide each stroke. Searching lists single strokes.
   Rest of item 3 (17 December): the board's Tab order, the screen-reader description, switch scanning and focus mode now use the same groups (`readingOrder` in `src/canvas/svg/readingOrder.ts`, `ObjectView.tsx`). A written word is one stop, named "Pen writing, 7 strokes, blue", described as "7 strokes written together. Press Enter to go through them one at a time", and focusing it selects all its strokes; its other strokes are hidden from screen readers and from Tab. Enter on the stop opens the group (each stroke is a stop after it), Escape closes it and puts the focus back on the group. Tests: `src/canvas/svg/readingOrder.test.ts`, `src/canvas/svg/keyboard.test.tsx`, `e2e/stroke-groups.spec.ts`.

4. Tests: unit tests for the grouping (a written word groups, two separate words don't, different colors don't); an e2e test that writes a few strokes and checks one entry in the list.

### P4. Resizing a multi-selection together (Plan, Sonnet; after S4)

- [x] **33.**

The owner's wish: after a multi-select there is one box with resize handles round all the selected objects, and dragging a handle resizes them all together, in proportion.

Plan:

1. Show the selection's bounding box with the same handles a single object has, when two or more objects are selected and all can be resized (leave out locked and background objects, and say so if some can't).
2. A drag scales every object's position about the opposite handle and its size by the same factor (corner handles keep proportions; Shift as for one object). Use each object type's own resize logic (`src/canvas/svg/resizing.ts`) for its size, so text, equations and graphs resize as they do alone.
3. The whole resize is one command batch and one undo step, synced through Yjs.
4. The keyboard and switch way: the Move and resize mode (S4, item 13) works on the selection too.
5. Tests: unit tests of the scaling maths; a property test that one undo puts every object back; an e2e drag of a corner on three objects.

### P5. A multi-selection's context bar (Plan, Sonnet; after S4)

- [x] **40.**

The owner's wish: with several objects selected, the context bar shows only the options all of them share.

Plan:

1. Give every context bar action an id and a list of the object types it applies to (it may already be implied by which bar shows it). Build each type's action set from that, in one place.
2. For a selection, show the intersection of the action sets, in the usual order, plus the selection's own actions (align, group, delete, duplicate, resize together).
3. A shared action applies to every selected object in one undo step. A toggle shows as on only when it is on for all, mixed otherwise (`aria-pressed="mixed"`).
4. Tests: a unit test of the intersection for some type mixes (shape + text gets color and text size; graph + table gets the common ones only); an e2e test that selects a shape and a text and changes their color in one step.

### P6. The Function tool's flyout and systems (Plan, Sonnet)

- [x] **39.**

The owner's wish: choosing the Function tool opens a flyout with two choices, Function and System. A system holds several functions, with buttons to add and delete one. A system links to graphs; a linked system puts all its functions on the graph.

Plan:

1. Model: a new object type `system` (`src/doc/types.ts`): a list of functions (each a LaTeX string with a stable id), a font size, and `graphLink?`. Factories, commands (`addSystemFunction`, `removeSystemFunction`, `setSystemFunction`), the describe text ("System of 2 equations: …"), the Yjs storage, the load check, and `sync.test.ts` properties, all following how `equation` does it.
2. Drawing: the functions stacked with a left brace, each in its own math field when edited.
3. The tool: the Function tool's dock button opens a flyout (the same flyout the other dock tools with choices use) with Function and System; the last choice is remembered. Add the key hint, voice ("add a system"), the command box and the Add Object menu choice.
4. Links: linking a system to a graph plots each of its functions on the graph (reuse the graph-link code of equations; a linked system's functions are in the graph's linked functions as a group). Unlinking takes them all away. The connection points of Track N give the system one port that carries all its functions.
5. Its context bar: add function, delete function (the focused one, not offered when only one is left), text size, link to graph.
6. Tests: unit, sync and describe tests; an e2e test that adds a system with two functions, links it to a graph and sees two curves; keyboard and voice paths.
7. Roadmap: add it as a Phase 2 item, Done when finished, and update the teacher page (and mark it for republishing on the board).

### P7. Typing into the calculator on the board (Plan, Sonnet; part waits on the owner)

- [x] **52.**

The owner's wish: the calculator on the board takes typing like a function object does, and works it out.

Plan:

1. The calculator object gets the same math field the equation object uses, for its input line, editable on the board (click or Enter to edit, as an equation). Its result shows under it and updates as you type, using the existing evaluation in `src/doc/calculator.ts`.
2. The calculator's buttons keep working and type into that field, so switch, dwell and voice users lose nothing.
3. The calculator's keyboard in the details panel follows P8: shown only when a motor profile, switch scanning or dwell is on; everyone else types in the field and uses its virtual keyboard.
4. Tests: an e2e test types `2+3*4` into the calculator on the board and sees 14; the existing calculator tests stay.

### P8. The big math keyboard: only for motor needs, and laid out like a keyboard (Plan, Sonnet; after S1)

- [x] **38.**

  - Follow-up (17 December 2026, the owner's answer: yes): choosing a motor profile alone (Switch or Eye gaze, `MOTOR_PROFILE_IDS` in `src/settings/profiles.ts`) makes the big keyboard available, in `bigKeyboardAvailable`; "Standard" still keeps it away. No schema change. Tests: `src/settings/mathKeyboard.test.ts`, `e2e/big-keyboard-layout.spec.ts`.

  - Small fix (17 December 2026): the open big keyboard covered the bottom tool dock. The whole bottom bar (zoom, undo, the dock) now lifts above the keyboard (`App.tsx`), and the keyboard's own height is capped to leave room for the bar (`--mc-bottom-bar-h`, `BigKeyboard.tsx`), so the dock stays on screen and usable at every text and button size and when the window is resized to a phone. Test: "the tool dock stays clear of the keyboard" in `e2e/big-keyboard-layout.spec.ts`.

  - Built (17 December 2026): `bigKeyboardAvailable` in `src/ui/math/keyboardPolicy.ts` (scanning, dwell, or Big keys chosen by hand; settings schema v22, the math keyboard setting is now Automatic / Standard / Big keys, and a saved Big keys choice is kept). The keyboard has ABC (QWERTY), 123 (number pad with the operations beside it) and Math (headed rows) tabs, every row ten units wide, the last tab remembered per kind of box, solving steps above the open tab. Tests: `src/ui/math/bigKeyboard.test.ts`, `src/settings/mathKeyboard.test.ts`, `e2e/big-keyboard-layout.spec.ts` (not offered with no motor setting, ½ + x², Enter on a key, grid alignment at Standard and Largest, axe on every tab in every theme). Two small fixes on the way: Enter on a focused key no longer finishes the formula, and Tab into the keys no longer finishes a formula being placed.

The owner's decision (16 December 2026): the big keyboard (`src/ui/math/BigKeyboard.tsx`, `bigKeyboard.ts`) and the calculator's keyboard in the details panel are hidden by default and appear only when a motor profile, switch scanning or dwell is on. Everyone else uses the equation field's virtual keyboard. And the big keyboard is reorganized: today it "looks like a collection of random buttons with no similarity to a regular keyboard".

Plan:

1. **When it shows:** one function, `bigKeyboardAvailable(settings)`, true when a motor profile, switch scanning or dwell is on (or the user turned it on by hand in Settings, which stays possible). Every place that offers the big keyboard or sets `mathVirtualKeyboardPolicy` (`MathField.tsx`) asks it. Migration: a user who had chosen the big keyboard keeps it (settings schema bump and migration test).
2. **The layout**, in rows like a real keyboard, every key the same width unit (wide keys a multiple of it), rows aligned to one grid:
   - Letters (text and variables) in QWERTY order, three rows, with Shift, Space, Backspace, Enter and arrows where a keyboard has them.
   - A number pad on the right in phone/calculator order (7 8 9 / 4 5 6 / 1 2 3 / 0 . =) with + − × ÷ beside it, as on a full-size keyboard.
   - Math keys in a separate block or tab ("Math"), in labelled groups: fraction, power, root, absolute value, parentheses; comparison (< ≤ = ≥ > ≠); then π, x, y and functions. Each group in a row, grouped visually with a heading.
   - The prediction row stays above the keyboard, like a phone's suggestions.
   - Tabs (ABC, 123 + Math) instead of one long panel if it doesn't fit; the last tab is remembered.
3. **Switch scanning and dwell:** a row is a scan group and a key a scan item, so scanning goes row, then key, as now; keys keep 44 to 64 px with the target-size setting; every key has a spoken name.
4. Keep the existing key ids and test ids where keys stay; update the tests that assert the old order with equally strict ones for the new.
5. Tests: unit test of the key layout (every row the same total width, no key missing that was there before); an e2e test per input (click, keyboard, two-switch scanning, dwell) typing ½ + x² with it; axe in every theme; and an e2e test that it isn't offered with no motor setting on.
6. Update the prototype if it shows the keyboard, and the screen-reader checklist.

### P12. One System of Equations object (Plan, Sonnet; after P2)

- [x] **39b.**

  - Built (17 December 2026): the `system` object takes over the old system. `solveLatex` (`src/doc/system.ts`) joins its functions into the line the solver read from the cases-equation; `System` has `solving` (steps and hint count) and a legacy `graphLink`; `addSolveStep`, `removeSolveStep`, `clearSolveSteps`, `countHint` and `setSolveVariable` work on it; `SolveSteps`, the details panel (`SolveSection`: Solve, like terms, glossary words, braille, LaTeX), the bar's Solve, the voice "solve" and the read-aloud/describe text all take a system. Old boards: `validate.ts` turns an equation that `isSystemLatex` into a system (same id, place, size, steps, link; row ids are the row numbers, so two devices convert it the same way and a graph label for a row keeps its place), and `ydiff.ts` writes the converted object's type and rows on its first change without touching other fields. Ways in: the Add object tile "System of equations" (the two boxes are optional; "Function system" is gone), the flyout, the command box and voice (the older phrases stay), `addEquation` and `setLatex` turn a system into the new object, `makeSystem` / `makeEquation` ("Add a second equation", "Make it one equation"); `EMPTY_SYSTEM` is removed. Name: "System of equations" everywhere. Tests: `src/doc/systemSolving.test.ts`, `oldSystems.test.ts` (incl. a merge with another store), `system.test.ts`, `SolveSteps.test.tsx`, `AddObjectDialog.test.tsx`, `e2e/system-of-equations.spec.ts` (old board, pointer, dwell, two switches), and the old system e2e (`solving.spec.ts`, `solving-access.spec.ts`, `link-function.spec.ts`) now run on the new object unchanged in strictness. The Add object tiles wrap their labels so the longer name fits on an iPhone.

The owner's decision (17 December 2026): the new system object (P6) replaces the old one, and it is called **System of Equations**, not "function system" or "system of functions".

The old one is an `equation` object whose LaTeX is a `\begin{cases}` environment (`src/math/systemRows.ts`, `EMPTY_SYSTEM`), solved step by step by substitution and elimination (`src/math/systems.ts`, `src/ui/solving/SolveSteps.tsx`, roadmap 2.8), with hints, and graphed through `src/doc/linkedFunctions.ts`. Nothing it can do may be lost.

Plan:

1. **Solving moves to the system object.** A `system` gets the same `solving?: Solving` the equation has, and "Solve step by step" on it uses the existing system solver: join its rows with `joinRows` and hand them to the code the old cases-equation used, so checks, hints, the hint count, the glossary words and the "Math keys" toolbar all work unchanged. The steps show under the system as they did under the old one.
2. **Loading old boards:** on load (the document's load check / migration), an `equation` whose LaTeX `isSystemLatex` becomes a `system` with the same id, place, font size, rows (from `rowsOf`), solving steps and links. Old graph links (`graphLink`) become the system's links. Test it with a stored board from before, in a unit test and in `sync.test.ts` (an old system merged with an edit from another store converts once, not twice).
3. **No more ways to make the old one:** "add a system", "add a system of equations", the command box, the Add Object menu and the Function tool's flyout all make the new object. Keep the "function system" / "system of functions" phrases as extra ways in. Remove `EMPTY_SYSTEM` as a way to add an equation; typing a `cases` environment into a plain equation turns it into a system object (or say why not).
4. **The name everywhere:** "System of equations" in the flyout, the Add Object tile (check it fits on an iPhone viewport), the details panel, the context bar, the describe text ("System of 2 equations: …"), hints, voice help, the roadmap item 2.23 and the teacher page.
5. **Tests:** replace the old system e2e and unit tests (solving a system by substitution and by elimination, hints, graphing) with the same checks run on the new object, just as strict; add the migration tests; check keyboard, voice, two-switch scanning and dwell paths.
6. Update `docs/roadmap.md` (2.8 and 2.23 notes), the teacher page, and the prototype if it shows systems.

## The owner's second list (17 December 2026)

Numbered on from the first list. Built the same way.

### S7. Phone fixes (Sonnet)

Check each on Playwright's iPhone emulation (`devices["iPhone 14"]` or similar, touch on) as well as desktop.

- [x] **55.** The page icon in an object's context bar does nothing (seen on an iPhone, maybe elsewhere too). Find what it is meant to do, make it work by touch, mouse, keyboard and switch, and give it a tooltip that says so.
- [x] **59.** Menus and dialogs (the glossary and every other settings menu or dialog) close with a button that says "Close" (text, not an X), always at the top right of the menu, on every screen size. Do it once in the shared dialog/panel header, and add a unit test that every dialog uses it.
- [x] **61.** On a phone the context bar sometimes covers the selected object. It never should: place it above the object, else below, else beside it, else shrink or scroll it, so that it never overlaps the object's box (also with the on-screen keyboard open). Put the placement in one pure, unit-tested function, and add an e2e test on a phone viewport with objects near the top, bottom and edges of the screen.

### S8. The tool dock and pen widths (Sonnet)

- [x] **56.** In the tool dock, Shapes sits in the same group as Pen, Highlighter and Eraser (the drawing tools), keeping the dock's order and grouping rules; update the prototype.
- [x] **60.** The pen's three line widths each step down a little (for example 2, 4 and 6 board units where they are 3, 6 and 9 now; check `src/canvas/svg/strokeWidths.ts`), keeping them clearly different from each other. Existing strokes keep their width. Update the prototype if it shows them.

### P13. Tables across or down, and swapping them (Plan, Sonnet)

- [x] **57.**

The owner's wish: a table made by dragging comes out with its variables down the side (rows) or across the top (columns) depending on the shape dragged; once made, a button swaps it and keeps every value with its variable.

Plan:

1. **Keep the data as it is.** `cells` stays column-major (first row the headings, each column one variable), so graph links, wires and ports, fill y, plotting and tests keep working. Add `layout?: "across"` to the table: missing means the usual layout (variables as columns, values going down); `"across"` means the variables are rows, with values going across. Command, Yjs, load check and a `sync.test.ts` property.
2. **Drawing** and **editing** follow the layout: the board picture, the table editor, keyboard moving between cells (the arrows follow what is shown), the reading order and screen-reader text ("Table, 2 rows across: x: 1, 2, 3; y: 2, 4, 6"), print, the ports of Track N (on the side where each variable is), and the "not plotted" icon (item 37).
3. **Making one by dragging:** wider than tall (width / height above about 1.5) makes an `"across"` table; otherwise the usual one. Clicking without dragging keeps today's default.
4. **The button:** in the table's context bar and details, named **"Swap rows and columns"**, tooltip "Show the values across instead of down" (or "down instead of across", by the current layout), with a transpose icon (a square split on its diagonal with a curved two-way arrow, in the icon set's style). Voice and command box: "swap rows and columns", "flip the table". It changes only `layout`, in one undo step, so every value stays with its variable; the table's box swaps width and height round its center.
5. **Tests:** unit tests for the transposed drawing and keyboard moves; a sync property; e2e: drag a wide table and a tall one, type values, swap, check every value is with its heading, undo; a linked table still plots after swapping.

### P14. Glossary cards (Plan, Sonnet; after P12)

- [x] **58.**

The owner's wish: a Glossary card tool. It opens a search for a word, shows a short list to choose from, and the chosen word becomes a clean, easy-to-read card on the board with the glossary's information. Its context bar changes the word and has text formatting options.

Plan:

1. **Model:** a new object type `glossaryCard`: the glossary term's id, a size, a font size, and the text options text objects have (bold headings stay; size, color if text has it). It stores the term id, not a copy of the text, so it follows the glossary; if the id is unknown on load, the card says "This word isn't in the glossary any more" and stays editable. Factories, commands, describe ("Glossary card: slope. …"), Yjs, load check, `sync.test.ts`, following how P6/P9 added object types.
2. **The card:** the term as a heading, its short meaning, an example and the picture from `src/ui/glossary/GlossaryPicture.tsx` where there is one; one column, generous spacing, the design tokens, readable in every theme and at every text size; read aloud as one item.
3. **The picker:** choosing the tool (in the dock where it fits best, the Add Object menu, voice "add a glossary card for slope", the command box) opens a small search panel: a search box, up to six matching terms (match the start of the word first, then anywhere, then the meaning), each a 44 px row; arrows and Enter, switch scanning and dwell work. Choosing places the card where the tool was used (or the middle of the view). Reuse the glossary dialog's search code (`glossaryState.ts`).
4. **Context bar:** "Change word" (opens the picker for this card, one undo step), A+ / A−, and the text options the text object has. Group resize (P4), snap (P10), multi-select (P5) should work through the shared lists.
5. Key hint in `src/ui/hints.ts`; roadmap item in Phase 2 of `docs/roadmap.md`, the teacher page and the prototype if the dock changes.
6. **Tests:** unit and sync tests; e2e: add a card by search (mouse, keyboard, voice), change its word, undo; axe in every theme; a card for a term with a picture.

## Opus: for the planner

- **41. Algebra tiles you can move:** move tiles, snap them to each other's sides (allowing for their sizes), add more from a bank, and take them away to delete (like the Interactive graph editor).
- **43. Tiles linked to their function:** tiles made from a function stay linked to it; changing one updates the other.

These are on the board under "Needs a decision" as a Needs a plan line, for the Opus planner to write a track.

### P9. Sticky notes (Plan, Sonnet)

- [x] **19.**

The owner's answer (16 December 2026): a note bubble is a sticky-note object, placed anywhere on the board.

Plan:

1. Model: a new object type `note` (`src/doc/types.ts`): rich text as the text object stores it, a background color from a short list of named note colors (yellow, pink, blue, green, orange, purple: light shades in `palette.ts`, each with a spoken name, and text contrast checked in every theme), a size and font size. Factories, commands, describe text ("Sticky note, yellow: …"), Yjs storage, the load check and `sync.test.ts` properties, following the text object.
2. Drawing: a square-ish card with a slight shadow (tokens), the folded corner optional; text wraps inside and the note grows downward as text is added. High-contrast theme: a solid border as well as the fill.
3. Editing: as a text object (double-click, Enter), with its key hint in `src/ui/hints.ts`.
4. Adding it: a Note tool in the dock (or in an existing tool flyout, whichever fits the dock), the Add Object menu, voice ("add a note", "add a yellow note"), the command box.
5. Its context bar: note color, text size, and the text options; resize handles as other objects.
6. Tests: unit, sync and describe tests; e2e add / type / recolor by mouse, keyboard and voice; axe in every theme.
7. Roadmap: add it as a Phase 2 item (Done when finished), the teacher page's "What MathCanvas can do today", and mark both pages for republishing on the board. Update the prototype if the dock changes.

### P10. Snap to the board grid (Plan, Sonnet; after S4)

- [x] **20.**

The owner's answer (16 December 2026): objects snap to the board grid when this is turned on.

Plan:

1. A setting "Snap to grid" (off by default; schema bump and migration test), in Settings next to the grid, and a toggle in the place the board grid is turned on; voice and command box: "snap to grid on/off". Snapping only works while the grid is shown; say so in the setting's description.
2. One pure function `snapToGrid(rect, gridSize, mode)` (unit-tested) used by moving, placing new objects, resizing (the dragged edges snap), the keyboard nudge of item 13 (a nudge moves one grid step), and the Move and resize mode. The object's top-left corner snaps (or its center for points and circles; decide by type in one table).
3. Alt held while dragging turns snapping off for that drag, as in drawing apps; say it in the key hint.
4. The existing alignment guides (`aligning.ts`) still work: grid snapping wins when both apply, or the closer one wins; pick one and test it.
5. Tests: unit tests of the snap maths; e2e drag with snapping on and off; keyboard nudge by grid steps; a multi-selection snaps as one (its box's corner).

### P11. No "Put in the background" (Plan, Sonnet)

- [x] **49.**

The owner's decision (16 December 2026): "Put in the background" goes, because locking does the same job. A lock only a teacher can undo needs teacher roles, so it comes with Phase 3 (classes).

Plan:

1. Remove the "Put in the background" / "Take off the background" actions from the context bars, right-click menu, voice commands, command box, shortcuts dialog and hints.
2. Keep the `onBackground` field and its command for what still needs it: imported worksheets and templates (Track D and E) sit locked behind the page. Check each use; anything already on the background in a saved board loads as before, and can still be taken off through the background list (`BackgroundList.tsx`) if that list stays, or is shown as locked instead; pick the simpler and say which in the commit.
3. Replace the tests of the removed actions with tests that they are gone (not offered, voice says it isn't a command) and that worksheets and templates still sit behind the page.
4. Add a line to Phase 3 in `docs/roadmap.md`: "Teacher locks: a lock a student can't undo."

## Asked: waiting on the owner

- Nothing right now.
