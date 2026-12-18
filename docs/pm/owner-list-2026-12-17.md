# The owner's third list, 17 December 2026: bugs and changes

**Written:** 17 December 2026, by the third Claude session (https://claude.ai/code/session_01DrsTcgVg3kd89gcrtD5GRr), at the owner's request. Same method as [`owner-list-2026-12-16.md`](owner-list-2026-12-16.md): batches built by Sonnet subagents, items marked **Plan** carry a plan the builder follows, **Opus** waits for the Opus planner. Item numbers are the owner's (the owner's list skips from 24 to 35). Here they are written **T1** to **T50** so they don't clash with the first list.

## How each batch is built

The rules of the first list's "How each batch is built" apply unchanged: work on `redesign`, design tokens, hints in `src/ui/hints.ts`, settings schema bump with a migration test, board changes through commands and Yjs with `sync.test.ts` properties, keyboard, voice, command box, switch scanning and dwell all keep working, roadmap and teacher page updated when an item lands, prototype updated when the design changes. Tick the item here when it is pushed and CI is green. A builder never checks out a local branch named `redesign` (the main checkout uses it): it works on its own branch made from `origin/redesign` and pushes with `git push origin HEAD:redesign`.

## Answered or decided here

- **T14 (F6 as Alt+Tab):** not possible. The operating system keeps Alt+Tab (⌘Tab on a Mac) for switching windows and a web page never receives it. F6 stays, as browsers and desktop apps use it. Told to the owner, 17 December.
- **T23 (undo the "Close" text buttons):** the owner's sentence was cut off ("but do make sure the on iphone"). Read as: menus go back to the X icon button (accessible name and tooltip "Close"), and the X stays at the top right of its menu on every screen size, the iPhone included. Confirmed by the owner, 17 December: and in the glossary the X sits in the dialog's real top-right corner, on the title's line, never below other text.
- **T5 / T22:** T5's sentence was cut off ("and should"); T22 says what is wanted, so they are built together (confirmed by the owner, 17 December).
- **T9 name:** the Solve section and button become **"Step by step"** (the section) and **"Start step by step"** (the button): accurate for solving an equation and for simplifying an expression.

## Batches

### T-A. Context bars and layers (Sonnet)

- [x] **T1.** The key hint line is always below the context bar, menus and panels (z-order: hint under every floating UI). Context bars are always on top of the board's hint and tooltips' neighbors.
- [x] **T6.** The context bar (and every floating bar, menu and panel) consumes every pointer event over it: a double click on a bar button never reaches an object under it. Stop propagation on pointer down/up/click/dblclick at the bar's root; e2e: double-click a bar button over another object, that object doesn't start editing.
- [x] **T3.** In context bars, the toggle buttons (bold, italic, underline, show/hide and the like) sit together in one group on one line, keeping the fixed widths of item 7.
- [x] **T19.** While dragging a wire or connecting by clicks, the context bar is hidden; it comes back when the wire is done or cancelled.
- [x] **T44.** The System of Equations context bar no longer has "Add function" and "Delete function" (they stay in its edit menu).
- [x] **T17.** The frame's "Empty frame" is renamed **"Drop objects from frame"** with an icon that doesn't look like a download (for example objects leaving a box, outward arrows from a frame). Tooltip and accessible name match.
- [x] **T16.** Text size buttons look like Microsoft Word's: a capital A with a small ^ (bigger) and a slightly smaller A with a small ˅ (smaller). Accessible names stay "Bigger text" / "Smaller text"; drop the "A+"/"A−" text.
- [x] **T15.** The rotation handle sits closer to the object's top edge (about half its current distance, still 8 px clear of the resize handles).
- [x] **T47.** On a phone the context bar is never under the top bars: the space it may use starts below the top bar and command box (and ends above the dock). Keep item 61 (never over the object): try above, then below, then beside, then a scrolled bar.

### T-B. Wires and shown equations (Sonnet)

- [x] **T5, T22.** Connection points are small (like Godot's or Blender's node editors: a dot about 10 px across, with a hit area that still meets the target size), placed at the object's edge so they never cover the function's text. With Accessible sizes or Largest, they keep today's size.
- [x] **T7.** While dragging a wire, the wire is drawn from the start point to the pointer in real time.
- [x] **T38.** Moving (or resizing) an object with wires: the wires follow in real time, not after the drop.
- [x] **T20.** Moving a graph: its shown equations move with it in real time.
- [x] **T21.** Dragging a shown equation: it snaps while dragging (shows where it will land) instead of only on drop.
- [x] **T18.** A shown equation snapped to a graph's side sits against the graph; its connection point is on the outer side, not between the equation and the graph.

### T-C. Menus, panels and the board (Sonnet)

- [x] **T4.** At large text sizes, options menus (⋯), right-click menus and flyouts scroll when they don't fit, with every item reachable by mouse, touch, keyboard and switch. Fix it once in the shared menu/popover code.
- [x] **T10.** On small screens the glossary keeps its desktop layout: the word list on the left, the meaning on the right. The word list scrolls on its own, independently of the meaning.
- [x] **T23.** Menus and dialogs go back to the X icon button for closing (accessible name and tooltip "Close"), always at the top right of the menu, on every screen size. Do it in the shared component item 59 made.
- [x] **T24.** The list drawer and the details drawer are never open at once: opening one closes the other.
- [x] **T35.** Pages are listed as an ordered list, "1. Page name", "2. Other page", without "(Page 1)" in the name. Reading aloud says "Page 1, Page name".
- [x] **T8.** The zoom controls float on their own, without the shared container, in the same places. The zoom percentage button is the same width as the others: show the percentage in a smaller (still ≥14 px) font, or round it to fit the target, with the full value in its tooltip and name. _Polish (18 Dec): the button now shows the number without its % sign ("100", "25", "400"; "10×" from 1000%) at 14 px with padding; the % stays in its name and tooltip; prototype updated; e2e checks 100, 25 and 400 have 6 px or more each side._
- [x] **T41.** A multi-selection shows one box around all the selected objects (the group's bounds), as well as each object's own outline.
- [x] **T39.** With the grid on, graphs have an opaque background (the board color) so the board grid doesn't show through.
- [x] **T13.** Pen stroke grouping (P3) uses a smaller distance, about half today's, so strokes a little apart aren't grouped. Adjust its tests.
- [x] **T2.** The Add Object menu's Formula "read aloud" button gets a speaker icon (as the top bar's read-aloud), not a location pin. Tooltip and name say what it does.

### T-D. The calculator (Sonnet)

- [x] **T45.** The calculator's history shows typeset math (the same rendering as the input). Up and down arrows in its field go through earlier entries, and past the newest comes back to a blank field. Unit and e2e tests.

## Plans

### P15. Step by step: expressions, zoom and going back (Plan, Sonnet; T9, T11, T12)

- [x] **T9.** The owner's wish: step by step works on an expression with no equal sign (simplifying it), not only on equations, and the word "Solve" goes.
- [x] **T11.** "Show me the next step" never zooms or pans so that anything is cut off.
- [x] **T12.** Going back to earlier steps.

Plan:

1. **Name.** Rename the Solve section and its buttons (`src/ui/inspector/SolveSection.tsx`, `EquationEditor.tsx`, the context bar, `src/ui/shell/commands.ts`, voice, hints): the section is "Step by step", the start button "Start step by step". Voice and command box: keep "solve" as a phrase, add "step by step" and "simplify". Update every test and the teacher page wording.
2. **Expressions.** Find how `src/math/solving.ts` builds steps. An entry with no relation (no =, <, >, ≤, ≥) starts a simplify mode: its steps are the existing rewriting moves that apply to an expression (combine like terms with `likeTerms.ts`, distribute, arithmetic, powers), ending when nothing more applies; the check is that each step equals the previous one (evaluate at a few random values with `evaluate.ts`). Hints and the hint count work the same. If a move needs both sides, it is not offered. Unit tests for 2(x+3) − x, 3x + 4 − x + 1, (x²·x³).
3. **Zoom.** Find what moves the view on a new step (grep the step code for the camera/view or `zoomTo`/`fitTo`). Replace it with one shared "bring into view" function: if the object (with its steps) already fits in the visible board area (the board minus the top bar, dock, context bar, open drawers and the keyboard), do nothing; else pan just enough; zoom out only if it can't fit at the current zoom, never zoom in, and always keep the whole object in the visible area with a margin. Use it everywhere a feature moves the view. e2e: start step by step on a long equation, press next step 5 times, check the object's box stays within the visible area each time.
4. **Back.** A "Previous step" button beside "Next step" (and "Back to the start"), with voice ("previous step", "go back a step") and command box. It goes back through the steps shown; the hint count isn't reset. Undo still undoes as before. Unit and e2e tests.
5. Same in the System of Equations step by step.

### P16. One color button with a flyout (Plan, Sonnet; after T-A; T42, T36, T37)

- [x] **T42.** Where a context bar offers colors, it shows one palette button (showing the current color as its swatch) that opens a flyout with the color slots. Choosing closes it.
- [x] **T36.** In the flyout, clicking the chosen color opens P1's palette editor; clicking it a third time closes the editor.
- [x] **T37.** The sticky note's two same-looking buttons become clear: one "Note color" button (a note-shaped swatch) and the text color inside the text options group, each with its own icon and name. Better still if the note's text color follows the note color for contrast and only shows when changed.

Plan:

1. One `ColorButton` component used by every context bar that has colors (shapes, pen, text, geometry, note): a 44 px (target-size token) button, its icon a palette with a bar of the current color under it, name "Color: blue". It opens a popover anchored to it with the slots (the existing swatches, unchanged behavior and voice), Escape and outside click close it, focus returns to the button.
2. P1's behavior moves into the flyout: the chosen swatch clicked again opens the editor; clicked again closes the editor (toggle). Reset colors stays in the editor.
3. The tool dock keeps its own color row as it is now (only context bars change), unless the dock already uses the same component.
4. Sticky note: "Note color" (note-shaped icon) as a ColorButton with the six note colors; text color, if kept, sits in the text options with an "A with a color bar" icon. Names differ, icons differ.
5. Tests: update the color e2e (P1, S4, P9, item 17) for the extra click, and add one for the third-click close. Switch scanning and dwell reach every swatch.

### P17. Eye gaze and profiles (Plan, Sonnet; after T-A and T-C; T48, T49, T50)

- [x] **T48.** With the Eye gaze profile: the keyboard button doesn't cover the edit menu; the big math keyboard never pushes the other bars up (it overlays the board area at the bottom, and the dock and bars stay where they are or sit above it without overlapping); at the regular text size everything fits and is usable (the owner's screenshot shows the dock scrolling sideways, bars overlapping the top bar and the keyboard cut off). _Polish (18 Dec): the big keyboard is centred on the board beside an open drawer, never over it; while editing, the view pans with `bringIntoView` so the object, field and menu sit above the keyboard and the editor follows; the formula menu sits below the edited object's whole box and the Keyboard button avoids it; e2e (1920, 1366, iPad, drawers open and closed) checks the object clears every bar, the keyboard and the drawers._
- [x] **T49.** Turning the Eye gaze profile off removes its dashed outlines.
- [x] **T50.** Each profile choice, "No profile" included, remembers the settings last used with it: switching back to it restores them.

Plan:

1. **T49 first:** find what adds the dashed outlines (grep the eye gaze profile in `src/settings/profiles.ts` and the CSS data attributes) and make turning the profile off remove the attribute/setting. Unit and e2e.
2. **T50:** store per profile the settings it governs (`profileSettings: Record<profileId, Partial<Settings>>`), saved when the user changes a setting while that profile is on; choosing a profile applies its saved settings over its defaults. "No profile" saves what the user had before choosing any. Schema bump and migration test.
3. **T48 layout:** at Largest targets and each text size, on a 1920×1080, 1366×768 and iPad screen: the dock wraps into rows or a second column instead of scrolling sideways; the big keyboard takes at most about 45% of the height, scrolls inside itself, and the board's visible area ends above it; nothing floating overlaps the top bar; the keyboard button never covers an open menu (place it in the dock or keep it clear of the context bar's space). Screenshots of each case (scratchpad), checked against these rules, plus an e2e that checks no two floating bars overlap with Eye gaze on at the default text size.

### P18. Voice: highlighting and the recognizer (Plan, Sonnet; T43, T46)

- [x] **T43.** Highlighting words as they're read keeps up with the voice.
- [x] **T46.** Voice commands confuse "at", "add" and "and". The owner plans to add an AI dictation model later; for now, be ready for it.

Plan:

1. **T43:** find the read-aloud highlighter (grep `onboundary` / `SpeechSynthesisUtterance`). Use the `boundary` event's `charIndex` (and `charLength` where given) to move the highlight, instead of a timer; where a voice gives no boundary events, estimate from the rate and resync at each sentence (speak sentence by sentence). Unit test with a fake synthesizer that fires boundaries.
2. **T46 now:** in the command parser, at the start of a command, accept "at", "and", "ad", "had" as "add" when the rest is an object name ("and a graph" → "add a graph"), and only there. Unit tests for each confusion, and checks that "solve x and y" and "point at 3" are unchanged.
3. **T46 ready for a model:** put speech recognition behind one interface (`SpeechRecognizer`: start, stop, onResult with alternatives and confidence, onError) with the browser's Web Speech API as the one implementation, so a dictation model can be added as a second one without touching commands. Pass the recognizer's alternatives to the parser and take the first that parses as a command. Record in the roadmap's Decisions: "Voice: one recognizer interface, ready for a dictation model" (17 Dec 2026). No model or network service is added now.

## Opus: for the planner

- **T40. ModMath's features** (the owner's words): "The features of the online tool ModMath need to be included in our app, like typing in grid boxes to line everything up, it might be a feature to enable/disable, but this will need planning and design questions to properly implement it." For the Opus planner: plan it with the owner's design questions (grid math page or object, how it fits the board, keyboard and switch use, which ModMath features), as with the algebra tiles.
