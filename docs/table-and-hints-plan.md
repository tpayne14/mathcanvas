# Table editor redesign and key hints everywhere (roadmap 1.10)

**Written:** 8 December 2026. **Last updated:** 8 December 2026 (Step 0; see Progress). **Roadmap item:** 1.10. Like [`compact-ui-plan.md`](compact-ui-plan.md), each step leaves the branch working, and a "Done" note is added under Progress as it lands.

The owner's report (8 December 2026): editing a table shows five stacked full-width buttons under the table (Add row, Add column, Remove last row, Remove last column, Done). The headings are dark on dark in the dark theme, and every line is bright accent. It doesn't match Direction C. The new design is on the Design canvas https://claude.ai/artifact/EmqLxKwq9AmfMbt83Ucsa8, third row: `Table-Edit`, `Table-RowMenu`, `Table-ColumnMenu`, `Table-Accessible`, `Table-Light`, all built from `Table.dc.html`. The owner approved it with these changes:

1. No dashed "+ Row" / "+ Column" pills on the table's edges.
2. No "Table · row 4, column B" text in the bar.
3. Keep the key hint, but at the **top of the screen**, as Excalidraw does, and very unobtrusive.
4. Key hints become a standard for **every tool and mode** in the app, added now for everything that exists, and written down as a rule so every new feature includes one.
5. The first row stays always the headings. No Heading row switch.

**Done when:** a table is edited with a quiet cell grid, a compact bar under it (insert and delete at the current cell, read aloud, more, Done) and row and column grips with menus; every tool, mode and editor shows a one-line key hint at the top center from one list (`src/ui/hints.ts`), a test fails for any tool or editor without one, and the rule is in the design system and `CLAUDE.md`; `npm test` and the e2e suite are green in Chromium and WebKit.

## Ground rules

- Work and push on `redesign` only; never force-push; no pull request unless the owner asks. Claim on `docs/pm/board.md`, push the claim, move it to Done.
- Tokens only (`src/design/tokens.css`); text never under 14 px; color never the only cue. Compact and Accessible sizes both work (`--mc-size-target`, the `names:` variant, `Tooltip`).
- With each landed step: the roadmap item and date, the teacher page (republish to https://claude.ai/artifact/UJRHxAXYuovsUPzeN93r8L) and the prototype (republish to https://claude.ai/artifact/GGC7wwHPSYTxHm3QDhzZ3D). Both are fragments.
- Each step leaves `npm test` and e2e (Chromium and WebKit, `--trace off`) green. Never skip or delete a test to get green.

## Code map (origin/redesign, 8 December 2026)

- **Table editor:** `src/canvas/svg/TableEditor.tsx` (keys, the `button()` helper with `onMouseDown` + `preventDefault`, the `focusout` finish, `focusCell` / `pendingFocus`); CSS in `src/canvas/svg/board.css` (`.mc-table-editor*`).
- **Table model:** `src/doc/table.ts`: `withRowAdded`, `withColumnAdded`, `withRowRemoved`, `withColumnRemoved` (any index), `withCell`, `cellName`; limits `TABLE_MAX_ROWS` 50 and `TABLE_MAX_COLUMNS` 12 (`src/doc/types.ts`).
- **Opening and closing:** `src/canvas/svg/SvgCanvas.tsx` (`tableEdit`, `changeTable`, `finishTableEdit`, `startTextEdit`), rendered in `.mc-board-html-top`.
- **Context bar:** `src/ui/shell/ContextBar.tsx` ("Edit table"; hidden while `.mc-table-editor` exists).
- **Shared pieces:** `src/ui/base/` (`styles.ts`, `ToolButton`, `Tooltip`); the island look.
- **Existing hint lines to fold in:** `src/ui/geometry/GeometryMode.tsx` (`geometry-hint`), `src/ui/graphing/InteractiveGraphing.tsx` (`graphing-hint`), `src/ui/shell/FocusFrame.tsx` ("Esc also goes back").
- **Tool hints:** `TOOL_INFO[*].hint` in `src/ui/tools.tsx`, used so far only in `ShortcutsDialog`.
- **Shell:** `src/App.tsx` (overlay's top row `TopCorners`; the `data-canvas-bar="tools"` row under it).
- **Tests:** `e2e/board.spec.ts` (the table test), `e2e/context-bar.spec.ts`, `src/doc/table.test.ts`.

## Steps

**Step 0. Plan, rule, decisions.** This file; the Decisions in the roadmap (8 December 2026); the standing rule in `docs/design-system.md` §1 and §9 and in `CLAUDE.md`.

**Step 1. Key hint component and one source of hints.**

- `src/ui/hints.ts`: `hintFor(context): Hint | null`, a `Hint` being a list of parts `{ key?: string; text: string }`. Contexts: each `AppTool`; one object selected; editing text, a formula or a table; placement; focus in place. Wording uses the real keys from each handler; never invent a key.
- `src/ui/shell/KeyHint.tsx`: one line, centered just under the top corners. No box and no shadow; `--mc-muted` at `--mc-text-sm`, keys in `<kbd>` bold in `--mc-fg`, parts separated by " · ". `aria-hidden`, `pointer-events: none`, fades with `--mc-duration`. Hidden while the command field is open, while a dialog or menu is open, and on phones with the keyboard up; on phones shortened to its first two parts.
- A **Key hints** setting (on by default).
- Geometry, Interactive graphing and `FocusFrame` render through `KeyHint` (test ids kept).
- Tests: `hints.test.ts` (every `AppTool` in `TOOL_INFO` and every editor context has a hint: this enforces the rule), `KeyHint.test.tsx` with axe.

**Step 2. Table editor, as on the canvas.**

- Cells: quiet `--mc-line` lines, heading row on `--mc-surface-2` in bold `--mc-fg`, one 2 px accent outline round the table, a 2 px accent ring in the current cell, a faint tint on the current row and column.
- A bar under the table, inside the editor, from base components: Insert row below, Insert column right | Delete row, Delete column (danger, at the current cell) | Read aloud, More (Clear table, Details) | Done. Compact: icons with `Tooltip`; Accessible: names under. `onMouseDown preventDefault` keeps the cell's focus. No edge pills.
- Grips left of the current row and above the current column, each opening a menu (insert before and after, clear, delete in danger after a divider); arrow keys and Escape; focus returns to the cell. The heading row can't be deleted.
- Keys: Enter, Escape and Tab as now; arrow keys between cells at the text's edge; Ctrl/⌘+Enter inserts a row below; Ctrl/⌘+Shift+Backspace deletes the current row. Each goes in the table hint and `ShortcutsDialog`.
- Each change is one undo step. Actions are disabled at the limits or at one row or column, with the reason in the tooltip.

**Step 3. Tests and the prototype.** Update the table e2e and `context-bar.spec.ts` to "Insert row below", "Insert column right", "Delete row", "Delete column". Add e2e for insert and delete in the middle with Ctrl+Z, the grips' menus by keyboard, the heading readable in dark (axe), the bar not covering the table, the hint at the top for a table, the Pen, a selection and Geometry, the hint hidden while the command field is open, and the setting off. Add `table.test.ts` cases for insert and remove at an index. Port the table editing and the top-center hint into the prototype; update the teacher page; republish both.

## Calls made (the owner can overrule)

- The hint sits centered just under the top corners, not between them: the command field grows to about 520 px and would collide.
- Key hints are on by default, with a setting to hide them.
- The grips and the bar replace both the edge pills and the old buttons; the Details panel keeps its Rows and Columns fields.
- The heading row can't be deleted from the editor.

## Verification

- `npm test`: `hints.test.ts`, `KeyHint` with axe, the table model, `tokens.test.ts`.
- e2e in Chromium and WebKit: table, context-bar, shell, phone, geometry, graphing and a11y specs.
- By eye: Playwright screenshots of a table being edited at 1280×800 and 390×844, compact and accessible, in light, dark and high contrast, plus the hint for Pen, Select and Geometry, against the canvas artboards.
- The board, roadmap and teacher page dates, both artifacts republished.

## Progress

- **Step 0 (8 December 2026): done.** This plan, the Decisions, the standing rule in the design system and `CLAUDE.md`.
- **Step 1 (8 December 2026): done in the app.** `src/ui/hints.ts` is the one list (`hintFor`, `TOOL_HINTS`, editors, modes); `ShellKeyHint` sits centered under the top corners and follows the tool, the selection, or the editor the canvas reports (`onEditingChange`); `KeyHint` renders Geometry's, Interactive graphing's and the focus frame's lines. Key hints setting added (on by default). `hints.test.ts` fails for any tool without a hint; `KeyHint.test.tsx` has axe; `e2e/key-hints.spec.ts` covers the tool line, a selection, the command field and the setting. Pen's hint says only what's real (Shift does nothing for the pen, so it isn't named).
- **Step 2 (8 December 2026): done in the app.** `TableEditor.tsx` is rebuilt as on `Table-Edit`: quiet `--mc-line` grid, headings on `--mc-surface-2` in bold `--mc-fg` (the cells use the theme's ink, not the table's stroke, which was the dark-on-dark cause), one accent outline, a ring in the current cell, a tint along its row and column; a bar under the table (Insert row below, Insert column right | Delete row, Delete column | Read aloud, More: Clear table, Details | Done) with a `Tooltip` naming each, or the name under the icon with Accessible sizes, and the reason in the tooltip where an action is off (limits, the headings row, one row or column); a grip beside the current row and above the current column, each with a menu (arrow keys, Home, End, Escape back to the cell). Keys: Ctrl/⌘+Enter inserts a row below, Ctrl/⌘+Shift+Backspace deletes the row, arrow keys move between cells at the text's edge; all in the table hint and `ShortcutsDialog`. Tab order: cells, the column grip, the row grip, the bar. `table.ts` gained `withRowCleared`, `withColumnCleared`, `withTableCleared`.
- **Step 3 (8 December 2026): done in Chromium.** `board.spec.ts` and `context-bar.spec.ts` use the new names; `e2e/table-editor.spec.ts` covers insert and delete in the middle with Ctrl+Z, the headings row, the grips' menus by keyboard, the keys, the bar under the table with no pills or label, and the dark theme with axe; `table.test.ts` has the index cases. The prototype has the top-center hint and a table-editing demo (the Table tool places a table with the same bar, keys and hint); the teacher page and the prototype are republished.
- **Calls made while building:** the grips' and More menus are the editor's own small menu, not the base `Menu`, because the base one is fixed to the screen and the board's HTML layer is moved and zoomed. The pen's hint doesn't mention Shift: the pen has no Shift behavior, so naming it would be inventing a key. On a phone the hint hides while a field has the keyboard up (so it isn't shown while a table is typed in).
- **Still to do:** the WebKit run (this container can't run WebKit; CI does) and the owner's look on a device.
- **Key hint moved into the top row (8 December 2026): done.** At the owner's review the hint sits in `TopCorners`' row between the two islands (ellipsis when short of room), in the new `--mc-hint` (light #6b7280, dark #9ca3af, high contrast #ffffff; contrast checked in `tokens.test.ts`), keys in regular weight, `--mc-fg` with Accessible sizes. It still fades while the command field is open. Geometry's and graphing's lines keep their own place and use the same style.
