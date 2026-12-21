# Menu redesign plan (Track Q, roadmap 2.28)

The owner's picks of 20 December 2026, from the menu audit (https://claude.ai/artifact/ALM2CFE64QDvtnM2tGvBrU, screenshots of every menu as it was). This plan is written by the Opus session that ran the audit. Each step is built by a Sonnet session, one step per session, and pushed to `redesign`. Written: 20 December 2026.

## Rules for every step

- **Start:** in your own worktree, `git fetch origin redesign && git checkout -b <step> origin/redesign`, then `npm ci --no-audit --no-fund`. Read `CLAUDE.md`, `docs/design-system.md` and this whole plan first.
- **Build from the base components** in `src/ui/base/` (Button, ToggleButton, Menu, ContextMenu, Dialog, Drawer, SegmentedControl, Switch, Tooltip, CloseButton, Field) and the tokens. Use no literal colors or sizes, no native `<select>` or checkbox, and no text under 14 px. Targets are at least `--mc-size-target` and spaced by `--mc-size-gap`; color is never the only cue. A menu moves with the arrow keys, Escape closes it and returns focus to its button, and it never covers the thing it acts on when there's room elsewhere (`src/ui/floatingMenu.ts`, `src/ui/panelPlacement.ts`).
- **Every action stays reachable** by keyboard, switch scanning (`src/access/`, `e2e/switch-scanning*.spec.ts`), dwell, voice and the command box. A voice or command-box command that opened something old opens its replacement. A new mode or editor adds its key hint to `src/ui/hints.ts`.
- **Words:** "board", not "canvas". Plain words, sentence case. A control says what happens.
- **Tests:** update every e2e test and helper (`e2e/helpers.ts`) that used the old UI, so it checks the same behavior through the new one. Never delete coverage, and never skip or quarantine a test. Add tests for the new behavior, including an axe check (`expectAccessible`) in light, dark and high contrast, at Compact and at Largest button size.
- **Checks before each push:** `npm run lint`, `npm run format:check`, `npm run typecheck`, `npx vitest run`, and the Playwright specs the step touches (listed per step, plus every spec your grep finds), on a port of your own: `PW_PORT=<43xx> npx playwright test <specs> --trace off`. Don't run the whole e2e suite (CI does).
- **Git:** small commits ending with the attribution lines you are given. `git push origin HEAD:redesign`. If a push is rejected, `git fetch origin redesign && git merge --no-edit origin/redesign`, resolve the conflicts keeping both sides' intent, re-run the checks, and push again. Never force-push.
- **Docs:** update `docs/design-system.md` (section 9, Components) when a step adds or changes a shared pattern. Don't edit `docs/pm/board.md`, `docs/roadmap.md`, the teacher page or the prototype: the coordinating session does those.
- **Report** at the end: what changed (files), commits, the tests run with results, and anything left undone or decided differently, with the reason.

## Steps

Steps Q0 to Q3 were simple enough to hand to Sonnet with a brief and no written plan:

- **Q0.** The six audit bugs: Add object showing two choices, the rotation handle and a stray "0" in the editors, the faint editor hint, Flip on a graph, More options clipping, the Constructions tooltip.
- **Q1.** Table edit bar: Row ▾ and Column ▾ menus.
- **Q2.** One compact Print dialog.
- **Q3.** Geometry panels: Snap and labels with switches and segmented controls only, More shapes as picture tiles in three tabs, an icon for each construction.
- **Q11.** The Glossary's word list as a plain list with the chosen word highlighted, opening on the first word (the owner, 20 December 2026).

Steps Q4 to Q10 are planned below. Order: Q4, Q5, Q8 and Q10 can run side by side. Q6 and Q7 come after Q5, and Q9 after Q6.

---

### Q4. The geometry shape bar: one short bar with three menus

**Files:** `src/ui/geometry/FigureMenu.tsx` (rewrite) and where `GeometryMode.tsx` renders it (around `<FigureMenu`), `src/ui/geometry/GeometryExtras.tsx` and the sections passed as `children` (MeasuresSection, HandMarksSection, TriangleSection, CompareSection, TransformSection, CornersSection).

**Today:** a bar with six color swatches, the toggles Letters / Lengths / Angles / Equal marks, plain-text Reset angles and Reset sides, ···, Duplicate and Delete. It wraps onto two rows. ··· opens a "More options" panel over the shape that repeats Lengths / Angles / Letters / Equal marks as None / All / Unknown, and holds Fill, Line, the circle and segment options, Snap to whole sides, Kept as and Free this shape, Scale by, and the `children` sections.

**Build:**

1. **The bar, one row that never wraps:** **Color** · divider · **Show ▾** · **Style ▾** · **Reset ▾** · divider · **Exact…** · **Duplicate** · **Delete**.
   - **Color:** one button showing the current color's swatch, whose name is "Color: blue". It opens a small menu of the `PIECE_COLORS` swatches, each named, with a check on the current one. Reuse `src/ui/shell/ColorButton.tsx` if it fits, without its slot editor; otherwise build the same look.
   - **Show ▾, Style ▾, Reset ▾:** worded buttons with a chevron, each opening a base `Menu` beside the bar, on the side away from the shape (above the bar when the bar is under the shape). Their items are checkable (`menuitemcheckbox`, with a check mark) or one-of choices (`menuitemradio`). Choosing an item applies it at once (one undo step, the same `onMarks`, `onChange`, `onCircle` and `onSegment` calls as today) and keeps the menu open, so several can be changed in a row. Escape or a press outside closes it.
2. **Show ▾**, only the items that fit what is selected (several selected: only what they share, checked when all have it, as today):
   - Polygons: Letters, Side lengths, Angles, Equal marks, The angle sum (from MeasuresSection's angle-sum toggle). A divider, then "Lengths as unknown (?)" and "Angles as unknown (?)": checking one sets that mark to `"unknown"`, and unchecking it sets it back to `"all"`. Side lengths or Angles unchecked is `"none"`. Then, for one triangle, the `TRIANGLE_EXTRAS` (heights, medians and so on, as in TriangleSection) as checkable items, under a group label.
   - Circles: Center, Letter, then each of `CIRCLE_MEASURES` (Radius, Diameter and the rest) as a checkable item.
   - Segments: Letters, Points on the board. Bisectors: "The two angles" (today's "Show the two angles").
   - Use group labels in the menu (`--mc-text-sm`, muted, bold) where there is more than one group.
3. **Style ▾:** Fill (None / Filled, as radio items) for shapes with an inside; Line (Solid / Dashed) for anything with a line; Units, the length unit from MeasuresSection's unit control, as radio items.
4. **Reset ▾,** for polygons: "Reset angles (R)", "Reset sides (E)", "Snap to whole sides (W)", keeping today's keys. When the shape is kept as something, "Free this shape" follows, with the kept-as name in its label ("Free this shape (now kept a square)"). For a circle or segment with nothing to reset, the Reset button isn't shown.
5. **Exact…:** opens a **side panel** (the `ModePanel` look, docked on the right where Snap and labels opens; Snap and labels closes when it opens and the other way round), titled with the shape's name ("Triangle ABC") and a Close X. It holds the parts that need typing, in this order, each a labeled section: **Measures** (radius and the measures in MeasuresSection, without the angle-sum toggle and unit, which moved), **Scale** (the Scale by field, its error and Scale), **Turn, flip and slide** (TransformSection), **Corners** (CornersSection), **Marks by hand** (HandMarksSection), **Compare** (CompareSection, when two are selected). Sections that don't apply are left out. It never covers the shape: the figure moves over as it does for Snap and labels.
6. **Delete:** the danger icon button, as today. **Duplicate:** a quiet icon button, as today.
7. **Remove** the More options panel, the `more` state and its placement code, and the duplicated None / All / Unknown groups. Keep the voice and keyboard routes that reached them: grep `src/voice` and the geometry hints, and point "more options" by voice at Exact… when it was used for those.
8. The bar opens with its first button focused, as today. Its name stays `"<Shape> options"` and the testid `figure-menu` stays. New testids: `figure-color`, `figure-show`, `figure-style`, `figure-reset`, `figure-exact`, and `figure-exact-panel` for the panel.
9. Update `src/ui/hints.ts` if the Geometry hint mentions More options.

**Tests:** `e2e/geometry*.spec.ts`, `e2e/context-bars.spec.ts`, `e2e/floating-first-paint.spec.ts`, `e2e/a11y.spec.ts`, `e2e/dwell.spec.ts` and the switch-scanning specs. The `openMoreOptions` helper in `e2e/helpers.ts` becomes `openShapeMenu(menu, "Show" | "Style" | "Reset")` and `openExact(menu)`; update every caller. New checks:

- the bar is one row (its height is under 1.5 times the target size) at Compact, Accessible and Largest on a 1366 × 820 window;
- no menu or panel covers the selected shape's box;
- each Show item toggles its mark and is said aloud;
- unknown lengths shows "?";
- Exact… holds Scale, Turn and Corners, and Escape returns focus to Exact….

**Design system:** add "A worded menu button (Name ▾)" and "Side panel in a mode" to section 9 if they aren't there.

---

### Q5. One Board panel: List and Details as two tabs

**Files:** `src/App.tsx` (the two `<Drawer>`s around the `list-drawer` and `details-drawer` ids, `setDrawer`, `listOpen`, `detailsOpen` and the phone drawers), `src/ui/shell/TopCorners.tsx` (the List and Details buttons), `src/ui/shell/AaMenu.tsx` (List and Details on a portrait phone), `src/ui/base/Drawer.tsx`, `src/ui/OutlinePanel.tsx`, `src/settings/settings.ts` (`listOpen`, `detailsOpen` and the test-only `e2eBothDrawers`), and voice and command-box commands that open the list or the details.

**Today:** two drawers at full height, 384 px, each with its own top-bar button, never both open. The List has a title row, the page row (`PagesPanel`), Find with a Board order / A–Z segmented control, then the rows, and a footer key hint. Opening a drawer pushes the board's corner bars over.

**Build:**

1. **One panel, "Board",** opened and closed by **one** top-bar button. It replaces both the List and the Details buttons, with the `PanelRight` icon, the name "Board panel" and the tooltip "Board panel: list and details (Ctrl + Shift + L)". Keep any shortcut that opened either drawer; each opens the panel on its tab.
2. **It floats:** `--mc-radius-lg`, `--mc-shadow` (a solid edge in high contrast), 8 px from the right edge and under the top bar, a width of `min(22rem, 100vw − 16px)`, and as tall as its content up to the space between the top bar and the bottom bars. It **overlays** the board and does not push the corner bars or change the board's size, so remove the `pe-[24.5rem]` push in `App.tsx` and its `cornersBesideDock` reasoning. On a portrait phone it stays the bottom sheet it is today (`PHONE_DRAWER`).
3. **Header:** title "Board" (`--mc-text-lg`, bold), then the tabs as a tablist, **List · N** (N = the number of things on this page) and **Details**, then the quiet Close X. The tabs are real `role="tab"` controls with arrow-key movement, at least the target size.
4. **List tab:** a Find field (full width) and one icon button **Sort** (the `ArrowDownUp` icon) that opens a menu with "Board order" and "A to Z" as radio items. Then the rows, as `OutlinePanel` renders them today (the listbox, its keys and its names stay). Changes:
   - The selected row shows two quiet icon buttons at its end: **Show on board** (`LocateFixed`) and **More** (`MoreHorizontal`, opening the same menu as the context bar's ···; after Q8 it is that shared menu). They are reachable by Tab from the row and by switch scanning. Arrow keys keep moving between rows.
   - A row shows a lock icon when the object is locked, and a link icon when it has a link or a connection. The icons have names for screen readers.
   - Remove the footer key hint ("Arrows move · Enter edit · Del delete"). Put its words in the List's key hint in `src/ui/hints.ts`, shown while focus is in the list.
   - Remove `PagesPanel` from the list. Page controls move in Q7; until Q7 lands, keep the existing `PageBar` at the bottom left working. The background list (`BackgroundList`) stays, under Find.
   - Enter on a row (and double-click) switches to the **Details** tab for that object with focus on its first field (today Enter focused the first field in the other drawer).
5. **Details tab:** the `Inspector` as it is (Q6 redesigns its contents). Above it, a header row: a quiet **Back to list** arrow button, the object's type icon and its name. Nothing selected: the empty message, reworded to "Choose something on the board or in the list to see its details."
6. **State:** one setting, `boardPanel: { open: boolean; tab: "list" | "details" }`, replacing `listOpen` and `detailsOpen`, with a settings migration (bump the version, as earlier migrations did): either one open becomes `open: true` on that tab. `e2eBothDrawers` goes away. Update `openDrawers`, `openList`, `openDetails` in `e2e/helpers.ts` to open the panel on the tab (keep the names, so the ~200 callers don't change). Watch for tests that relied on both drawers being open at once (`e2eBothDrawers`) and give them the tab switch they need.
7. **Focus:** opening moves focus to the tab's content (the list's selected row, or Details' first field) unless the "quiet drawers" setting says otherwise (`quietDrawers` in `App.tsx`). Closing returns focus to the Board panel button. Escape inside closes it, unless a field is being edited.
8. **Voice and command box:** "show the list", "open details", "hide the list" and the like keep working, mapped to the panel and its tab. Grep `src/voice` and the command list for "list" and "details".

**Tests:** `e2e/shell.spec.ts`, `e2e/board.spec.ts`, `e2e/pages.spec.ts`, `e2e/phone.spec.ts`, `e2e/switch-scanning.spec.ts`, `e2e/switch-scanning-board.spec.ts`, `e2e/dwell.spec.ts`, `e2e/a11y.spec.ts`, `e2e/key-hints.spec.ts`, `e2e/persistence.spec.ts`, `e2e/profiles.spec.ts`, `e2e/eye-gaze-layout.spec.ts`, `e2e/fullscreen.spec.ts`, and every spec your grep for `List`, `Details`, `list-drawer`, `details-drawer`, `outline-region` and `details-region` finds. Keep the `outline-region` and `details-region` ids. New checks:

- one top-bar button opens and closes the panel;
- the tabs switch with the arrow keys;
- Enter on a row opens its Details;
- Back returns to the list with the row still focused;
- the board isn't resized when the panel opens (the board element's width is unchanged);
- the settings migration (a unit test).

**Design system:** in section 9, replace "Dialog and drawer" with the floating panel's rules, and add "Tabs".

---

### Q6. Details: the same sections in the same order for every object (after Q5)

**Files:** `src/ui/Inspector.tsx`, `src/ui/inspector/*` (every `*Details.tsx`, `EquationEditor`, `GraphEditor`, `PiecesEditor`, `SolveSection`, `BrailleSection`, `GraphSound`), `src/ui/inspector/sections.ts`, `src/ui/fields.tsx` (`SelectField`), `src/ui/glossary/GlossaryText.tsx` (the words as buttons).

**Today:** Name is first for a graph, in the middle for text, and last for an equation. Headings come in four styles. Color and text size are native selects, and "Say each point aloud" is a native checkbox. Table repeats the whole table as a grid of boxes. "Show LaTeX and MathJSON" is a large boxed disclosure. X, Y, width and rotation are always open. "Show on canvas" and "Put in a new frame" appear for some objects only.

**Build:**

1. **One layout for every object.** The Details header (from Q5) shows the type icon and the **name, editable in place**: a text field styled as a heading, labeled "Name", with the hint "What a screen reader calls this." It replaces the separate Name field and keeps `registerNameField`.
2. **Sections, always in this order,** each a collapsible section (a new base component, `Section`, in `src/ui/base/`: a button header the full width of the panel, with the title at 16 px bold in `fg`, a chevron and `aria-expanded`, a hairline above, and its open or closed state remembered per section name in settings). Sections that don't apply are left out, never moved.
   1. **The object's own content,** titled with the type's word ("Equation", "Graph", "Table", "Text", "Note", "Picture", "Calculator", "Geometry", "X-box", "System", "Frame" and so on). Open by default. It holds what each `*Details` / `*Editor` shows today, minus what moved below. Its main action is a primary button: "Solve step by step", "Edit table", "Open geometry", "Move points" (interactive graphing), "Edit" for text.
   2. **Look:** open by default. Color as swatches (the same colors the context bar's Color offers, with a check on the current one), text size as a SegmentedControl **A− | size | A+**, and the note color, line width and dash, and fill where the object has them. No native select is left.
   3. **Words:** the glossary words, as chips (`--mc-radius-full`, muted edge, not outline buttons). Closed by default.
   4. **Listen and read:** graph sound (GraphSound, whose checkbox becomes a Switch), read aloud, braille (BrailleSection), and "LaTeX and MathJSON" as a plain row with a Copy button (not a boxed disclosure). Closed by default.
   5. **Links:** the web link field (LinkDetails), connections, and "Linked to this graph". Closed by default.
   6. **Position:** the shape kind (a SegmentedControl, not a select), X and Y, width and height, rotation, Show on board, and Put in a new frame. Closed by default.
3. **Table:** drop the grid copy of the cells ("Cells (the first row holds the headings)"). The content section keeps Edit table (primary), Rows and Columns (number fields side by side), and Swap rows and columns. Text size moves to Look.
4. **Several selected:** the header says "3 things", with a list of their names and the actions Show on board, Put in a new frame and Delete them (danger), the same for every mix.
5. **Words:** "Show on canvas" becomes "Show on board"; grep and fix every "canvas" in user-visible Inspector text.
6. **Delete** isn't in Details for a single object (the context bar and Delete key do it); remove the calculator's stray Delete button.
7. `src/ui/fields.tsx`: after this step no Inspector code uses `SelectField`. Leave `SelectField` for Settings if Settings still uses it.

**Tests:** grep e2e for the labels you move (Name, Text size, Size and place, Show LaTeX, Cells, Show on canvas, Color of function, Say each point aloud) and update the callers. Many tests type into the Name field or the X / Y fields: give them a helper `openDetailsSection(page, "Position")`. Specs: `e2e/math.spec.ts`, `e2e/graphing.spec.ts`, `e2e/table-editor.spec.ts`, `e2e/braille.spec.ts`, `e2e/sound.spec.ts`, `e2e/glossary.spec.ts`, `e2e/frames.spec.ts`, `e2e/links.spec.ts`, `e2e/calculator.spec.ts`, `e2e/sticky-notes.spec.ts`, `e2e/pictures.spec.ts`, `e2e/a11y.spec.ts`, `e2e/switch-scanning-board.spec.ts`, plus your grep. New checks:

- for each object kind, the sections appear in the order above (a unit test over the section list is enough);
- open and closed state is remembered;
- no native `<select>` or `type="checkbox"` remains in `src/ui/Inspector.tsx` or `src/ui/inspector/` (a unit test that greps the files).

---

### Q7. A small page bar beside undo and redo (after Q5)

**Files:** `src/ui/PageControls.tsx` (`PageBar`, `PagesPanel`, `RenamePageHost`), `src/App.tsx` (where `PageBar` and the undo and redo island render), `src/ui/shell/ZoomBar.tsx` if the zoom island shares layout code.

**Build:**

1. The page bar moves from the bottom left (beside zoom) to the bottom right, in the **same island as undo and redo**, above them, the way that island is laid out today.
2. It holds ‹ **Page 2 of 3** › and **+ New page**. ‹ and › show only when there is more than one page, and + is always there. **Page 2 of 3** is a worded button that opens a menu: every page by number and name (the current one checked), choosing one goes to it, then a divider, then "Rename this page…", "Move this page earlier", "Move this page later", "Use a template…" (Teacher mode, as today), "Delete this page…". Items that can't be used are left out, not disabled (no "Move earlier" on page 1).
3. Remove `PagesPanel` everywhere (Q5 already took it out of the list). Every keyboard (Alt + Page Up and Down), voice ("go to page 3", "new page", "rename this page") and command-box route still works.
4. The bar never covers the dock: check at 1366 × 820 and on a phone, at every button size and at 200% text.

**Tests:** `e2e/pages.spec.ts`, `e2e/background.spec.ts`, `e2e/print.spec.ts`, `e2e/phone.spec.ts`, `e2e/eye-gaze-layout.spec.ts`, `e2e/a11y.spec.ts`, the switch-scanning specs, and your grep for "Page 1 of", "Next page", "Name this page" and "Move this page".

---

### Q8. One menu for ··· and right-click, with a tile row for the common actions

**Files:** `src/ui/shell/ContextBar.tsx` (its More menu items around "Bring to front", and `run(...)`), `src/canvas/svg/SvgCanvas.tsx` (`menuItems()` and the right-click handler), `src/ui/base/ContextMenu.tsx`, `src/ui/base/Menu.tsx`, and `src/App.tsx` if the right-click menu is rendered there.

**Today:** the context bar's ··· menu has icons and nine groups, six of them with one item each. Right-click opens a different, older menu with no icons, other words ("Copy to clipboard as PNG / SVG", "Wrap selection in frame", "Remove all elements from frame", "Link Function to Graph") and Arrange in another order.

**Build:**

1. **One menu model,** `objectMenu(doc, selection, context)` in a new `src/ui/objectMenu.ts`. It returns `{ tiles: Action[]; groups: { label?: string; items: Action[] }[] }`, where each `Action` is `{ id, label, icon, shortcut?, danger?, run }`. Both the ··· button and right-click render it. Right-click on an object adds Cut, Copy and Paste as the first group, and right-click on the empty board shows the board menu (step 5).
2. **The tile row** at the top: **Duplicate**, **Lock** (or **Unlock**), **Copy as picture**, and **Arrange**. Each is an icon above a short word, at least the target size, four in a row. Arrange opens a submenu: Bring to front, Bring forward, Send backward, Send to back, with their keys.
3. **The list under it,** only what is special to this object, in labeled groups:
   - **Show as** (equation): Algebra tiles, An X-box, Grid boxes.
   - **Links:** Connect to…, Disconnect…, Link to graph… or Change graph…, Unlink from graph, and Add link… or Edit link… (the web link).
   - **Frame:** Put in a new frame, Take everything out of the frame (frame only).
   - **Style:** Copy style, Paste style.
   - Then **Details** (opens the Board panel on Details) and **Delete** (danger, with the Delete key shown).
   - For geometry, add Show grid in geometry or Hide grid in geometry. For text, shapes, lines and pen strokes, add Flip horizontal and Flip vertical, only where flipping works (Q0 decides which kinds).
4. **Drop** "Copy to clipboard as SVG". "Copy to clipboard as PNG" is "Copy as picture" (the same PNG code).
5. **The empty-board right-click menu:** Paste, Select all, Copy the board as a picture, Show grid or Hide grid, Snap to grid (as a checked item), and Unlock all when anything is locked.
6. **Locked objects** show only Unlock, Copy, Copy as picture, Details, and Arrange is left out. Items that can't run are left out instead of greyed, except Paste and Paste style, which say why in their tooltip.
7. **Keyboard:** arrow keys move through the tiles and then the list as one sequence (Left and Right inside the tile row; Down from the tiles goes to the first list item). Escape closes it, a submenu opens with Right or Enter and closes with Left or Escape, and typing a letter jumps to the next item starting with it. Switch scanning goes tile row, then each group.
8. **Placement:** it opens beside the bar, on the side away from the object, and never over the bar. When it's taller than the room, it scrolls inside with the tiles fixed at the top. Right-click opens it at the pointer, kept on screen.
9. **Voice and the command box:** every item keeps its command. Grep `src/voice` for the old words and add the new ones.

**Tests:** `e2e/context-bar.spec.ts`, `e2e/context-bars.spec.ts`, `e2e/copy-picture.spec.ts`, `e2e/frames.spec.ts`, `e2e/links.spec.ts`, `e2e/connect-points.spec.ts`, `e2e/board.spec.ts` (right-click), `e2e/stroke-groups.spec.ts`, `e2e/switch-scanning-board.spec.ts`, `e2e/dwell.spec.ts`, `e2e/a11y.spec.ts`, and your grep for each old label. New checks:

- ··· and right-click show the same items for the same object;
- a graph has no Flip, and an equation has Show as;
- the menu fits above or below its bar at 1366 × 820 without covering the bar;
- the arrow-key path through tiles and list;
- a unit test of `objectMenu` for each object kind.

**Design system:** add "Object menu (tile row and list)" to section 9.

---

### Q9. One function row, used everywhere (after Q6)

**Files:** `src/ui/GraphEditPanel.tsx` (the floating Functions panel that Edit opens on a graph), `src/ui/inspector/GraphEditor.tsx` and `PiecesEditor.tsx` (Details), `src/ui/graphing/InteractiveGraphing.tsx` (its function list, if it has one), and a new shared `src/ui/math/FunctionRow.tsx`.

**Today:** three function editors. The color is a dot in one, a native select in Details and a swatch in interactive graphing. Delete is "–" and "×" in the panel, next to the panel's own Close ×, and a red "Remove function 1" button in Details.

**Build:**

1. **`FunctionRow`:** a **swatch button** (the function's color, named "Color of function 1: blue", opening the same swatch menu as Q4's Color), then the **math field** (the existing MathField with its keyboard and menu buttons), then a quiet **trash** icon button named "Delete function 1". Under the math field, the short description ("Line, slope 2, crosses the y-axis at 1") in muted 14 px. Solid or dashed and the other options the panel has per function go in a small ··· menu at the row's end, only if the row has options beyond color and delete.
2. **The list:** the rows, then **one empty row** whose math field says "Type a function" and becomes a new function when typed into. It replaces "Add a function", which stays as a voice and command-box command. At least one function always remains: the last row's trash is left out when it's the only one.
3. **The same `FunctionRow`** in the floating panel, in Details' Graph section (after Q6) and in interactive graphing's list. Systems of equations (`SystemEditor.tsx`, `SystemDetails.tsx`) use it too if their rows have the same parts. If they don't, leave them and say so.
4. **The floating panel:** title "Graph 1" (the graph's name), one Close X, the rows, then **Listen** and **Move points** (renamed from "Interactive") as worded buttons. Sliders stay where they are.
5. Voice and command box: "delete function 2", "make function 1 red" and "add a function" keep working. Add "Move points" alongside "interactive" in the commands.

**Tests:** `e2e/graphing.spec.ts`, `e2e/graphing-gaps.spec.ts`, `e2e/graph-grid.spec.ts`, `e2e/function-labels.spec.ts`, `e2e/function-system.spec.ts`, `e2e/link-function.spec.ts`, `e2e/sound.spec.ts`, `e2e/special-points.spec.ts`, `e2e/a11y.spec.ts`, and your grep for "Add function", "Add a function", "Remove function", "Color of function" and "Interactive". New checks:

- the same row parts (swatch, math, delete) in all three places;
- the empty row adds a function;
- the only function has no delete;
- there's one Close X in the panel.

---

### Q10. + opens a searchable Add menu (after Q0)

**Files:** `src/ui/AddObjectDialog.tsx` (to be replaced), `src/ui/shell/ToolDock.tsx` (the + "Add object" button), `src/App.tsx` (where the dialog opens), the voice and command-box "add …" commands, and `e2e/helpers.ts` (`addWithKeyboard`, used by about 300 tests).

**Today:** + opens a dialog of 19 ungrouped tiles, a Text box and X / Y number fields for every kind, and "Add the …".

**Build:**

1. **+ opens a menu** (a base `Menu` with a search field at the top, a combobox that filters the items as you type), anchored above the + button. Its name is "Add".
2. **Items, in labeled groups:**
   - **Math:** Equation (the Formula kind), System of equations, Graph, Number line, Table, Algebra tiles, Grid math, Calculator, Geometry.
   - **Writing and shapes:** Text, Sticky note, Rectangle, Oval, Diamond, Line, Arrow.
   - **Pictures and more:** Picture, Frame, Glossary card.

   - **Teacher only:** Template (today's Template choice in Add object, which puts a template on the locked background; keep `templates.spec.ts` passing).

   Each item has its icon. Search matches the name and common other words ("formula", "function", "note", "image", "tiles", "x-box" pointing to Algebra tiles, "shape").

3. **Choosing an item** places that object in the middle of the visible board (the same spot the dialog's X / Y defaulted to), selects it, and opens it for typing when it has typing (equation, system, text, note, table, grid math, graph's first function), as the dock tools do. Picture opens the file picker, as the dialog did. Glossary card opens the glossary card picker (`GlossaryCardPicker.tsx`). It's one undo step and is said aloud ("Added Graph 1").
4. **Exact placement** isn't in the menu: Details → Position (Q6) has X and Y. Until Q6 lands, the current Details X and Y fields do.
5. **Keyboard and access:** the search field has focus on open. Down moves into the items, Enter adds, Escape closes and returns to +. It works by switch scanning (groups, then items) and by dwell. "Add a graph" and the other voice and command-box commands keep adding directly, as today.
6. **Remove `AddObjectDialog`** and its test, after moving any logic the commands share (kind list, defaults, placement) into a small module, `src/ui/addObject.ts`, with unit tests.
7. **The test helper:** rewrite `addWithKeyboard(page, { kind, text?, latex?, x?, y? })` to open + by keyboard, type the kind's name in the search, press Enter, type `text` or `latex` into what opens, and, when `x` or `y` is given, set them through Details → Position (open the Board panel on Details, open Position, fill X and Y), then return focus to the board. Map the old kind names the tests use ("Formula" to Equation, "Note" to Sticky note). Run a wide sample of the specs that use it (`grep -l addWithKeyboard e2e/*.ts`), not just one or two: at least 15 of them, including `add-object-menu.spec.ts` (rewrite it for the menu), `math.spec.ts`, `graphing.spec.ts`, `context-bar.spec.ts`, `system-of-equations.spec.ts`, `calculator.spec.ts`, `algebra-tiles.spec.ts`, `sticky-notes.spec.ts`, `number-line*.spec.ts`, `a11y.spec.ts` and `switch-scanning-board.spec.ts`.

**Design system:** add "Searchable menu" to section 9. Update the Add object hint in `src/ui/hints.ts`.

## Calls made in this plan (the owner can overrule)

- **Geometry (Q4):** the parts of the old More options that need typing (Scale by, turning and flipping, corner coordinates, marks by hand, measures) go into an **Exact…** side panel. They don't fit in a short menu, and a side panel doesn't cover the shape. Everything else is in Show, Style and Reset.
- **The Board panel (Q5)** keeps the List's Find, sort and rows as they work today. It changes their frame, not the listbox, so screen-reader and switch users keep what they know.
- **Details (Q6):** Name becomes the editable heading of Details for every object, instead of a field in a different place per object.
- **The object menu (Q8):** "Copy to clipboard as SVG" is dropped from the menus; no student task needs it.
