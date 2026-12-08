# Every interface in MathCanvas, and its move to Direction C

**Written:** 8 December 2026, at the owner's request ("they will all need to be updated to match the new design").
**Design system:** the MathCanvas Design System artifact, https://claude.ai/artifact/S6oaoFJ95YN4tFkux6msfg. It sits alongside `docs/design-system.md` and `src/design/tokens.css`; where they disagree, the tokens and `docs/design-system.md` win.
**Design canvas:** https://claude.ai/artifact/EmqLxKwq9AmfMbt83Ucsa8 (Direction C, rows 2 and 3; one design per interface below, on its own pages, from 8 December 2026).

Status: **Done** means it already follows Direction C. **Planned** means a plan covers it. **To do** means it still uses the old look.

What "the new design" means for every row:

- Built from the shared pieces in `src/ui/base/` and `src/ui/shell/`:
  - the island;
  - icon buttons with a `Tooltip`;
  - `SegmentedControl`, `Switch`, `Menu`, `Dialog`, `Drawer`, `Field`;
  - swatches and widths from `StyleControls`.
- Sized by `--mc-size-target`, with names under icons only in Accessible sizes.
- **No `src/ui/Button.tsx`, `Island.tsx` or `Modal.tsx`.**
- A key hint from `src/ui/hints.ts` for every tool, mode and editor (the standing rule, 8 December 2026).

## 1. The shell (always on screen)

| Interface                                                                        | Files                                                                                               | Status                                                                                                                     |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Top-left island: menu, board name, command field with the mic                    | `shell/TopCorners.tsx`, `shell/CommandField.tsx`, `MainMenu.tsx`, `VoiceControls.tsx` (VoiceButton) | Done (compact UI)                                                                                                          |
| Top-right island: Read aloud, List, Details, Class, Aa                           | `shell/TopCorners.tsx`                                                                              | Done                                                                                                                       |
| Display menu (Aa)                                                                | `shell/AaMenu.tsx`, `shell/ModeControl.tsx`, `shell/WorkspaceSelect.tsx`                            | Done                                                                                                                       |
| Tool dock, with the Shapes flyout                                                | `shell/ToolDock.tsx`, `base/ToolButton.tsx`, `tools.tsx`                                            | Done                                                                                                                       |
| Tool style bar (colors, widths, fill, text size)                                 | `shell/ToolStyleBar.tsx`, `shell/StyleControls.tsx`                                                 | Done                                                                                                                       |
| Zoom island (with Full screen) and History island                                | `shell/ZoomBar.tsx`                                                                                 | Done                                                                                                                       |
| Tooltip                                                                          | `base/Tooltip.tsx`                                                                                  | Done                                                                                                                       |
| Key hint line (top center)                                                       | `shell/KeyHint.tsx`, `hints.ts`                                                                     | Planned (`table-and-hints-plan.md`, Step 1)                                                                                |
| **Main menu's panel** (New, Open, Save, Export, Settings, Keyboard shortcuts, …) | `MainMenu.tsx`                                                                                      | **To do:** move it onto `base/Menu.tsx` and the island look. Its panel and items are hand-made.                            |
| **Voice strip** (the listening pill and its messages)                            | `VoiceControls.tsx` (`VoiceStrip`), `MicMeter.tsx`                                                  | **To do:** still `Island` and the old `Button`. Restyle as a quiet island above the zoom bar, with Stop as an icon button. |
| **Reading strip** (shown while reading aloud)                                    | `ReadingStrip.tsx`                                                                                  | **To do:** old `Button`. One island with Stop and Pause.                                                                   |

## 2. On the board

| Interface                                                       | Files                                                                  | Status                                                                                                                                            |
| --------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contextual bar (per type, More, Delete, Style)                  | `shell/ContextBar.tsx`, `shell/SelectionStyle.tsx`                     | Done                                                                                                                                              |
| Table editor                                                    | `canvas/svg/TableEditor.tsx`, `canvas/svg/board.css`                   | Planned (`table-and-hints-plan.md`, Step 2; Sonnet is on it)                                                                                      |
| **Right-click menu** on the board and on objects                | `base/ContextMenu.tsx`, `canvas/svg/SvgCanvas.tsx`                     | **To do:** check it matches `Menu` (36 px rows, key hints on the right, Delete in danger after a divider).                                        |
| **Text editor** (typing on the board, the formula highlight)    | `canvas/svg/TextEditor.tsx`                                            | **To do:** the focus box, caret and formula highlight only. It has no chrome to restyle, but it needs its key hint.                               |
| **Formula placement and the inline math editor**                | `Placement.tsx`, `math/MathField.tsx`                                  | **To do:** old `Button`. The placement prompt and the Done/Cancel row become a small island; MathField gets the field look from `base/Field.tsx`. |
| **Selection handles, attach points, snap guides**               | `canvas/svg/SvgCanvas.tsx`, `canvas/svg/AttachPoints.tsx`, `board.css` | **To do (light):** handles in `--mc-accent` on `--mc-bg`, the same in every theme; check the dark theme and the sizes in Accessible sizes.        |
| **Open link chip** (on linked objects)                          | `OpenLink.tsx`, `LinkIcon.tsx`                                         | **To do:** a small icon button with a Tooltip.                                                                                                    |
| Board objects (graph, number line, equation, geometry pictures) | `math/*View.tsx`, `canvas/svg/objects.tsx`, `mathPicture.tsx`          | Content, not chrome; they keep their look. Check only that their colors are tokens in every theme.                                                |

## 3. Drawers

| Interface                                                                                                | Files                                                                                                                                                                     | Status                                                                                                                                                         |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **List drawer** (the outline of the board)                                                               | `base/Drawer.tsx`, `OutlinePanel.tsx`                                                                                                                                     | **To do:** the drawer frame is base, but its rows, the row buttons and the empty state need the compact look (40 px rows, icon buttons with tooltips).         |
| **Details drawer** (Inspector: Name, X, Y, Width, Height, Rotation, Text size, Color, Fill, Description) | `Inspector.tsx`, `fields.tsx`                                                                                                                                             | **To do:** old `Button`. Fields on `base/Field.tsx`; colors from `StyleControls` (the same swatches as the bars); X, Y, Width and Height in a two-column grid. |
| Per-type details                                                                                         | `inspector/EquationEditor.tsx`, `GraphEditor.tsx`, `PiecesEditor.tsx`, `GraphSound.tsx`, `GeometryDetails.tsx`, `TableDetails.tsx`, `FrameDetails.tsx`, `LinkDetails.tsx` | **To do:** all but TableDetails use the old `Button`. Same field and button rules as the Inspector, with sections divided by `--mc-line`, not boxes.           |

## 4. Dialogs

| Interface                                                                              | Files                  | Status                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Settings** (theme, font, motion, voice, mic, speech, geometry, shortcuts, stylus, …) | `SettingsDialog.tsx`   | **To do:** the biggest dialog, on `Modal` and the old `Button`. Move it onto `base/Dialog.tsx` with sections in a left list (a single column on phones), `SegmentedControl` for the choices and `Switch` for on and off. Remove Show tool names under the icons (the owner, 8 December 2026): Accessible sizes does it. |
| **Keyboard shortcuts**                                                                 | `ShortcutsDialog.tsx`  | **To do:** on `Modal`. `base/Dialog.tsx`, with keys in the key-hint `<kbd>` style; it should be built from `hints.ts` and `TOOL_INFO`, so it can't drift from them.                                                                                                                                                     |
| **Add object** (type, X, Y, Width, Height, End X, End Y)                               | `AddObjectDialog.tsx`  | **To do:** on `Modal`. `base/Dialog.tsx` and `Field`, with the object type as a grid of icon tiles.                                                                                                                                                                                                                     |
| **Error screen** (Show the board again, Reload, Save a copy)                           | `ErrorBoundary.tsx`    | **To do:** a centered card with one primary action. It must not depend on anything that might itself have crashed: plain markup with the token classes.                                                                                                                                                                 |
| Class (Teacher only: "classes come in Phase 3")                                        | `shell/TopCorners.tsx` | Done. Check that the message uses the Message style.                                                                                                                                                                                                                                                                    |

## 5. Focus in place and the modes

| Interface                                                                                                                  | Files                                                                                                                                                                | Status                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Focus frame (Done at the top left, the dim, the zoom)                                                                      | `shell/FocusFrame.tsx`                                                                                                                                               | Done. Its "Esc also goes back" pill becomes the key hint (planned).                                                                                                                                                                                                                                                                                                                                                                       |
| **Geometry mode**: its tool column, figure menu, construct menu, more shapes, snap switches, dimension chips, label editor | `geometry/GeometryMode.tsx`, `FigureTools.tsx`, `FigureMenu.tsx`, `ConstructMenu.tsx`, `MoreShapes.tsx`, `SnapSwitches.tsx`, `DimensionChips.tsx`, `LabelEditor.tsx` | **To do (largest):** all on the old `Button` and `Island`. Its tools go into a **mode dock** at the bottom with the same look and behavior as the main dock (Geometry's own tools, with flyouts for constructions and shapes). Snap switches go into the Display-style popover, the figure options into the contextual bar, and the hint line into the key hint. The owner agreed on 8 December 2026 (logged in the roadmap's Decisions). |
| **Interactive graphing**: its toolbar, piece menu, sliders                                                                 | `graphing/InteractiveGraphing.tsx`, `PieceMenu.tsx`, `graphingTools.tsx`, `math/GraphSliders.tsx`                                                                    | **To do:** the same as Geometry: a mode dock, the piece menu on `base/Menu.tsx`, sliders with the token track and thumb, and the hint into the key hint.                                                                                                                                                                                                                                                                                  |
| **Graph edit panel** (the function editor beside a graph)                                                                  | `GraphEditPanel.tsx`                                                                                                                                                 | **To do:** 700 lines on the old `Button`. An island beside the graph with `Field` rows for each function and icon buttons for add, remove and color.                                                                                                                                                                                                                                                                                      |
| **Solving step by step** (the steps, Check, Hint, Next step, History, Read aloud)                                          | `solving/SolveSteps.tsx`                                                                                                                                             | **To do:** `Island` and the old `Button`. The steps become a card list; Check is the primary action; ✓ and "Check this step" use the Step feedback style; History is an island like the main one.                                                                                                                                                                                                                                         |

## 6. Pieces to retire

These go once nothing above uses them:

- `src/ui/Button.tsx` and `src/ui/Island.tsx`: still used by about 30 files.
- `src/ui/Modal.tsx`: used by Settings, Shortcuts and Add object.
- `src/ui/FullscreenButton.tsx`: used only by Interactive graphing.
- `--mc-target` in `tokens.css`.

## Designs (8 December 2026)

One artboard per "To do" interface is on the design canvas, https://claude.ai/artifact/EmqLxKwq9AmfMbt83Ucsa8, by page. Each has a note beside it saying the choices made. They're for prototyping, then a plan each.

| Page         | Artboards                                                                                                                                                                                                                                                        |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dialogs      | Settings (sections on the left, Voice input shown), Keyboard shortcuts, Add object, Error screen                                                                                                                                                                 |
| Drawers      | List drawer, Details: a shape, Details: a graph                                                                                                                                                                                                                  |
| On the board | Main menu, Right-click menus (object and empty board), Voice and reading aloud, Placing a formula, Selection, links and text editing                                                                                                                             |
| Modes        | Geometry mode (mode dock, constructions flyout, snap panel), Interactive graphing (mode dock, piece bar, sliders), Graph edit panel (sliders made by themselves, "Interactive" button), Solving step by step (the equation grows downward on the board; no mode) |
| Shared parts | Chrome: the shell the other artboards reuse                                                                                                                                                                                                                      |

Shortcut keys and some option names in the designs are sketches; each plan takes the real ones from the code.

## Suggested order

Each item is one change, its own plan step, with e2e green:

1. Dialogs: Settings, Shortcuts, Add object and the error screen. They are self-contained, and they retire `Modal`. Plan: [`dialogs-plan.md`](dialogs-plan.md).
2. The Details drawer and per-type details; the List drawer.
3. The main menu panel, the right-click menu, the voice and reading strips, and the open-link chip.
4. Placement and the inline math editor.
5. Solving step by step.
6. The graph edit panel and Interactive graphing.
7. Geometry mode, with the mode dock.
8. Retire `Button`, `Island`, `Modal`, `FullscreenButton` and `--mc-target`.
