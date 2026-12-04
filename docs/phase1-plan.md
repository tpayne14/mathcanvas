# Phase 1: the new interface (1.1 to 1.7)

**Written:** 4 December 2026. **Last updated:** 4 December 2026 (Steps 0 to 3 done). **Roadmap items:** 1.1 to 1.7. Like [`canvas-plan.md`](canvas-plan.md), each step leaves the branch working, and a "Done" note is added to it as it lands.

The owner decided on 4 December 2026 that the prototype testing (0.3) is good enough, so the rest of Phase 1 is built now, to the prototype ([`docs/prototype/ui-prototype.html`](prototype/ui-prototype.html), published at https://claude.ai/artifact/GGC7wwHPSYTxHm3QDhzZ3D) as it stands. Testing continues on the real app. 1.0 and 1.8 are done.

**Done when:** a student can write, graph, build a shape and solve a step without a separate screen (geometry zooms in place), axe passes, and screen readers have been checked.

## Ground rules

- Work on `redesign` only; never force-push, never open a PR unasked.
- Read `docs/pm/board.md` first; claim each step under "In progress" (date, session link) and push the claim; move it to "Done" with one line.
- One step at a time. Each ends with `npm run lint`, `format:check`, `typecheck`, `npm test` and `npm run test:e2e -- --trace off` passing, then commit, push, check CI.
- With each step: update the roadmap item and "Last updated", the teacher page (statuses, "We are here", "What MathCanvas can do today", both dates) and republish it; update and republish the prototype if the design deviates.
- Keep what works: every keyboard shortcut, voice command (`src/voice/boardCommands.ts`), screen-reader name and outline feature. A moved control keeps its accessible name where possible; a changed e2e selector is updated in the same commit. Never skip or delete a test to get green.
- Design rules: targets at least 44 px and 8 px apart, Compact ignored (`buttonSize` at least Standard), color never the only cue, nothing under 14 px, tokens only. Layers: dock 5, contextual bar 20, top bar 25, drawers 30, dialogs 40, messages 50.
- Ask the owner only for something students or teachers will see that the prototype, roadmap and design system don't settle.

## Code map (on `origin/redesign`, 4 December 2026)

- `src/App.tsx` holds the whole shell: floating islands (about L985 to L1110), the right `Sidebar` with `OutlinePanel` and `Inspector` (L1219 to L1271), three full-screen editors (L1273 to L1335: `InteractiveGraphing`, `GeometryMode`, `SolveSteps`), `covered` (L227), `phone` (L233), the F6 `REGIONS` list (L115) and the letter-shortcut handler (L396 to L433, `header` hard-coded at L402 and L426). When the shell moves, keep those ids or update both.
- Tools: `TOOL_INFO` / `TOOLS` in `src/ui/tools.tsx`; 16 tools with keys S, M, R, D, O, A, L, P, H, T, F, G, N, Y, B, E; `ToolIsland` in `src/ui/Toolbar.tsx` also has Add object.
- Style and details: `StyleBar` (`src/ui/StyleBar.tsx`, parts from `styleParts` in `src/doc/style.ts`) and `Inspector` with panels in `src/ui/inspector/`. The Inspector registers focus targets (`registerFirstField`, `registerNameField`, `registerLinkField`) that App uses; keep them working in the details drawer.
- Commands: `boardCommand` (`src/voice/commands.ts`), `runBoardCommand` and `findObjects` (`src/voice/boardCommands.ts`), `VOICE_COMMANDS`, `AddObjectDialog`'s `onAdd`. Typed and spoken commands are one code path.
- Placement: `controller.screenBounds(id)`, `boundsOf`, `toClient()`, `panelBeside`, `useBesideSpot`, `LinkIcon.tsx`'s rAF follow pattern; `GraphEditPanel` clamps against `[data-canvas-bar=top|bottom]`, so keep those attributes.
- Base components: `src/ui/base/` (Button, ToggleButton, ToolButton, ButtonGroup, SegmentedControl, Switch, Field, Menu, ContextMenu, Dialog, Drawer). New shell parts use them; migrating old panels isn't required.
- e2e: names to keep stable are the tool names (`openApp` waits for an enabled "Rectangle"), the "Tools" group, Add object, Menu, Zoom in/out, Undo, Redo, Keyboard shortcuts, Full screen (`data-testid=fullscreen`), the Pen style and Highlighter style groups, inspector field labels and the Outline listbox. `dragOnCanvas` uses `CANVAS_TOP = 140`: recompute it from the board's box when the bars move. `voice.spec.ts` L202 checks the bars don't overlap; `a11y.spec.ts` L211 measures the Tools group.

## Steps

**Step 0. Record the decision and the plan (docs only).** Decisions row, 0.3 Done, Phase 1 In progress, this file, the board, the teacher page.

### 1.1 The app shell

**Step 1. The top bar.** `src/ui/shell/TopBar.tsx`, a solid `<header data-canvas-bar="top">` at z 25, replacing the top islands. In order: menu button (the existing `MainMenu` items and save status), "MathCanvas", the board's name (the doc's title, else nothing), the command box button ("What do you want to do?", `/` hint; opens Add object until Step 3), the course workspace select (not rendered until Step 11), Read aloud (one button with a word, "Read selected" or "Read board"), Hold to talk (`data-testid=mic`), Full screen (`useFullscreen` / `FullscreenButton`, moved from the bottom right), List (toggles the outline drawer), Class (Step 12), Aa (a menu: Text size A− / A+, Button size, High contrast), and the Student/Teacher control (not rendered until Step 12). `ReadingStrip`, the file error alert and `VoiceStrip` stay below it.

**Step 2. The tool dock, zoom and drawers.**

- `src/ui/shell/ToolDock.tsx`: a left `nav aria-label="Tools"` with an inner `role="group" aria-label="Tools"`, built from `ToolButton`, icon above a word always (the `showToolNames` key stays so old saves load, but is ignored). Order: Select, Pen, Highlighter, Text, Formula (word may read "Math"; accessible name unchanged), then Move, Eraser, Rectangle, Oval, Diamond, Line, Arrow, Graph, Number line, Geometry, Table, then Add object.
- Undo/redo and a joined − / % (fit) / + zoom group at the bottom left; Keyboard shortcuts stays bottom right on wide screens.
- The right `Sidebar` is replaced by `Drawer`s: List holds `OutlinePanel`; the details (`Inspector`) open from the contextual bar's More, Details and from today's shortcut. `sidebarOpen` defaults to false in the new shell.
- Layouts by the prototype's breakpoints (compact is width at most 760 or height at most 520): portrait phone has a two-row top bar and a horizontally scrolling dock along the bottom; landscape phone has one slim row and an icon-only dock (names kept for screen readers, shown on hover and focus); compact hides the wordmark, board name and button words.
- Tests: update the helpers and specs for moved controls; add `e2e/shell.spec.ts` (each layout at 1280x800, 390x844 and 844x390; every control at least 44 px; no overlap between bar, dock and zoom; axe in light, dark and high contrast).

**Step 3. The command box.** `src/ui/shell/CommandBox.tsx`, a combobox dialog like the prototype's `#palette`. Opens with `/` outside a field, Ctrl/⌘+K and the top bar button; ↑/↓ choose, Enter runs, Esc closes and returns focus. Placeholder "Type or say it: graph y = 3x − 2, solve, add text…"; empty state "Nothing matches yet. Try “graph y = 3x − 2” or “solve”." `src/ui/shell/commands.ts` lists suggestions as `{label, kind, words, command}` where `command` is a `BoardCommand` or a shell action (settings, list, full screen, workspace, mode). Free text that matches nothing goes through `boardCommand([text])`; if it parses, that is the top row. Running a row calls `runBoardCommand` with the `BoardContext` App builds for voice (lifted out of the voice effect, L761 to L793, into a hook both use). Covers every tool; add equation, graph, text, table; "graph <expr>" (new graph, or adds to the selected graph); typed math such as `2x+5=13` (Add the equation, Solve step by step); read aloud, undo/redo, zoom, fit, full screen, settings, list; Aa options and workspace/mode once they exist. Results are announced through the existing live regions. Unit tests for matching; an e2e test for `/`, typing, choosing and running.

### 1.2 The contextual bar

**Step 4. The bar, placement and keyboard.** `src/ui/shell/ContextBar.tsx`, `role="toolbar"`, `aria-label="<type> tools"`, z 20. Centered above the selection's screen box, 10 px gap, clamped 8 px inside the board; flips below if no room, never covers the selection; pinned above the dock on portrait phones; hidden while the object is moved, resized, edited in place or the view animates; follows pan and zoom. One Tab stop right after its object, buttons `tabindex=-1`, ←/→ wrap, Home/End, Esc returns to the object; overflow scrolls sideways, buttons never shrink, a More `Menu` holds the rest. F6 still cycles regions. Delete shows a message with Undo for about 7 s, through the existing announcer.

**Step 5. Controls per type.** Everything today's `StyleBar` and `Inspector` offer moves into the bar:

- Text: Edit, Read aloud, Bigger, Smaller, B/I/U, Color, More. Equation: Edit, Solve step by step, Read aloud, Color terms, More. Graph: Edit function, Listen, Describe, More (Make square, …). Geometry: Edit shape (primary), Describe, More.
- Pen and highlighter: color and width. Shape, line, arrow: stroke, fill, line style, arrowheads. Table: Edit, add/remove row or column, text size. Number line: Edit, text size. Picture: Describe (alt text), Replace. Frame: Rename, Empty frame. Multiple selection: shared style controls, Align, Group/Frame, Delete.
- More, for every type: Duplicate, Delete, Lock, Link, Copy as picture, Bring forward/back, Details (opens the Inspector drawer).
- Then remove `StyleBar` from the shell; the `Inspector` stays as the details drawer (the screen-reader and keyboard path; the roadmap says the bar replaces it for sighted users).
- Tests: a unit test per type's action list; e2e selects each type, Tabs to the bar and runs one action.

### 1.3 Focus in place for geometry

**Step 6. Zoom and dim.** Edit shape, Enter, double-click or the command opens editing. A new `zoomToObject(id, {margin})` on the controller animates the view to fit (about 0.45 s, instant with Reduce motion, 32 px sides, 40 compact, room left for Done). A dim layer covers the rest, with pointer events off the other objects; a press on it exits. Done (primary, `--mc-size-target-key`) is pinned top-left at 12 px in every layout, with "Editing the <name> · Esc also goes back" beside it (hidden in compact). Esc or Done zooms back, focuses the object and says "Back to the board."

**Step 7. GeometryMode in place.** `GeometryMode` renders inside the object's on-screen box and follows the board's zoom. Its toolbars (`geometryTools.tsx`, `SnapSwitches.tsx`, `FigureMenu.tsx`) become the contextual bar's contents while focused, at the top next to Done. Remove the full-screen overlay mount; keep all logic and tests (a layout change, not a rewrite). The ten geometry e2e specs pass, with chrome selectors updated.

### 1.4 Graphing on the board

**Step 8. Drag on the board.** With a graph selected, its points, line handles and pieces drag on the board's `GraphPlot` (`src/math/plot.ts`, `src/ui/graphing/`), with the same edits `InteractiveGraphing` uses; handles are `role="slider"` with arrow keys, PageUp/PageDown, Home/End. One undo step per drag. Piece tools move to the graph's contextual bar. "Edit function" edits in place in the bar or in a field under the graph.

**Step 9. Small screens only.** `InteractiveGraphing` is used only in compact layouts, redone as focus in place (Step 6's zoom, dim and Done). On wide screens the overlay mount goes. `graphing.spec.ts` and `graph-grid.spec.ts` pass.

### 1.5 Solving on the board

**Step 10. Steps under the equation.** `SolveSteps` renders in the board's HTML layer under its equation, as a "Step by step" section with a left accent border and "Close the steps": each accepted step as math with a ✓ chip naming the move; a "Next step" math field with Check and Hint ("Hint 1 of 3"); feedback beside it with `role="status"`, an icon and words. Steps are saved with the equation as today. Controls stay at least 44 px on screen when zoomed out: on a compact screen, zoom to 100% around the equation when solving starts; otherwise keep their screen size with an inverse scale. No full-screen mode. `solving.spec.ts` passes.

### 1.6 Course workspaces, and Simple and Advanced

**Step 11.** Settings `workspace` (Elementary, Middle school, Algebra, Geometry, Precalculus/Calculus, Statistics, All tools) and `view` (Simple | Advanced), both persisted with a settings version bump. A workspace select in the top bar. The dock keeps the fixed group, then a label with the workspace name, then only that workspace's tools that exist today: Elementary: Number line, Table. Middle school: Number line, Graph, Table, Geometry. Algebra: Graph, Table, Number line. Geometry: Geometry, Shapes, Line. Precalculus/Calculus: Graph, Table. Statistics: Table. The prototype's placeholders (algebra tiles, fraction bars, spinner…) are left out. "All tools" is the default, so nobody loses a tool. Simple shows the bar's first group plus More; Advanced shows all. Every tool stays reachable from the command box and its shortcut in any workspace. Locking a workspace for a class is Phase 3.

### 1.7 Teacher and student modes

**Step 12.** Setting `mode` (student | teacher, default student, persisted); a Student/Teacher `SegmentedControl` at the right of the top bar. Student mode is the cleaner one: the Simple view by default, no teacher-only items. Teacher mode unlocks Advanced by default, shows board-authoring extras (frames, locking objects, links) and a "Class" button opening a drawer saying classes come in Phase 3. Both modes are announced; an e2e test covers switching.

### Finishing Phase 1

**Step 13. Checks.** Whole e2e suite in Chromium and WebKit; `e2e/a11y.spec.ts` covers the shell, the bar, focus in place, graph handles and the steps in each theme; a Phase 1 section in `docs/screen-reader-checklist.md` for the owner to run with NVDA and VoiceOver (on the board as not holding anything up); Phase 1 items Done in the roadmap and teacher page, republished; the prototype updated and republished where the build differs.

**Step 14. Ask the owner about the merge.** On the board's "Waiting on the owner": "Phase 1 is on `redesign`: open a PR to put it on the test link?" Notify per the playbook. Never open the PR unasked.

## Gaps the prototype leaves, and the calls made here

The owner can overrule any of them.

- **Bars for pen, shape, table, number line, picture, frame and multi-select:** today's style-bar and details controls, as words.
- **Planned tools:** not shown in workspaces until they exist.
- **Existing users:** "All tools" is the default workspace, so nothing disappears.
- **The Inspector** stays as a details drawer, for screen readers and keyboards.
- **Teacher mode** before Phase 3 only shows authoring extras and Advanced.

## Verification

- Each step: lint, format, typecheck, unit tests and e2e pass, CI green on the push.
- Manual check at 1280x800, 390x844 and 844x390 with screenshots at deviceScaleFactor 1: bar, dock and zoom placement; the contextual bar beside each type, never covering it; geometry focus (zoom, dim, Done top-left, Esc back); a graph point dragged on the board; two steps solved under an equation with controls at least 44 px on a phone.
- Keyboard-only run: Tab to an object, Tab to its bar, ←/→, Enter, Esc; `/` command box; F6 regions.
- The prototype's "Things to try" work in the real app: solve 2x + 5 = 13 on the board, drag a graph dot, Edit shape and drag a corner, `/` then "graph y = 3x − 2", keyboard-only, switch to Teacher.

## Progress

- **Step 0:** done 4 December 2026 (this plan, the decision, the board and the teacher page).
- **Step 1:** done 4 December 2026. `src/ui/shell/TopBar.tsx` and `AaMenu.tsx`: a solid `<header data-canvas-bar="top">` above the board with the menu, wordmark, command box button (opens Add object until Step 3), Read aloud and Stop, Hold to talk (`VoiceButton`), Full screen, List and Aa. The board's name shows once boards have one (there's no title in the document yet). The tools and style bar still float over the board until Step 2, in `[data-canvas-bar=tools]` (the graph panel clamps against it, and the letter shortcuts and F6 also look in `[data-floating-bar]`). The main menu, mic and bar controls use the base Button, so they're 44 px at every Button size. Aa has no Compact choice. List toggles today's sidebar until Step 2 makes it a drawer. Read aloud keeps its separate Stop button so its names and tests survive.
- **Step 2:** done 4 December 2026. `ToolDock.tsx` (a left `nav` "Tools" with the group inside; every tool's icon above its word, in the prototype's order; the old "show tool names" setting is kept in saves but ignored), `ZoomBar.tsx` (zoom, Fit all, Undo, Redo as base buttons, bottom left), and the old sidebar replaced by two base `Drawer`s over the board's right edge: **List** (the outline) and **Details** (the Inspector). The settings `listOpen` and `detailsOpen` are saved and start closed (a drawer saved open doesn't steal focus on load). With both open they share the height. On a phone only one is open, covering the board. Layouts: wide, a column of icon above word; portrait phone (width 760 or less), a scrolling row along the bottom and a top bar of icons that wraps to two rows; landscape phone (height 520 or less), an icon-only column, names kept and shown on hover. Calls made: the top bar has a **Details** button beside List until the contextual bar's More, Details exists (Step 5); the Formula tool's word stays "Formula" (its accessible name, unchanged); the floating tools overlay keeps only the style bar until Step 5, and the graph panel clamps against it and against open drawers; the context menu now sits on the dialog layer so a drawer doesn't hide it. e2e: `openApp` opens both drawers (`openDrawers`), since most specs work in them; `openShell` opens as a new visitor sees it; `e2e/shell.spec.ts` covers the three layouts, 44 px, overlaps, the drawers, Aa and axe in three themes.
- **Step 3:** done 4 December 2026. `src/ui/shell/CommandBox.tsx` (a base Dialog holding a combobox and a listbox; arrows choose with focus staying in the box, Enter runs, Escape closes and gives focus back), `commands.ts` (the suggestions as `{label, kind, words, run}` and the matching, with unit tests) and `runTypedCommand` in `src/voice/voice.ts`: a typed command goes through `boardCommand` and the registered `runBoardCommand` runner, and shows in the voice strip and is announced exactly as a spoken one, so one code path serves both (no new `BoardContext` hook was needed, since the runner is already registered for voice). Rows: every tool, add equation, graph, text, table, geometry and shapes, solve, edit, square, play, read, undo and redo, delete, select all, zoom, list, details, full screen, text bigger and smaller, high contrast, settings, help. Typed math offers "Add the equation …" and "Solve … step by step"; "graph y = 3x − 2" is a `plot` command (a new graph, or a function added to the selected one); text that reads as a voice command is offered as "Run “…”". Calls made: **`/` opens it outside a field** (a single-character shortcut, so it goes off with the letter shortcuts in Settings; the top bar button always works); **Ctrl/⌘+K opens it everywhere except on the canvas and the outline**, where it stays "link the selection" (the plan said it should open the box, but that would take a shortcut the app already has: the owner can overrule); workspace and mode rows come with Steps 11 and 12. e2e: `e2e/command-box.spec.ts`.
- **Step 4:** done 4 December 2026. `src/ui/shell/ContextBar.tsx` and `contextBarPlacement.ts`: a `role="toolbar"` named "<Type> tools" on the contextual layer (z 20), centred above the selection with a 10 px gap, kept 8 px inside the board, below the object when there's no room above, and at the board's bottom edge on a portrait phone. It follows the object frame by frame (pan, zoom, animation) and is hidden during a press on the board (a drag or resize) and while the object is edited in place. Keyboard: one Tab stop after the board, ←/→ wrap, Home/End, Esc back to the board. Contents for now: Edit (equation, graph, geometry), Read aloud, Delete, and More (Duplicate, Lock/Unlock, Details); Step 5 adds the per-type controls and moves the style bar here. The canvas controller gained `runAction(action)`, which does what the right-click menu does (one undo step, locked objects left alone). Calls made: Delete announces "Deleted … Press Ctrl + Z to undo" and the Undo button is on the board; a timed Undo toast waits for a toast component. e2e: `e2e/context-bar.spec.ts`.
- **Step 5:** done 4 December 2026, with the gaps below. The old floating style bar is gone from the shell: its controls (color, fill, line width, bold/italic/underline) are now the first part of the contextual bar, for the selection or, with a drawing tool in hand, at the top middle of the board. The bar's own actions by type: equation, Solve step by step; graph, Listen and Make square (not on a number line); geometry, Edit shape; every selection, Read aloud, Delete and More (Duplicate, Lock or Unlock, Link where the object can have one, Copy as picture, the four layer orders, Details). Calls made: the bar clears the rotation handle above the object (104 px) and the corner handles below it (34 px), wraps inside the board's visible area (open drawers take the right of it) and steps aside while Shift is held, so it never covers what you're adding; the style controls are 44 px at Standard and 8 px apart (the shared old `Button` still follows `--mc-target`, since the geometry panels were laid out for it). **Not in the bar yet, still in the Details drawer:** text Bigger and Smaller, graph Describe and Edit function, table row and column controls, picture Describe and Replace, frame Rename and Empty, and Align and Group for several objects. They are named in the roadmap as 1.2 follow-ups. e2e: `e2e/context-bar.spec.ts`.
  A known limit of any floating bar: it can sit over a neighbouring object (a click there lands on the bar); Escape or a click on empty board clears the selection and the bar. Moving the bar clear of other objects is a possible refinement.
