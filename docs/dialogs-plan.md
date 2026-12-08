# Dialogs in Direction C: Settings, Keyboard shortcuts, Add object, the error screens

**Written:** 8 December 2026, at the owner's request ("write the plans for the dialogs"). This is step 1 of the order in [`interface-inventory.md`](interface-inventory.md).

**Designs:** the design canvas, https://claude.ai/artifact/EmqLxKwq9AmfMbt83Ucsa8, page **Dialogs**: `Settings`, `Shortcuts`, `AddObject` and `ErrorScreen`. Read each one with the Artifact tool's `read` action (`path: "project/<Name>.dc.html"`) before building it. Each has a note beside it giving its reasons.

**Design system:** https://claude.ai/artifact/S6oaoFJ95YN4tFkux6msfg (Dialog, Button, Field, SegmentedControl, Switch, Menu).

**Done when:**

- all four use `src/ui/base/Dialog.tsx` (or plain token markup, for the error screens) and the base controls;
- `src/ui/Modal.tsx` is deleted;
- no dialog uses `src/ui/Button.tsx`;
- e2e passes in Chromium and WebKit.

## Ground rules

- Work on `redesign` (see `CLAUDE.md`). Claim this plan on the board under "In progress" and push that first. Move each step to Done as it lands, and keep **Progress** below current.
- Use the tokens only, and keep text at 14 px or more. Every control must work at Compact, Accessible sizes and Largest: base components already size by `--mc-size-target`.
- **Keep every setting and behaviour; this is a restyle and a regrouping.** The only removals are the two the owner decided on 8 December 2026:
  - Show tool names under the icons: Accessible sizes now does it.
  - Button size: replaced by Aa → Accessible sizes and Largest.
- Keep test ids and accessible names where tests use them. Where a name has to change, update the specs in the same commit.
- Each step: update the roadmap item and the teacher page ("What MathCanvas can do today" if visible), and republish the teacher page. The prototype has no dialogs, so it doesn't change.

## Code map (origin/redesign, a6fe851)

- **`src/ui/base/Dialog.tsx`:** `Dialog({ open, onClose, title, description?, children?, footer?, initialFocus?, returnFocus? })`. It already traps focus, closes on Escape and returns focus to where it was. **Build on it**, and extend it only if a step needs to (Step 1 does, for the section list).
- **`src/ui/Modal.tsx`:** `Modal({ open, title, onClose, children, initialFocus, footer })`. It is used by Settings, Shortcuts and Add object. Delete it in Step 3.
- **`src/ui/SettingsDialog.tsx`** (571 lines):
  - helpers `Section` (l.88) and `Choice` (l.33);
  - sections: the unnamed top section (Colors, Text size, Font, Motion), Graph sounds (l.168), Geometry (l.187), Toolbar (l.207: Button size, Show tool names, Single-letter tool shortcuts, Key hints), Drawing (l.234), Voice input (l.243), Privacy (l.270), Reading aloud (l.298);
  - `useMicrophones` (l.389) and the mic sensitivity `Choice` (l.450).
- **`src/ui/ShortcutsDialog.tsx`:** a hard-coded `SHORTCUTS` array (l.6), a Tools section built from `TOOLS` and `TOOL_INFO`, and Voice commands from `VOICE_COMMANDS`. The key hints come from `src/ui/hints.ts` (`TOOL_HINTS`, `hintFor`, `hintText`).
- **`src/ui/AddObjectDialog.tsx`** (292 lines): a kind picker, then `NumberInput` fields (X, Y, Width, Height; End X and End Y for lines).
- **`src/ui/ErrorBoundary.tsx`:** two screens.
  - The board one (`data-testid="board-stopped"`, l.70): Show the board again, Reload the page, Save a copy to a file.
  - The whole-app one (`data-testid="app-stopped"`, l.91): Reload the page.
  - Unit test: `src/ui/ErrorBoundary.test.tsx`.
- **Settings store:** `src/settings/settings.ts`.
  - `showToolNames` and `buttonSize` are still fields; `keyHints` and `letterShortcuts` exist.
  - Theme, font and motion are written by `useApplySettings`.
- **Where they're opened:** `src/App.tsx`, from the main menu items (around l.1050–1067: Settings, Keyboard shortcuts) and the dock's Add object. `main.tsx` mounts the app-level error boundary.
- **Tests that touch them** (about 48 references): `e2e/helpers.ts`, `a11y.spec.ts`, `board.spec.ts`, `keyboard.spec.ts`, `key-hints.spec.ts`, `math.spec.ts`, `persistence.spec.ts`, `pictures.spec.ts`, `read-aloud.spec.ts`, `shell.spec.ts`, `sound.spec.ts`, `voice.spec.ts`, `workspaces.spec.ts`. Start each step with `grep -rn "<dialog name>" e2e`.

## Steps

### Step 1. Settings

The design is `Settings`: a dialog 820 × 640 px with the section list on the left (220 px, on `--mc-surface`) and one section at a time on the right.

- **Sections, in this order, regrouping what exists:**
  1. **Look and text:** Colors (as a `SegmentedControl`: Match my device, Light, Dark, High contrast), Text size, Font, Motion, and **Accessible sizes** (the same setting as in Aa, here too so it's easy to find), with Largest under it when it's on.
  2. **Reading aloud:** speed, voice and the rest of today's section.
  3. **Voice input:** Voice commands, Hold Shift + Space to talk, Tap to start and stop the mic, the Microphone select with Test, and mic sensitivity (as a `SegmentedControl`) with the level meter.
  4. **Keys and shortcuts:** Single-letter tool shortcuts, Key hints, and a link button "See all shortcuts" that opens the Keyboard shortcuts dialog.
  5. **Drawing:** Only a stylus draws.
  6. **Graph sounds.**
  7. **Geometry.**
  8. **Privacy.**
- **Remove** Button size and Show tool names from the dialog. Leave both fields in the store so old saves load, as `showToolNames` already is. Note in `settings.ts` that they're ignored, and that `buttonSize` is set from Aa.
- **Section list:**
  - `nav` with `aria-label="Settings sections"`.
  - The current section has `aria-current="page"`, the `--mc-selected` fill and a 3 px `--mc-accent` bar on its leading edge (not color alone).
  - Up and Down move between sections and Enter opens one; Tab goes into the section.
  - Remember the last section in `sessionStorage`.
- **Phone** (`width < 48rem`): the list is the first screen. A section opens over it with a Back button in its header. The dialog fills the screen.
- **Controls:** `SegmentedControl` replaces each radio `Choice` that has four or fewer short choices. Longer ones (Voice) stay a select. Every on/off becomes `Switch`, with its title in bold and a one-line description in `--mc-muted` beneath.
- **No Save button.** The footer says "Changes apply straight away and are saved on this device."
- Extend `Dialog` with a `size` prop (`"md"` by default, `"lg"` for 820 × 640 px, full screen on a phone) rather than writing a one-off.
- **Tests:**
  - update the specs that open Settings and choose by label;
  - add an e2e test that the sections move by arrow keys, and that removing Button size didn't break `data-targets` (Aa still sets it);
  - axe in light, dark and high contrast.

### Step 2. Keyboard shortcuts

The design is `Shortcuts`: 920 × 680 px.

- **Header:** the title, a "Find a shortcut" field (it filters as you type, matching the words or the keys), and a `SegmentedControl` with Keys and Voice commands.
- **Keys view, three columns** (one column on a phone):
  - **Tools:** from `TOOLS` and `TOOL_INFO`, each with its key.
  - **Everywhere:** from `SHORTCUTS`, with the lines about the board in general.
  - **With something selected, and while editing:** the rest of `SHORTCUTS`, plus the editors' keys taken from `src/ui/hints.ts` (table, text, formula, graph), so this list and the key hints never disagree.
- **Split `SHORTCUTS` into `{ keys: string[]; what: string; where: "everywhere" | "selected" | "editing" | "outline" }`**, so keys can show as caps. Show each key as a cap (a `kbd` with `--mc-radius-sm`, `--mc-line` edge and `--mc-surface` fill, 28 px tall), and the parts of a combination as separate caps.
- **Voice commands view:** the `VOICE_COMMANDS` list, unchanged in content.
- **Footer:** "The same keys show at the top of the board as you work." and a link to Settings → Keys and shortcuts.
- **Unit test:** every `TOOL_INFO` key and every editor hint's keys appear in the dialog. **e2e:** filtering, and the Voice view.

### Step 3. Add object, and delete `Modal`

The design is `AddObject`: 600 px wide.

- **Kinds:** a 6 × 2 grid of tiles (`role="radiogroup"`, arrow keys move). The kinds are Rectangle, Oval, Diamond, Line, Arrow, Text, Formula, Graph, Number line, Table, Geometry and Frame: today's list, in this order. The chosen tile gets `--mc-selected`, a 2 px accent ring and bold text.
- **Fields:** X, Y, Width and Height in one row of four (End X and End Y replace Width and Height for Line and Arrow), using `base/Field`.
  - Kinds with content get one more field: Graph gets an optional "Function (optional)", Text gets "Text", Formula gets "Formula".
  - Add a content field only where today's dialog already takes that content; otherwise leave it for later and note that in Progress.
- **Footer:** Cancel (quiet), and the primary button **names what it adds**: "Add the graph", "Add the table".
- One line under the fields: "Starts where the board's middle is now. You can move it after."
- **Then delete `src/ui/Modal.tsx`:** check that `grep -rn "Modal" src` finds nothing else.

### Step 4. The error screens

The design is `ErrorScreen`.

- **Both screens are one centered card.** It has a warning icon in `--mc-warn`, a heading, one sentence saying the work is safe (`workKept()`), and the actions. Show the board again is the primary action on the board screen; Reload is primary on the app screen. Add a `details` element "What happened (for a teacher or helper)" with the error's message and time.
- **Plain markup with the token classes only:** no base components and no settings hooks, because this must draw when the rest of the app has crashed. Keep `data-testid="board-stopped"` and `data-testid="app-stopped"`, and the `role="alert"`.
- The board screen keeps the board's frame (dock and corners) if they're still standing. The app screen is the card on `--mc-bg`.
- **Wording:**
  - Board screen: "The board stopped" as the heading, then "Something went wrong while drawing it." before the `workKept()` sentence.
  - Buttons: "Show the board again", "Reload", "Save a copy".
- **Tests:** update `ErrorBoundary.test.tsx`; add axe on both screens.

## Calls made (the owner can overrule)

- Accessible sizes appears in Settings → Look and text as well as in Aa. It is the same setting, so it's easy to find.
- Settings opens on the section used last in this visit.
- Add object only gains content fields it already supports.

## Verification

- `npm test`, including the `Dialog` size prop, the shortcuts-coverage test and `ErrorBoundary`.
- Then `npm run e2e -- --trace off` in Chromium and WebKit.
- **By eye:** Playwright screenshots of each dialog at 1280 × 800 and 390 × 844, in Compact and Accessible sizes, light and dark, compared with the canvas artboards.
- **Keyboard only:** open each dialog, move through it, close it with Escape, and check that the focus returns to the button that opened it.

## Progress

- **Step 1, Settings (8 December 2026): done in the app, green in Chromium.** `Dialog` gained `size="lg"` (820 × 640, full screen on a phone) and `bare` (the content draws its own header and gets `titleId` and `close`). Settings has the eight sections in the plan's order (arrow keys move, Enter opens, last section kept in `sessionStorage`; on a phone the list is the first screen, with Back), base `Switch` and `SegmentedControl`, no Save button, and "See all shortcuts". Button size and Show tool names are gone from the dialog (the fields stay in the store, noted in `settings.ts`). Kept calls: text size (five choices) and Font stay as radio cards, since a segmented control takes at most four; Mic sensitivity keeps Normal, High and Highest; Settings closes on a press outside, as before; Reset to defaults stays in the footer. The specs use `openSettings(page, section)`, switches instead of checkboxes and Close settings instead of Done; `e2e/settings-dialog.spec.ts` is new. Found and fixed on the way: on a phone the dialog lost its name when a section replaced the list.
- **Step 2, Keyboard shortcuts (8 December 2026): done in the app, green in Chromium.** `Dialog` gained `size="xl"` (920 × 680, full screen on a phone). The dialog has the "Find a shortcut" field and a Keys / Voice commands control, three columns (Tools; Everywhere; With something selected, then each editor's keys, then the modes), and a footer line linking to Settings → Keys and shortcuts. Tool keys come from `TOOL_INFO` and the editors' keys from `EDITOR_HINTS` in `hints.ts` (now exported), so they can't drift; `ShortcutsDialog.test.tsx` checks every tool and every editor key is listed. “What can I say” opens the Voice commands view. The dialog's name is now "Keyboard shortcuts" (the voice spec follows). Kept call: the long Interactive graphing and Geometry mode key paragraphs stay as text under "In the modes", since splitting them into key caps would lose their order and context.
- **Step 3, Add object (8 December 2026): done in the app, specs running.** The dialog is on the base `Dialog` and `Field`: the kinds are a radiogroup of tiles (arrow keys move and choose, Home and End jump), then only the fields the kind needs (X and Y; Width and Height for boxes; End X and End Y for a line or arrow), a note, and a footer with Cancel and a primary button that names what it adds ("Add the graph"). Kept calls: **Picture** stays as a thirteenth tile (the canvas leaves it out, but the dialog adds pictures today), so the grid is seven across on a wide screen; the tile for equations is now called **Formula**, as the dock's tool is (the specs follow); **Frame** is new, with an optional name. `src/ui/Modal.tsx` is deleted and `grep -rn "Modal" src` finds only the browser's `showModal`. Specs now press `Add the …` instead of "Add to board".
- **Step 4, Error screens (8 December 2026): done in the app.** One centered card with a warning icon, "The board stopped" or "MathCanvas stopped", "Something went wrong…" plus what happened to the work, then Show the board again (or Reload) as the main action, Reload and Save a copy, and a "What happened (for a teacher or helper)" details line with the error's name and message. Plain markup with token classes only (no base components or settings hooks), so it still draws when the app has crashed; `data-testid`s and `role="alert"` are kept.
- **Matched to the designs (8 December 2026, at the owner's word):** the first build didn't look like the canvas (wrapping rows, the Keys / Voice commands control). Fixed in the shared pieces, so every dialog follows: `Dialog`'s Close is a quiet X with a tooltip and header controls (`headerExtras`); `SegmentedControl` is a surface tray with the choice on `bg`, bold and ringed in accent (up to five short choices, a `style` per choice); `Switch` is the drawn 52 × 30 track with a bold title and no On/Off word; `Field` labels are 14 px captions; `Button` has a `quiet` variant. Keyboard shortcuts uses short one-line rows (the longer words are read out and shown on hover), an outline section, and the modes' keys behind a disclosure each.
