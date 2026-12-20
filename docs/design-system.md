# Design system

Roadmap item 0.2. **Status:** in progress, started 23 November 2026. The tokens, the rules and their automatic checks are done, and the prototype follows them. Button size is a setting with four sizes. Next: the base components (section 9).

The design system is what Phase 1's new UI, and every feature after it, is built from: colors, themes, type, sizes, spacing, shape, motion and the base components. It's built first for students who find writing and fine movement hard (Guiding rule 3 in the roadmap), on school Chromebooks and iPads first.

| What                | Where                                                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| The tokens (values) | `src/design/tokens.css`, imported by `src/index.css`, which also makes them Tailwind colors (`bg-surface`, `text-muted`…) |
| Their checks        | `src/design/tokens.test.ts`, run with the unit tests (section 10)                                                         |
| Contrast math       | `src/design/contrast.ts`                                                                                                  |
| The prototype       | `docs/prototype/ui-prototype.html` uses the same values, and the test checks its colors                                   |

Change a value in `tokens.css` and the prototype together, and this document when a rule changes.

---

## 1. Principles

1. **Motor needs first.** Big targets with space between them. Nothing needs precise pointing, dragging, double-taps or quick timing. Everything works by keyboard, switch, voice or eye gaze too.
2. **Names for everyone who needs them.** Compact, the default, shows icons only, so every icon-only control has an accessible name and a tooltip that appears on hover and on keyboard focus, giving its name and key. Turning on Accessible sizes shows the name under every tool.
3. **Color is never the only cue.** Pressed, selected, correct, "check this" and errors each have a shape, a mark or words as well (WCAG 1.4.1).
4. **The board comes first.** The chrome around it is quiet: light dividers, and shadows only on what floats over the board.
5. **Every tool and mode says how to use it.** A one-line key hint at the top center, from the shared hint list (`src/ui/hints.ts`). New features add theirs in the same change; a test fails without one.
6. **Same layout in every theme.** Themes change colors, never where things are, so a student who switches theme doesn't have to relearn the screen.

## 2. Themes and personal settings

| Setting       | Choices                                                         | How it works                                                                                                                                                                    |
| ------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Theme         | System (follows the device), Light, Dark, High contrast         | `data-theme` on the page; each theme sets every color itself                                                                                                                    |
| Font          | Atkinson Hyperlegible (default), OpenDyslexic, the device's own | `data-font`                                                                                                                                                                     |
| Text size     | 100% to 200%                                                    | `--mc-text-scale`. Sizes are in rem, so targets grow with the text                                                                                                              |
| Button size   | Compact (default), Accessible, Largest                          | `data-targets`: 40, 56 or 64px. Accessible also puts names under every tool and 8px between targets; Largest (under the Accessible sizes switch) is the large-target mode (2.3) |
| Reduce motion | System, on, off                                                 | `data-motion="reduce"` stops all animation                                                                                                                                      |

High contrast is white and yellow on black, with 7:1 contrast for all text, solid edges instead of shadows and a 4px focus ring.

## 3. Color

Every color is a role, not a hue: components use `--mc-accent`, never `#1d4ed8`. Each theme sets every role itself, and the test fails if a theme leaves one out.

| Role                     | Token                        | Used for                                                                   | Must reach                                                                                         |
| ------------------------ | ---------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Background               | `bg`                         | The board and the page                                                     | —                                                                                                  |
| Surface                  | `surface`, `surface-2`       | Bars, panels and fields; hover, and a panel inside a panel                 | —                                                                                                  |
| Text                     | `fg`                         | Text and icons                                                             | 4.5:1 (7:1 in high contrast)                                                                       |
| Secondary text           | `muted`                      | Hints, captions, labels                                                    | 4.5:1 (7:1)                                                                                        |
| Control edge             | `border`                     | The edge of anything that can be pressed or typed in                       | 3:1 against what's around it                                                                       |
| Divider                  | `line`                       | Lines between areas                                                        | Decoration: never a control's only edge                                                            |
| Board grid               | `gridline`, `dot`            | The board's grid and dots                                                  | Decoration                                                                                         |
| Grid math box lines      | `box-line`, `box-line-drawn` | The faint lines between a grid math block's boxes (one line, never darker) | 3:1 (`box-line-drawn` is what the inverted dark and high-contrast drawing layer paints to show it) |
| Accent                   | `accent`, `accent-fg`        | The main action, links, the selection's outline; text on the accent        | 4.5:1 as text, 3:1 as an edge                                                                      |
| Selected fill            | `selected`                   | Behind something selected or pressed                                       | Decoration: always with an outline or a check                                                      |
| Focus                    | `focus`                      | The focus ring                                                             | 3:1 against every background                                                                       |
| Danger                   | `danger`                     | Errors and deleting                                                        | 4.5:1 (7:1)                                                                                        |
| Correct                  | `ok`, `ok-bg`                | "That's right" beside a step                                               | 4.5:1 (7:1)                                                                                        |
| Check this               | `warn`, `warn-bg`            | "Check this step"                                                          | 4.5:1 (7:1)                                                                                        |
| Color-coded terms (2.19) | `term-x`, `term-c`           | Letters and numbers in an equation                                         | 4.5:1 (7:1)                                                                                        |
| Message                  | `toast-bg`, `toast-fg`       | Short messages that come and go                                            | 4.5:1 (7:1)                                                                                        |

- **Color-coded terms always carry a second cue:** letters get a solid underline and numbers a dotted one, so they still read in grayscale and for color-blind students.
- **Correct and "check this" always carry words and an icon** (✓ "That's right", "Check this step"), never just green or orange.
- **Colors on the board** (pens, fills) come from the named palette in `src/doc/palette.ts`. Every color there has a spoken name.

## 4. Type

| Token            | Size at 100% | Used for                                                       |
| ---------------- | ------------ | -------------------------------------------------------------- |
| `--mc-text-sm`   | 14px         | The smallest text anywhere: names under icons, key hints, tags |
| `--mc-text-base` | 16px         | Everything else in the chrome                                  |
| `--mc-text-lg`   | 20px         | Dialog and panel titles                                        |
| `--mc-text-xl`   | 24px         | Page titles                                                    |
| `--mc-text-2xl`  | 32px         | Rare: a big number or a lesson title                           |

- **Nothing is smaller than 14px at 100%,** in the chrome or on the board. Board text grows when the board is zoomed in; the chrome grows with the text-size setting.
- **Line height 1.5** for running text (`--mc-leading`).
- **Two weights:** regular (400) and bold (700).
- **Capitals only for short tags,** with a little letter spacing. Never for a sentence.
- **Math is set by MathLive,** in its own math fonts, at least as large as the text around it.

## 5. Sizes and spacing

| Token                  | Compact | Accessible | Largest | Used for                                                       |
| ---------------------- | ------- | ---------- | ------- | -------------------------------------------------------------- |
| `--mc-size-target`     | 40px    | 56px       | 64px    | The smallest thing anyone presses or types in (SPEC section 7) |
| `--mc-size-target-key` | 44px    | 56px       | 64px    | Done, and the main action in a bar                             |
| `--mc-size-gap`        | 4px     | 8px        | 16px    | The least space between two separate targets                   |
| `--mc-size-swatch`     | 28px    | 44px       | 56px    | A color swatch in a style bar                                  |
| `--mc-size-icon`       | 1.35em  |            |         | Icons, beside or above their names                             |

- **All in rem,** so at 150% text a compact target is 60px.
- **Separate targets never touch.** At least 4px apart in compact and 8px in Accessible sizes, so a hand that shakes doesn't press the neighbor.
- **Joined groups are one control:** a segmented control (Student / Teacher) or the zoom buttons (− / Fit / +). Their parts share an edge with a divider between them, and each part is still a full target.
- **Controls that sit on the board,** like the step box, Check and Hint under an equation being solved, are at least 44px at 100% zoom and must stay at least 44px on screen when the board is zoomed out. The prototype doesn't do that yet (on a phone, where the board fits at about 50%, they're half size), so solving on the board (1.5) has to: by keeping their screen size, or by zooming the board to 100% when solving starts.
- **Objects on the board** are as big as their content. The board as a list (the outline) is the way to reach them without pointing.
- **Spacing** uses Tailwind's 4px steps: 4, 8, 12, 16, 24 and 32px for nearly everything.
- **Settings (the gear in the top bar) → Accessible sizes** switches from the Compact column to Accessible, and its "Largest (64 px)" option to the third. The old Standard and Large settings map to Compact and Accessible (settings v9). Compact is the default for everyone, Student mode included (the owner, 7 December 2026).

## 6. Shape and depth

| Token               | Value        | Used for                                                                                           |
| ------------------- | ------------ | -------------------------------------------------------------------------------------------------- |
| `--mc-radius-sm`    | 6px          | Small marks: key hints, tags                                                                       |
| `--mc-radius`       | 0.7rem       | Buttons, fields and bars                                                                           |
| `--mc-radius-lg`    | 1rem         | Panels, dialogs and cards                                                                          |
| `--mc-radius-full`  | round        | Chips and switches                                                                                 |
| `--mc-border-width` | 1.5px        | The edge of a control                                                                              |
| `--mc-shadow`       | soft         | Only what floats over the board: the contextual bar, menus, zoom, messages. None in high contrast. |
| `--mc-scrim`        | black at 38% | The dim behind a dialog, the same in every theme.                                                  |

Dividers between areas are 1px in `line`.

## 7. Focus, states and motion

**Focus** is a ring of `--mc-focus-width` (3px; 4px in high contrast) in `focus`, 2px outside the thing focused. Every focusable thing shows it, and it's never removed. Where a view is scaled, the ring is scaled back so it stays the same width on screen (as interactive graphing already does).

| State                 | Looks like                                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Hover                 | `surface-2` fill. Nothing depends on hover: everything it shows is also there on focus or tap                                   |
| Pressed or on         | `selected` fill, a 2px `accent` outline and bold text, or a check mark                                                          |
| Selected on the board | A 2px `accent` outline with handles, and the contextual bar beside it                                                           |
| Unavailable           | Avoided where possible: better to keep the control and say why it can't be used yet. If needed, 50% opacity and `aria-disabled` |
| Error                 | `danger` text with an icon and a sentence saying what to do                                                                     |
| Correct / check this  | `ok` or `warn` text on its background, with an icon and words                                                                   |

**Motion** is short and purposeful: 120ms for hover and press, 200ms for bars and menus, 350ms for focus in place (zooming to an object and back). Reduce motion makes all of it instant, nothing ever flashes, and nothing needs motion to be understood.

**Layers**, lowest first: the board, the tool dock (5), the contextual bar (20), the top bar (25), drawers (30), dialogs (40), messages (50).

## 8. Words

- **Name things as students and teachers do:** "Done", "Solve step by step", "Read aloud". Not "Exit focus mode" or "Commit".
- **A control says what happens.** "Delete the graph", then "Graph deleted".
- **Errors say what went wrong and what to do,** without blame: "That step changes the answer. Check the right side."
- **Plain words throughout,** at the reading level of the students using it.

## 9. Components

The prototype shows each of these. **Next in 0.2:** build them as React components in `src/ui/base/`, each with unit tests and an axe check, so the new shell (1.1) and the contextual bar (1.2) are made from them.

| Component         | What it is                                                                                  | Rules beyond the ones above                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Today                                                                |
| ----------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Button            | Words, with an icon if it helps                                                             | A primary one in `accent` at `--mc-size-target-key`; a quiet one (no edge) for Cancel and a dialog's Close X                                                                                                                                                                                                                                                                                                                                                                        | `src/ui/Button.tsx` (36px by default)                                |
| Toggle button     | On or off, like Bold                                                                        | `aria-pressed`; the pressed state as in section 7                                                                                                                                                                                                                                                                                                                                                                                                                                   | The `tool` variant of `Button`                                       |
| Tool button       | A tool in the dock                                                                          | Icon above its name; one tool at a time is pressed                                                                                                                                                                                                                                                                                                                                                                                                                                  | `src/ui/Toolbar.tsx`                                                 |
| Segmented control | Two to four choices joined, like Student / Teacher                                          | Two to five short choices in a `surface` tray; the chosen part on `bg`, bold, with a 2px `accent` ring (the Direction C design)                                                                                                                                                                                                                                                                                                                                                     | Not yet                                                              |
| Switch            | A setting that's on or off                                                                  | `role="switch"`; the title bold with a `muted` line under it; the knob's side and the `accent` fill show the state (52 × 30 px track)                                                                                                                                                                                                                                                                                                                                               | `src/ui/geometry/SnapSwitches.tsx`                                   |
| Contextual bar    | The one bar beside whatever is selected (1.2)                                               | Floats with `--mc-shadow`; never covers the selection; scrolls sideways rather than shrinking its buttons; reachable by keyboard and voice                                                                                                                                                                                                                                                                                                                                          | Prototype only                                                       |
| Done              | Leaves focus in place (1.3)                                                                 | Always in the top-left corner, at `--mc-size-target-key`; Escape does the same                                                                                                                                                                                                                                                                                                                                                                                                      | Prototype only                                                       |
| Command box       | "What would you like to do?"                                                                | A combobox; opened with / or by voice                                                                                                                                                                                                                                                                                                                                                                                                                                               | Prototype only                                                       |
| Menu              | A list of actions that opens from a button                                                  | Arrow keys move, Escape closes and returns focus                                                                                                                                                                                                                                                                                                                                                                                                                                    | Several, built separately                                            |
| Field             | Text, numbers or math                                                                       | A visible label above it in `muted` at 14px, never only a placeholder; errors under the field                                                                                                                                                                                                                                                                                                                                                                                       | `src/ui/fields.tsx`                                                  |
| Dialog            | A panel over the board that asks for attention                                              | Focus moves in and is kept there, and returns when it closes; Close is a quiet X with a tooltip; header and footer lines only on the large dialogs                                                                                                                                                                                                                                                                                                                                  | `src/ui/Modal.tsx`                                                   |
| Floating panel    | A panel beside the board that doesn't take it over, like the Board panel (List and Details) | Floats over the board 8 px from its end edge (`--mc-radius-lg`, `--mc-shadow`, a solid edge in high contrast), as tall as its content up to the room above the bottom row, and moves nothing: the board keeps its size and the corner bars stay where they are. Not modal: no focus trap or dimming; focus moves in when the student opens it, Escape closes it (or leaves a field being edited first) and focus returns to its button. A portrait phone gets it as a bottom sheet. | `src/ui/base/Drawer.tsx` (`floating`), `src/ui/shell/BoardPanel.tsx` |
| Tabs              | Two to four views of one panel, like List and Details                                       | `role="tablist"` of `role="tab"`; the left and right arrows, Home and End move and choose; one tab stop; at least the target size; the chosen tab is bold with the `selected` fill and a 2px `accent` underline. Every panel stays on the page, the others `hidden`, so what was typed is still there on return                                                                                                                                                                     | `src/ui/base/Tabs.tsx`                                               |
| Message           | Says what just happened                                                                     | `role="status"`; stays while hovered or focused; never the only place something important is said                                                                                                                                                                                                                                                                                                                                                                                   | The voice pill                                                       |
| Chip              | A short status, like "Stuck" or "Done"                                                      | Words always, with an icon if it helps                                                                                                                                                                                                                                                                                                                                                                                                                                              | Prototype only                                                       |
| Step feedback     | ✓ or "Check this step" beside a solving step                                                | `ok` or `warn`, with an icon and words                                                                                                                                                                                                                                                                                                                                                                                                                                              | `src/ui/solving`                                                     |
| Zoom              | − / Fit / +                                                                                 | A joined group; pinch and Ctrl + scroll also zoom                                                                                                                                                                                                                                                                                                                                                                                                                                   | `src/ui/canvasZoom.ts`                                               |
| Tooltip           | The name and key of an icon-only control                                                    | Shows on hover (after 400 ms) and at once on keyboard focus; Escape hides it; never takes the pointer; `role="tooltip"` and `aria-describedby`                                                                                                                                                                                                                                                                                                                                      | Compact UI, Step 2                                                   |
| Dock              | The tools, in one island at the bottom center                                               | Centered when it fits, scrolls sideways only when it doesn't; the chosen tool is lifted, filled and `aria-pressed`                                                                                                                                                                                                                                                                                                                                                                  | Compact UI, Step 3                                                   |
| Flyout            | Similar tools behind one dock button (Shapes)                                               | The button shows the last-used kind and is pressed when any kind is the tool; its kinds open in the tool style bar                                                                                                                                                                                                                                                                                                                                                                  | Compact UI, Step 3                                                   |
| Tool style bar    | Colors, widths, fill and text size for a tool                                               | Floats just above the dock while a drawing tool is chosen and nothing is selected; the chosen swatch has a ring and a check mark                                                                                                                                                                                                                                                                                                                                                    | Compact UI, Step 4                                                   |
| Key hint          | One quiet line saying how to use the current tool, mode or editor                           | In the top row, centered between the corner islands, fading while the command field is widened; `--mc-hint` at 14 px (`--mc-fg` with Accessible sizes), keys in regular weight in `<kbd>`; no box; `aria-hidden`; never takes the pointer; from `src/ui/hints.ts`; a Key hints setting hides it                                                                                                                                                                                     | Table and hints, Step 1                                              |
| Command field     | The command box as a field with the mic inside                                              | A combobox in the top-left island; widens in use; `/` and Ctrl or ⌘ + K focus it; Escape empties it                                                                                                                                                                                                                                                                                                                                                                                 | Compact UI, Step 6                                                   |

## 10. Checks

- **Automatic, with the unit tests** (`src/design/tokens.test.ts`):
  - every text and background pairing reaches 4.5:1 in light and dark, and 7:1 in high contrast;
  - control edges and the focus ring reach 3:1 against every background they sit on;
  - every theme sets every color itself;
  - every button size gives the sizes in section 5: 44px or more in the new UI (64px at Largest), with 8 to 16px between targets;
  - the prototype's colors match the tokens.
- **The prototype was checked against these rules on 23 November 2026,** at desktop size, on a phone and on a phone held sideways, measuring every button, label and gap. Fixed: the Student / Teacher switch was 42px tall; tool names were 13px and the dock's course label about 11px; tools on a phone held sideways were 38 × 36px; buttons in the top bar and dock were 2–6px apart; a pressed button in the contextual bar showed only a pale fill; the graph's numbers and the triangle's angles were 11–13px; close buttons were 36px and a message's Undo 35px; and tags, chips and footnotes were 11–13px. The cost: on a phone held sideways, the tool column now scrolls for its last tool.
- **Still to add,** with the base components: an end-to-end check that measures every target in the new shell, as the current UI's tests already do for its buttons, and an axe scan of each component in every theme.
