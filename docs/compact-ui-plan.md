# Compact UI: Direction C in the app (roadmap 1.9)

**Written:** 7 December 2026. **Last updated:** 7 December 2026 (Steps 0 to 9 coded; see Progress). **Roadmap item:** 1.9. Like [`phase1-plan.md`](phase1-plan.md), each step leaves the branch working, and a "Done" note is added under Progress as it lands.

The owner finds the Phase 1 toolbars and settings clunky: they take too much room, and MathCanvas has to look and feel like a modern product to be sold. Three directions were drawn on the Design canvas (https://claude.ai/artifact/EmqLxKwq9AmfMbt83Ucsa8). On 7 December 2026 the owner chose **Direction C, the bottom dock, for every device**, as revised (the canvas's second row: `Dock.dc.html`, `Dock-Pen`, `Dock-Shapes`, `Dock-Command`, `Dock-Display`). That canvas is the spec for the look.

**Done when:** the shell is compact and quiet by default (about 40 px icon buttons with tooltips); an **Accessible sizes** switch turns the 56 px targets, 8 px gaps and names under every tool back on, with Largest (64 px) a step above; axe passes in every theme and both sizes; the e2e suite is green in Chromium and WebKit.

## The owner's answers (7 December 2026)

Logged in the roadmap's Decisions:

1. Direction C, the bottom dock, on every device.
2. Accessible sizes start off; compact is the default for everyone, Student mode included. This changes two design-system rules from always-on to a setting. In compact every icon-only control has an accessible name and a tooltip on hover and on keyboard focus (name and key).
3. A selected pen drawing or shape gets the same colors and widths in the bar under it as the drawing tools get above the dock.
4. The shared Display menu (Aa) stays: theme, text size, Accessible sizes, Student or Teacher mode.
5. The mic sits inside the command box, which widens in use.
6. List, Details and Class (Teacher only) stay as small icon buttons at the top right, beside Read aloud and Aa. Full screen moves into the zoom bar.
7. Similar tools share a flyout (Shapes); everything else sits in the dock, which scrolls sideways only where it doesn't fit and is centered otherwise.
8. Button size: the Accessible sizes switch and, under it, "Largest (64 px)" for eye gaze and switch users (2.3).
9. On a phone held upright the top left shows Menu and a search icon, which widens the command box across the top.

## Ground rules

- Work on `redesign` only; never force-push; no pull request unless the owner asks. Claim on `docs/pm/board.md`, push the claim, move steps to Done.
- Tokens only (`src/design/tokens.css`); text never under 14 px; color never the only cue.
- With each step that lands in the app: the roadmap item and date, the teacher page (republish to https://claude.ai/artifact/UJRHxAXYuovsUPzeN93r8L) and the prototype (republish to https://claude.ai/artifact/GGC7wwHPSYTxHm3QDhzZ3D). Both are fragments.
- Each step ends with lint, format check, typecheck, `npm test` and the e2e suite in Chromium and WebKit (`--trace off`) passing, then commit and push. Never skip or delete a test to get green.
- Keep every keyboard shortcut, voice command and accessible name; update a changed e2e selector in the same commit.

## Code map (on `origin/redesign`, 7 December 2026)

- **Shell:** `src/App.tsx`: layout media queries (`phone`, `compact`, `shortScreen`, `rowDock`, about L249 to L254); `tool`, `placement`, `drawStyle`, `highlightStyle` state; `TopBar` (hidden in focus modes); the bottom overlay (`ZoomBar`, `VoiceStrip`, Keyboard shortcuts); drawers; `CommandBox`; keys `/` and Ctrl/⌘+K.
- **`src/ui/shell/`:** `TopBar`, `ToolDock`, `ContextBar` (+ `contextBarPlacement`), `AaMenu`, `ZoomBar`, `CommandBox` (+ `commands.ts`, run through `runTypedCommand` in `src/voice/voice.ts`), `workspaces.ts`, `ModeControl`, `WorkspaceSelect`.
- **Tools:** `src/ui/tools.tsx` (`TOOL_INFO`, `TOOL_STYLE`). **Styles:** `src/ui/StyleBar.tsx`, `src/doc/palette.ts`, `src/doc/style.ts`, `src/ui/shell/textSizes.ts`.
- **Base components:** `src/ui/base/`, sized by `--mc-size-target`.
- **Settings:** `src/settings/settings.ts` (zustand persist, `mathcanvas-settings`, `migrateSettings`); `useApplySettings` sets `data-targets` on `<html>`. Tokens: `src/design/tokens.css`, `src/index.css`, `src/design/tokens.test.ts`.
- **e2e:** `shell`, `a11y`, `context-bar`, `phone`, `workspaces`, `modes`, `command-box`, `fullscreen`, `voice`, `board`, `math` specs; helpers in `e2e/helpers.ts` (`openApp`, `openShell`, `CANVAS_TOP`, `expectAccessible`).
- **Unused leftovers,** deleted in Step 9: `src/ui/Toolbar.tsx`, `src/ui/Sidebar.tsx`.

## Steps

**Step 0. Decisions and docs.** The nine answers in the roadmap's Decisions; item 1.9 in the roadmap; this file; design-system §1, §2, §5 and §9.

**Step 1. Sizes as a setting.** `buttonSize` becomes `"compact" | "accessible" | "largest"`, default compact; settings v9, where `migrateSettings` maps compact and standard to compact, large to accessible, largest to largest. Tokens: compact 40 px target, 4 px gap, 28 px swatch (`--mc-size-swatch`), 44 px key; accessible 56 / 8 / 44 / 56; largest 64 / 16 / 56 / 64. A Tailwind variant `names` (`[data-targets=accessible]` and `[data-targets=largest]`) shows names under tools. `tokens.test.ts` updated.

**Step 2. Tooltip.** `src/ui/base/Tooltip.tsx`: name and key on hover (400 ms) and on `:focus-visible` (at once); Escape hides it; never takes the pointer; `role="tooltip"` with `aria-describedby`; `--mc-z-toast`; no fade with reduce motion. Used on every icon-only button; `ToolButton` shows names by size. Unit test with axe.

**Step 3. The bottom dock.** One horizontal island at the bottom center on every layout (the left column, landscape column and `rowDock` go). Groups with dividers: Select, Move | Pen, Highlighter, Eraser | Text, Formula | the workspace's tools | Shapes (flyout) | Add object. A workspace chip when it isn't "all". The chosen tool is lifted 4 px with an accent fill and `aria-pressed`. The board's bottom inset grows to clear it.

**Step 4. Tool style bar.** `src/ui/shell/ToolStyleBar.tsx`, centered above the dock while Pen, Highlighter, Text or a shape tool is chosen and nothing is selected: the five shape kinds, colors (`MoreColors`), widths, fill, and for Text colors, S/M/L/XL, Bold and Italic. It reads and writes `drawStyle` / `highlightStyle` and `canvas.setDrawingStyle`. The shared pieces are rebuilt on the base components.

**Step 5. Contextual bar.** Under the selection by default, above only when there's no room; compact icon buttons with tooltips and the primary action keeping its word; selected strokes, highlights and shapes get the same colors and widths as Step 4.

**Step 6. Top corners.** Two islands replace the top bar (both `data-canvas-bar="top"`). Top left: Menu, board name, and the inline command field with the mic inside (about 280 px at rest, about 520 px in use). Top right: Read aloud, List, Details, Class (Teacher only), Aa. On a phone upright: Menu and a search icon that widens the field across the top; List, Details and Class go into Aa.

**Step 7. Display menu.** Theme as a segmented control; text size; the Accessible sizes switch with a "Largest (64 px)" checkbox under it; View; Mode; Workspace. The Button size control goes.

**Step 8. Bottom corners.** Bottom left: zoom out, %, zoom in, Fit all, Full screen (`data-testid="fullscreen"`). Bottom right: Undo and Redo. Keyboard shortcuts moves into the main menu. `VoiceStrip` sits above the zoom island.

**Step 9. Cleanup and the prototype.** Delete `Toolbar.tsx` and `Sidebar.tsx`; move the shell's remaining uses of the old `Button` and `Island` to base components (list what's left); port Direction C into the prototype and republish it and the teacher page.

## Calls made (for the owner to overrule)

- Graph and Number line stay separate dock buttons (the 1 December decision); only Shapes is a flyout.
- Done and the main action in a bar stay 44 px even in compact.
- Default pen, highlighter and shape styles stay unsaved between visits, as today.
- On phones, List, Details and Class live in the Aa panel.

## Verification

- `npm test`: tokens, settings migration v8 to v9, Tooltip, ToolDock, ToolStyleBar, AaMenu, ContextBar placement, with axe on each.
- e2e in Chromium and WebKit: the dock at the bottom at 1280×800, 390×844 and 844×390 (centered with no scroll at 1280, scrolling at 390); corners and dock never overlap; every pressable thing at least 40 px in compact, 56 px in accessible and 64 px in Largest, with gaps; axe in every theme and both sizes; tooltip on focus; the command field (`/`, Ctrl+K, Escape, "graph y = 3x − 2"); Full screen in the zoom bar; the other specs updated.
- By eye: Playwright screenshots at the three sizes, compact and accessible, light, dark and high contrast, against the canvas.
- Finally: the board, the roadmap and teacher page dates, both artifacts republished.

## Progress

- **Step 0 (7 December 2026): done.** Decisions, roadmap item 1.9, this plan, the design system.
- **Step 1 (7 December 2026): done.** `buttonSize` is Compact (default, 40 px), Accessible sizes (56 px, 8 px gaps) or Largest (64 px); settings v9 migrates the old four values; `--mc-size-swatch` and the `names` variant are in; the Aa panel has an Accessible sizes switch with a Largest checkbox under it (the rest of Step 7 comes later). The unit tests and the whole Chromium suite pass (run with `PW_CHROMIUM=/opt/pw-browsers/chromium` in this container). Board handles stay at least 44 px for touch.
- **Steps 2 to 8 (7 December 2026): done in the app.** The Tooltip, the bottom dock (Steps 3 and 4 were built together with the tool style bar), the contextual bar (under the selection by default), `TopCorners` (Menu, board name and the inline command field with the mic inside; Read aloud, List, Details, Class and Display at the right), the Display menu (Theme radios, text size, Accessible sizes with Largest under it, View, Mode, Workspace; on a phone it also holds List, Details and Class), and `ZoomBar` (zoom and Full screen) with `HistoryBar` (Undo and Redo). Keyboard shortcuts is in the main menu only. `TopBar`, `CommandBox`, `Toolbar`, `Sidebar` and the old `StyleBar` are deleted. Unit tests, lint, typecheck and the whole Chromium e2e suite pass.
- **Calls made:** Bold and Italic are left off the Text bar (a new text box has no bold or italic state to show). Fill is a pale tint of the line's color (`fillFor`), so "Colored" and "Filled" announcements can read "Restyled". Text sizes in the bar are S, M, L and XL, named like "XL, extra large" so the visible letters are in the name. Color swatches are 28 px, an exemption from the 40 px rule (8 px apart). Board resize handles stay at least 44 px for touch. On a phone the Display button is where focus returns when List or Details closes. A `/` or Ctrl + K takes focus in the field at once so the first typed letter isn't lost.
- **Step 9 (7 December 2026): the prototype is ported** by CSS overrides (a floating top island, the dock along the bottom with name tooltips on hover and focus) and republished with the teacher page. **Still to do:** run WebKit (needs a WebKit download); look at 1280 by 800, 390 by 844 and 844 by 390 in compact and accessible, in each theme; the shell's remaining uses of the old `src/ui/Button.tsx` and `Island.tsx` (the inspectors, geometry, graphing and the voice island) move to base components later; the owner's iPad and iPhone check.
- **iPhone follow-ups (8 December 2026):** the highlighter's swatches show their own colors in the dark theme (the board still dims the band itself); board text is placed with an explicit baseline (`dy="0.35em"`) instead of `dominant-baseline: central`, which Safari ignores, so a text box's selection box is centered on its text; Fill is one toggle button like the line widths (Fill off or on, a pale tint of the line's color), in the tool bar and the contextual bar; on a phone the contextual bar's color, width and Fill controls open in a floater from a Style button. Not reproduced in Chromium's phone emulation, so unchanged: the Graph tool staying chosen after Return on the math keyboard, and text in a graph not following the dark theme; both need a retry on the iPhone, with a screenshot of the text meant.
