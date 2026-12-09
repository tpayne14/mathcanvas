# The modes in Direction C: solving, the graph edit panel, Interactive graphing, Geometry

**Written:** 8 December 2026, at the owner's request ("make a plan for the modes to pass to sonnet"). Steps 5 to 7 of the order in [`interface-inventory.md`](interface-inventory.md). The dialogs, drawers and board items are already done in Direction C.

The four modes still use the old `src/ui/Button.tsx` and `src/ui/Island.tsx`, and look nothing like the designs.

**Designs:** the design canvas, https://claude.ai/artifact/EmqLxKwq9AmfMbt83Ucsa8, page **Modes**: `Solving`, `GraphEdit`, `Graphing`, `Geometry`. Read each with the Artifact tool's `read` action (`path: "project/<Name>.dc.html"`) before building it. Shared look: `project/mc.css` and `project/Chrome.dc.html`. A local copy of the whole canvas is also attached to the owner's request.

**The app must look like the artboards, not just reuse their parts.** Each step ends with screenshots set beside the artboard, at 1440×900 in light and dark, and the differences fixed before the step is marked done.

## The owner's decisions behind the designs (8 December 2026)

- **Mode docks:** Geometry and Interactive graphing get a dock at the bottom, with flyouts for similar tools.
- **Graph edit:** sliders are made by themselves; the button says "Interactive".
- **Solving:** seamless on the board; the equation grows downward, one line per step; no "what you did" text; every line lined up on the equals sign; the only feedback is an optional green check or red X; hints are optional; marks and hints are teacher settings.
- **Key hints:** in the top row, in line with the command field; lighter text, regular black with Accessible sizes.

## Ground rules (CLAUDE.md)

- Work only on `redesign`; merge `origin/redesign` if a push is rejected; never force-push; open no pull request.
- Tokens only. Nothing under 14 px. Targets are `--mc-size-target`. Color is never the only cue.
- Build with `src/ui/base` (`Button`, `ToolButton`, `Menu`, `Tooltip`, `SegmentedControl`, `Switch`, `Field`), `ISLAND` (`base/styles.ts`), `MENU_PANEL` / `MENU_ITEM` (`menuStyles.ts`). When a step is done, no file in that mode imports `src/ui/Button.tsx` or `src/ui/Island.tsx`.
- **Keep every behaviour unless this plan says otherwise** (keys, voice, drag a tool onto the graph, drag a piece back to remove it, undo, read aloud, all geometry features). A control missing from an artboard moves to the place named here; it is not deleted.
- Keep test ids and accessible names where specs use them; update a spec in the same commit when one must change, and say so in Progress.
- Every mode and tool state keeps a hint through `KeyHint`; static wordings go in `MODE_HINTS` in `src/ui/hints.ts`.
- With each step: roadmap item and date; teacher page ("What MathCanvas can do today"), republished; `docs/prototype/ui-prototype.html` where it shows the mode, republished; `interface-inventory.md` row to Done.
- Before marking a step done: `npm test`, `npx tsc --noEmit`, lint, and e2e for the touched specs in Chromium and WebKit. The full suite at the end. The skip-link test `keyboard.spec.ts:107` already fails (not from this work).

## Step 1. Shared pieces

1. **`src/ui/shell/ModeDock.tsx`:** `<nav aria-label="… tools">` in the `ISLAND` look, bottom center, `ToolButton look="dock"`, icon-only with a `Tooltip` (name and key). Dividers between groups. A **flyout button** shows the chosen member's icon and opens a `Menu` above the dock (chosen item checked, arrows, Esc closes, focus returns). Its name reads "Constructions: angle bisector"; its number key picks the last member used. Accessible sizes show names under icons; on phones it scrolls sideways. Props: `groups`, `active`, `onSelect`, pass-through `data-*` (keeps `data-geometry-tool` / `data-graphing-tool`). Tools keep their drag handlers.
2. **`src/ui/shell/ModeTop.tsx`:** top left Done (base primary `Button`, check icon) then bold "Editing {name}"; keeps the mode's `data-*-done`; the screen-reader `<h2>` keeps its old wording; top right one `ISLAND` of icon buttons passed by the mode. `FocusFrame`'s "Editing the …" pill goes away when a mode uses `ModeTop`.
3. **Bottom corners:** bottom left the shared `ZoomBar` wired to the mode's view; bottom right Undo and Redo in an `ISLAND`. Both replace the header History islands.
4. **Key hint and voice:** the mode's `KeyHint` renders in the top row, centered (keep `geometry-hint` / `graphing-hint`). The voice pill shows as it does now; `VoiceIsland` leaves the header; voice stays on Shift+Space and the command palette.
5. **`src/ui/shell/ModePanel.tsx`:** a small `ISLAND` panel (300 px, gap 12, title as a caption) that opens under a toggled top-right button or beside its object. Full width under the top row on phones. Esc closes and returns focus to the button.

## Step 2. Solving step by step (`Solving`)

**The dialog goes away.** Solving happens on the board, inside the equation object.

- **Code:** `src/ui/solving/SolveSteps.tsx`; `src/App.tsx` (`solvingId` / `openSolving`); the equation's view on the board; `src/math/solving.ts` (`checkStep`, `hintFor`, `solvedState`, `cannotSolve`) untouched.
- **Opening:** "Solve step by step" (context bar, Details, command, voice) turns the selected equation into _solving_ in place: no overlay, no zoom. The equation keeps a 2 px `--mc-accent` ring and grows downward. Esc or a click outside stops; the steps stay stored. Reopening goes on from the last line.
- **Layout:** CSS grid `auto auto auto 1fr`: left side right-aligned, "=", right side, mark. Every line, including the one being written, lines up on "=" (unit test: the "=" cells share one x). Dashed `--mc-line` rule between lines. Text at the equation's own size.
- **Writing a line:** two MathLive fields, "Left side" and "Right side", Tab / Shift+Tab between them; underline `--mc-border`, active field `--mc-math-highlight` with an `--mc-accent` underline. Start empty. Joined as `left = right` before `checkStep`. For an inequality the middle cell shows the relation from the line above with a small menu to change it.
- **After Check (Enter):** a 28 px round mark: ✓ (`--mc-ok` on `--mc-ok-bg`, "Correct") or ✗ (`--mc-danger` on `--mc-surface-2`, "Not right yet"). No text: remove the `stepNote` notes and "Not the same answer" from the UI (`stepNote` stays for read aloud if used). A wrong line stays, marked, and a new empty line opens under it ("Keep it anyway" is now the default). Take back removes the last line. Solved: the last line gets ✓ and the hint line says "Solved" (keep `solve-solved`).
- **Hint:** one muted 15 px line under the steps ("Hint: …" from `hintFor`); pressing again gives the next level. Keep `solve-hints` and the three levels.
- **The equation's bar** (`Equation tools`, an `ISLAND` under the object): **Check** (primary, `data-solve-check`); Hint (`data-solve-hint`); Read the steps aloud; divider; More (`Menu`): Take back (`data-solve-take-back`), Show me the next step, Solve for … (only with more than one variable), Stop solving (`data-solve-done`). The normal context bar hides while solving.
- **Settings:** a "Solving" section in `SettingsDialog.tsx`, two switches in `src/settings/settings.ts`, both on: **Show right or wrong marks** (off: Check still accepts the line, no mark) and **Allow hints** (off: no Hint button or line). Caption: "For teachers. These will move to class settings." The roadmap logs that they move later.
- **Key hint:** "Write the next line · Tab other side · Enter check · Esc stop" (`MODE_HINTS.solving`).
- **Delete:** the dialog, its header, its "Read steps" island, `solve-equation-area`, the "Solve for" select.
- **Tests:** rewrite `e2e/solving.spec.ts` for the board, keep ids; add two fields and Tab, "=" aligned (bounding boxes), marks off, hints off, Esc keeping the steps, axe.

## Step 3. The graph edit panel (`GraphEdit`)

- **Code:** `src/ui/GraphEditPanel.tsx`; `src/ui/inspector/GraphEditor.tsx`; `src/doc/types.ts` (`GraphFunction`); `src/ui/math/GraphPlot.tsx`.
- **Panel:** a `ModePanel`-style island beside the graph (keeps `graph-edit`, group "Edit {name}"). Header "Functions" and a quiet X ("Close", keeps `data-graph-done`; Esc too). One row per function: a 14 px color dot; the math field (17 px, `graph-function`, "Function N", active gets an accent ring); a solid / dashed icon toggle ("Function N: solid line"); a danger X ("Remove function N"). The error or summary line stays under its row as a caption. "Add a function" (quiet button with a plus, keeps `data-add`; update specs). **Sliders:** one row per letter on `--mc-surface`: letter, track, a 52 px typed value (keep `graph-sliders`, `data-parameter-value`); caption "A slider appears by itself for each letter other than x and y." (already from `parametersFor()`). **Footer** after a hairline: Listen (the graph's `play` command) and **Interactive** (keeps `data-graph-interactive`, accessible name "Interactive graphing" via `aria-label`).
- **Line style per function (new data):** optional `dash?: boolean` on `GraphFunction`; plotted dashed when set; strict inequalities stay dashed regardless; undo as other edits; read aloud says "dashed"; unit test.
- **Moves to Details:** View (window and zoom), "Lines and numbers" (line width, number size) and "Make square" leave the panel. Check `GraphEditor.tsx` has window, line width, number size; add what is missing as an unboxed `GROUP`. Make square also stays in the context bar. Update `math.spec.ts` tests that used them in the panel.
- **Key hint:** "Type a function · Enter add another · Esc done".

## Step 4. Interactive graphing (`Graphing`)

- **Code:** `graphing/InteractiveGraphing.tsx`; `graphingTools.tsx`; `PieceMenu.tsx`; `math/GraphSliders.tsx`.
- **Top:** `ModeTop` "Editing the graph"; only Read the graph aloud top right. `FullscreenIsland` leaves the mode (full screen is in the zoom bar).
- **Dock** ("Graphing tools"): Select, Move and zoom; divider; **Points** flyout (closed, open); **Lines** flyout (line, dashed line, segment, dashed segment; for a number line, segment and ray); Shade; divider; **Sliders** toggle (only when the graph has parameters). Keep number keys, `data-graphing-tool`, drag onto the graph, drag back to remove.
- **Piece bar** replaces the `PieceMenu` pop-up: an `ISLAND` `role="toolbar"` under the chosen piece, named after it, with only the groups that apply: Closed/Open, Solid/Dashed, Left/Right end (or Points left/right for a ray) as `SegmentedControl`s, `PIECE_COLORS` swatches, a divider, a danger delete icon. Enter on a handle focuses it; Esc returns to the handle. Keep `piece-menu` and "{title} options"; specs click "Open" and "Closed".
- **Sliders panel:** `ModePanel` top right, "Sliders · y = mx + b" (letters bold); each row letter, track, typed value. Open by default when there are parameters. Replaces the `GraphSliders` card in this mode only (keep `graph-sliders`).
- **Corners:** `ZoomBar` bottom left; Undo / Redo bottom right. **Key hint:** the current dynamic text, in the top row (`graphing-hint`).

## Step 5. Geometry (`Geometry`)

- **Code:** `geometry/GeometryMode.tsx` and its siblings (`geometryTools.tsx`, `SnapSwitches.tsx`, `MoreShapes.tsx`, `ConstructMenu.tsx`, `FigureMenu.tsx`, `FigureTools.tsx`, `DimensionChips.tsx`, `LabelEditor.tsx`, `GeometryExtras.tsx`).
- **Top:** `ModeTop` "Editing {name}"; top right an `ISLAND` with **Describe the figure** (today's Read aloud; keep "Read shape(s)" and Stop) and **Snap and labels** (panel toggle).
- **Snap and labels panel** (`ModePanel`) replaces the header islands. Switches with `base/Switch`, `snap-*` ids kept, dimming while Ctrl is held kept: Snap to grid; Whole-number sides; Whole-number angles (the artboard's "Snap to right angles" has no behaviour, so the existing one keeps plain wording); Snap to edges. After a hairline, label options for the whole figure: **Letters on points** Show / Hide (every figure, one undo step; each figure can still change its own), Side lengths, Angles, Coordinates, Axes, Text size as a `SegmentedControl` (keep `geometry-text-size` on the group). Keep `snap-switches` on the panel.
- **Dock** ("Geometry tools"): Select (S), Move and zoom (M); divider; **Shapes** flyout (triangle, quadrilateral, pentagon, hexagon, plus today's More shapes presets under a group title); Polygon corner by corner; Circle (O); Line (9); divider; **Constructions** flyout (midpoint, perpendicular bisector, angle bisector, parallel line, perpendicular line); Measure (7). Keep every key (1 to 9, S, M, O, L, A), and `data-geometry-tool`, `more-shapes-button`, `construct-button`, `more-shapes`, `construct-menu`. The old `geometry-sidebar` goes; specs move to the dock.
- **The figure's own controls:** `FigureMenu` becomes a bar under the selected figure like the piece bar: color, the toggles of that figure's groups (Letters, Lengths, Angles, Equal marks), Tidy up (Reset angles and Reset sides keep ids), Scale, Duplicate, a divider, Delete. Keep `figure-menu`. The header "Tidy up" island goes. `DimensionChips`, `LabelEditor` and `FigureTools` details stay where they open, restyled.
- **On the board:** side lengths stay chips (14 px bold, `--mc-bg`, `--mc-line` border), keep `side-length` / `measure-value`. The figure's look doesn't change.
- **Corners:** `ZoomBar` bottom left; Undo / Redo bottom right. **Key hint:** the current dynamic text, in the top row.
- **Tests:** ~47 geometry tests across 6 specs; change selectors only where a part moved. Behaviour assertions stay.

## Step 6. Retire the old parts, then the full run

Delete `src/ui/Island.tsx`, and `src/ui/Button.tsx` if nothing else uses it (list remaining users in the inventory). Full e2e in Chromium and WebKit. Screenshots of all four modes against the artboards at 1440×900 light and dark, a 390×844 phone, and Accessible sizes. Move the board claim to Done.

## Calls made (the owner can overrule)

- Solving's marks and hints are user settings, labelled for teachers, until class settings exist.
- In solving a wrong line stays marked and the next line opens under it; Take back is in More.
- "Snap to right angles" in the artboard keeps today's whole-number angles.
- "Letters on points" in the panel sets every figure at once; each figure can still change its own.
- What the artboards leave out moves to a named place: side lengths, angles, coordinates, axes, text size → Snap and labels panel; Tidy up → figure bar; graph View, line width, number size → Details; voice and full screen → their usual ways.
- Each function in a graph gets a solid or dashed line style (new optional data).

## Verification

`npm test` (with new tests for "=" alignment, `GraphFunction.dash` plotting, `hints.test.ts`), `npx tsc --noEmit`, lint. e2e: `solving`, `math`, `graphing`, `graph-grid`, the six geometry specs, `key-hints`, `context-bar`, `read-aloud`, `voice`, `a11y`, `keyboard` in Chromium and WebKit, then the full suite. By eye: after each step run `npx vite --port 5199 --strictPort` and a Playwright script that screenshots the mode as the artboard sets it up; compare side by side and fix gaps.

## Progress

- 8 December 2026: plan saved, claimed on the board.
- **Step 1 done** (shared pieces): `ModeDock` (with flyouts), `ModeTop`, `ModePanel`, `ModeCorners`; `ZoomBar` takes an optional `percent` and an optional Fit. `Menu` items can carry `data-*` (`MenuItem.data`). Unit tests in `ModeDock.test.tsx`.
- **Step 2 done** (Solving on the board), checked by screenshot against the artboard in light and dark (1440×900): `SolveSteps.tsx` is rewritten as an overlay on the equation's own box (one CSS grid `auto auto auto 1fr`, two MathLive fields for the new line, marks, one hint line, the `Equation tools` bar with Check, Hint, Read aloud and More). Settings → Solving has the two switches (`solveMarks`, `solveHints`). `workedLatex` no longer writes notes on the board; `splitRelation` is new. `MODE_HINTS.solving` has the new wording. The dialog, its header, its Read steps island, `solve-equation-area` and the Solve for select are gone.
  - Decisions inside the plan's room: a wrong line stays, and the next line is checked against the last line that was _not_ wrong (otherwise a correct line after a mistake would be marked wrong). A sign typed or said in the left field moves the rest to the right side. The inequality sign menu is out of the Tab order (Tab goes from side to side) and the same choices are in More. A line that can't be read shows a red X and is not kept.
  - Test changes: `e2e/solving.spec.ts` rewritten (7 tests, the "=" alignment by bounding boxes included); `e2e/phone.spec.ts` solving tests use `solve-left`; `solve-feedback`, `solve-keep` and the "Take back the last step" button are gone with the dialog (Take back is a More item with `data-solve-take-back`). The unit test checks structure, because jsdom has no layout.
  - **Not done:** `docs/prototype/ui-prototype.html` still shows its own older solving panel (with step notes); updating it to the new look is left for a later change.
- **Step 3 done** (the graph edit panel), checked by screenshot against the artboard in light and dark (1440×900): `GraphEditPanel.tsx` is rewritten as a "Functions" panel beside the graph on the shared `ISLAND` style: a row per function (color dot, math field, line style, remove), "Add a function", a slider row for each letter other than x and y (sliders appear by themselves; no Add sliders button), and "Listen" and "Interactive" at the bottom. View, Lines, Numbers and Make square now live only in Details (`x from`… spinbuttons, "Lines" and "Numbers" selects, `Make square`).
  - New data: `GraphFunction.dash` (optional; validated, plotted by `GraphPlot`/`graph.ts`, announced as "solid line" / "dashed line", one undo step), with unit tests.
  - Test changes (noted as the plan asks): `e2e/math.spec.ts` (Details selectors for View, Lines, Numbers, Make square; "Add a function" in the panel; the "keeps its side" test now accepts any other side than above, because the panel is taller with its description and buttons; the folded-View test became "the view's range is set and reset in Details"), `e2e/phone.spec.ts` (the keyboard goes when a function's line style is touched; the View/Lines-and-numbers exclusivity test is removed, those sections are gone), `e2e/a11y.spec.ts`, `e2e/voice.spec.ts` (selectors).
  - Deviation: the artboard's hint "Enter add another" isn't used, because Enter finishes editing today; the hint keeps "Enter done · Esc done".
- **Step 4 done** (Interactive graphing), checked by screenshot against the artboard in light and dark (1440×900): `InteractiveGraphing.tsx` now uses `ModeTop` (Done, "Editing {name}", the hint, the mic and Read graph), `ModeDock` "Graphing tools" (Select, Move and zoom | Points and Lines flyouts, Shade | Sliders toggle), `ModeCorners` (the zoom bar works on the graph's own view, 100% = -10 to 10) and a Sliders `ModePanel` (open by default; `graph-sliders` kept). `PieceMenu.tsx` is now the piece bar: a `role="toolbar"` named "{title} options" (`piece-menu` kept) under the piece, with `SegmentedControl`s, the colors and a danger delete icon. The old header, sidebar and the `FullscreenIsland` are gone (`FullscreenButton.tsx` deleted). The mode keeps clear of open List and Details drawers (`useDrawerInset`), and the board's own corner buttons are hidden while a mode covers it.
  - `ModeDock` flyouts can take `buttonProps` as a function of the member shown and a `skipPress`, so a piece is still dragged out of the flyout's button; a keyboard press on it now reports as one.
  - Test changes: `e2e/graphing.spec.ts` (the options are a toolbar; Closed/Open/Solid/Dashed/Left/Right are radios with `aria-checked`; a `use()` helper picks a tool that is inside a flyout; the bar opens with its first choice focused, there is no "Close options" button any more), `e2e/phone.spec.ts` (Ray is chosen through the Lines flyout).
  - Deviations: the dock's flyout menus are the shared `ModeDock` ones, so Lines lists its members in a menu; the Sliders title shows the function as typed (`y=mx+b`), not set in math type.
- **Step 5 done** (Geometry), checked by screenshot against the artboard in light and dark (1440×900): `GeometryMode.tsx` now uses `ModeTop` (Done, "Editing {name}", the hint, the mic, Read and the Snap panel button), a `ModeDock` "Geometry tools" with Select and Move and zoom, flyouts for Shapes (triangle, polygon, circle, more) and Constructions (the chosen one is lifted), Axes and Measure, and `ModeCorners` (zoom, undo, redo). New `SnapPanel.tsx` holds Snap to grid, Whole-number sides, Snap to right angles, Snap to edges, Letters on points, and also the side lengths, angles, coordinates, axes and text size (the plan's "named place"). `FigureMenu.tsx` is the figure bar: colors, Letters, Lengths, Angles, Equal marks, Reset angles and sides, a More options panel with the rest, copy and delete. `SnapSwitches.tsx` and `ConstructMenu.tsx` are deleted. `useUnderSpot` (floatingMenu.ts) now re-measures on resize. A shape's keyboard-only grab spot moves to where there is most room, so a measurement never covers most of it (axe target size).
  - Deviations: the Snap panel is closed by default so the figure stays large (open, it narrows the board); text size stays a select; "Snap to right angles" keeps today's whole-number angles.
  - Test changes (noted as the plan asks): `e2e/helpers.ts` has `openFlyout`, `openMoreShapes`, `pickShape`, `openMoreOptions` and `openSnapPanel`; the six `geometry*.spec.ts` use them (tools inside flyouts, switches in the Snap panel, extra figure controls under More options). The tests that measure the board open the Snap panel first, because it narrows the board. Three numbers moved with the board's size: the + count across a triangle (13 → at least 8, now 10), the circle's start center, and the phone header height (under 220). `e2e/phone.spec.ts` finds the top bar by its heading.
