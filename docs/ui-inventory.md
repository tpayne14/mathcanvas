# AbleMath UI inventory

**Written:** 31 December 2026, from the code on `redesign` (commit 1ee4abb). **For:** a future Claude session that updates or fixes the UI and UX, one batch at a time.

## Brief for the Claude picking this up

### Rules

- **Design rules** (`CLAUDE.md`, `docs/design-system.md`): values come from `src/design/tokens.css`, never literal colors or sizes. Targets at least **44 px** and **8 px** apart. Nothing under **14 px**. Color is never the only cue. Every tool, mode and editor has a key hint in `src/ui/hints.ts` (`src/ui/hints.test.ts` fails without one).
- **Token changes:** keep the prototype `docs/prototype/ui-prototype.html` in step and republish it; `src/design/tokens.test.ts` checks contrast in every theme and that the prototype's colors match. A roadmap item that changes also updates `docs/roadmap.md`, `docs/roadmap-teachers.html` (republished) and the prototype, as `CLAUDE.md` says.
- **Git:** work on the `redesign` branch (`git fetch origin redesign && git checkout -B redesign origin/redesign`). Never force-push. `main` changes only by a pull request the owner asks for.
- **Claim first:** write what you take on under "In progress" in `docs/pm/board.md` (date and session link) and push that before starting. Don't take work claimed in the last 6 hours. Read `docs/pm/playbook.md` and `docs/pm/sonnet-handoff.md`.
- **The public site shows only the free app.** `src/classesOn.ts` (`VITE_CLASSES=on`) is the one switch. Batches 1 to 10 are on the public site and the preview; batches 11 to 21 are preview only unless an item says otherwise. `e2e/public-site.spec.ts` checks it.
- **Names:** made-up names only, in tests, screenshots and examples. Never real student data.
- **The new look has started (the owner, 1 January 2027):** these batches now redo the whole interface, its look and motion included, not only its faults. Read [`ui-brief.md`](ui-brief.md) first: the owner's words, the look, how things move, and how to work on a batch. Ask before reopening any other decision in `docs/roadmap.md`.
- The older 8 December 2026 list of the move to the compact design was deleted on 31 December 2026 at the owner's request. This file replaces it.

### How to pick up a batch and mark it done

1. Pick the lowest-numbered batch with unticked items (earlier batches set up what later ones reuse). Claim it on the board.
2. Read the batch's paragraph, shared components and dependencies. Run its tests first, so you know what already passes.
3. Screenshot every item **before** and **after**, at **1280×800** and **390×844**. For board items also check light, dark and high contrast, 200% text, Accessible sizes and Largest (64 px). `npm run dev` for the board; `npm run dev:class` (made-up data) for the class area. The demo class (`/class/demo`) shows many teacher screens without signing in.
4. When an item is finished and checked, change its `[ ]` to `[x]` in this file. When all of a batch is ticked and its tests pass, tick the **Batch done** box, and move the board entry to "Done".
5. Something on screen that isn't listed: add it to its batch, and to the index and counts at the end.

### How to read an item

**Name** (as the user sees it) · **Who** · **Reach** · **Files** · **States** · **Access** (what changes it, beyond the standard set below).

- **Who:** `All` = anyone, including the signed-out free board; `T` teacher; `CoT` co-teacher (counts as T unless said); `CM` case manager; `SA` school admin; `DA` district admin; `Adm` = SA or DA; `S` student; `O` app owner.
- **Standard states** (apply to every item; only extra states are listed): 1280×800 and phone 390×844 (layout changes below 48rem, and at width ≤760px or height ≤520px on the board); light, dark, high contrast and Windows forced colors; 200% text; Compact, Accessible sizes (56 px) and Largest (64 px); reduced motion; OpenDyslexic and device fonts.
- **Standard access** (apply to every control): keyboard (Tab, arrows, Enter, Esc), screen reader, switch scanning (`SW`), dwell (`DW`), touch and pen. `VO` = voice commands, `BK` = big math keyboard, `SR` = a special screen-reader path.
- **Organize first** (the owner, 1 January 2027): before restyling an item, check that it is in the most efficient place and order, isn't in two places, and couldn't be fewer steps. Moving and merging items is part of the batch; the questions to ask are in [`ui-brief.md`](ui-brief.md), section 5.
- **Check:** every batch also runs `npm run lint`, `npm run typecheck`, `npm run test`.

## Batches

| Batch   | Title                                                             | Items   |
| ------- | ----------------------------------------------------------------- | ------- |
| 1       | Foundations (tokens, type and base components), done              | 29      |
| 2       | App shell (top corners, menus, dock, bars, panels, hints), done   | 35      |
| 3       | The board and objects on it                                       | 33      |
| 4       | Writing, drawing and picture tools                                | 19      |
| 5       | Math editors (equations, systems, calculator, tables, grid math)  | 17      |
| 6       | Graphs, number lines and interactive graphing                     | 18      |
| 7       | Geometry mode                                                     | 14      |
| 8       | Step-by-step solving, algebra tiles, X-box                        | 12      |
| 9       | Accessibility input surfaces                                      | 13      |
| 10      | Settings, help, printing and files                                | 20      |
| 11      | Class area shell and shared class pieces                          | 15      |
| 12      | Teacher class pages: classes, students, joining, people, settings | 30      |
| 13      | Assignments and questions (teacher authoring)                     | 25      |
| 14      | Saved boards (My boards and folders)                              | 8       |
| 15      | Marking, review and replay                                        | 7       |
| 16      | Live class (teacher)                                              | 9       |
| 17      | Student side                                                      | 22      |
| 18      | Sign-in, accounts, plans and billing                              | 15      |
| 19      | Admin, caseload and owner pages                                   | 16      |
| 20      | Goals, reports and exports                                        | 13      |
| 21      | Demo, offline, public build and static pages                      | 10      |
| **All** | **21 batches**                                                    | **380** |

## Batch 1: Foundations (tokens, type and base components)

- [x] **Batch 1 done** (1 January 2027; what changed is in [`ui-brief.md`](ui-brief.md), sections 3, 4 and 7)

Everything else is drawn from these, so fix them first: a change here changes every screen, and a later batch should not work around a base component.
**Shared:** `src/design/tokens.css`, `src/index.css`, `src/ui/base/*`. **Depends on:** nothing.
**Check:** unit `src/design/tokens.test.ts`, `src/design/contrast.test.ts`, `src/ui/base/*.test.tsx`, `src/ui/noBareTitle.test.ts`; e2e `a11y`, `largest-sizes`, `eye-gaze-layout`, `color-slots`, `shell`, `floating-first-paint`; prototype republished if tokens change. Screenshot: a dialog, a menu and a form at both sizes.

- [x] **Color tokens and themes (light, dark, high contrast)** · All · Settings → Look and text, or the Aa menu → Theme (System follows the device) · `src/design/tokens.css`, `src/index.css` · board canvas has its own dark mode (colors inverted); class area uses the same tokens
- [x] **Forced colors (Windows high contrast)** · All · system setting · `src/index.css` (`forced-colors`) · selected, focused and pressed states must stay visible
- [x] **Type: sizes, line height, fonts** · All · Settings → Look and text (Text size, Font) · `src/design/tokens.css`, `src/main.tsx` (font files), `src/settings/settings.ts` · Lexend (default), Atkinson Hyperlegible, OpenDyslexic, device font; canvas text uses its own font; 14 px minimum
- [x] **Sizes and spacing (Compact, Accessible, Largest)** · All · Aa menu, Settings, class Display dialog · `src/design/tokens.css`, `src/settings/settings.ts` · `--mc-size-target`; names appear under icons only in Accessible sizes
- [x] **Motion** · All · Settings → Motion (match device, reduce, allow) · `src/ui/base/motion.ts` (`data-anim`), `src/ui/base/Thumb.tsx`, `src/settings/settings.ts`, `src/design/tokens.css` · what opens, closes and slides, zoom, scroll animations, the dwell ring; `e2e/motion.spec.ts`
- [x] **Focus ring and focus management** · All · any Tab · `src/ui/base/styles.ts`, `src/ui/focusField.ts`, `src/ui/regions.ts` (F6 between regions) · focus returns to the opener after menus and dialogs
- [x] **Skip links ("Skip to outline", "Skip to canvas")** · All · first Tab on the board · `src/App.tsx` · visible only when focused
- [x] **Button (primary, secondary, quiet, danger, icon-only)** · All · everywhere · `src/ui/base/Button.tsx`, `ButtonContent.tsx`, `styles.ts` · hover, pressed, aria-disabled, busy, wraps at 200%
- [x] **ToggleButton and ToolButton** · All · dock, bars · `src/ui/base/ToggleButton.tsx`, `ToolButton.tsx` · pressed shown by fill and lift, not color alone
- [x] **ButtonGroup** · All · bars · `src/ui/base/ButtonGroup.tsx` · wrap behavior
- [x] **CloseButton** · All · dialogs, drawers · `src/ui/base/CloseButton.tsx` · size at Largest
- [x] **Dialog** · All · e.g. Settings, Print · `src/ui/base/Dialog.tsx` · focus trap, Esc, footer buttons, long content scrolls, phone (full height), title wraps · SW: every level ends with Back
- [x] **Drawer** · All · Board panel, Class panel · `src/ui/base/Drawer.tsx`, `panelPlacement.ts` · docked, floating, cramped, phone sheet, out of sight while a mode has the window
- [x] **Menu (menu button)** · All · More, Arrange, Pages · `src/ui/base/Menu.tsx`, `menuStyles.ts`, `behaviour.ts` · check and radio items, submenu headings, keep-open, disabled, shortcut labels, scrolls when tall
- [x] **ContextMenu (right-click / long-press)** · All · board and objects · `src/ui/base/ContextMenu.tsx` · position near edges, separators, danger item
- [x] **SearchMenu** · All · Add object · `src/ui/base/SearchMenu.tsx` · typing filters, "No choices fit", grouped list · VO: names spoken
- [x] **SegmentedControl** · All · Aa menu, Settings, class screens · `src/ui/base/SegmentedControl.tsx` · the parts take a second row when they can't all fit
- [x] **Switch** · All · Settings · `src/ui/base/Switch.tsx` · with description text, on/off not color-only
- [x] **Tabs** · All · Board panel · `src/ui/base/Tabs.tsx` · arrow keys
- [x] **Section (collapsible)** · All · Details panel, Settings · `src/ui/base/Section.tsx`, `src/ui/inspector/*` · open state remembered
- [x] **Tooltip** · All · hover or focus on icon buttons · `src/ui/base/Tooltip.tsx` · shortcut in tooltip, no tooltips on touch, long names
- [x] **Form fields (text, area, number, select, heading)** · All · Details, class forms · `src/ui/base/Field.tsx`, `src/ui/fields.tsx`, `src/ui/inspector/ChoiceField.tsx`, `src/class/screens/goals/fields.tsx` · hint, error, "applies on Enter or leaving" · BK for math fields
- [x] **Checkbox and radio rows** · T, S · class forms · `src/class/screens/ui.tsx` (`CHECK`, `CHECKBOX`) · 44 px row target
- [x] **Text size stepper (A− / A+)** · All · Details → Look, Aa menu · `src/ui/inspector/TextSizeControl.tsx`, `src/ui/shell/TextSizeIcon.tsx`, `textScale.ts`, `textSizes.ts` · at smallest and largest
- [x] **Color swatches, line width, fill choices** · All · style bars · `src/ui/shell/StyleControls.tsx`, `ColorButton.tsx`, `ColorMenu.tsx`, `colorFlyout.ts`, `styleHelpers.ts` · chosen mark, editable slots, "Reset colors", grid keyboard (arrows, Enter, Esc)
- [x] **Icons** · All · everywhere · lucide-react, `src/ui/objectIcon.tsx`, `src/ui/stickerIcons.ts`, `LinkIcon.tsx`, `DropFromFrameIcon.tsx`, `SwapTableIcon.tsx` · stroke weight, never color-only, `aria-hidden`
- [x] **Words and tone** · All · every label and message · `docs/design-system.md` section 8 · plain, short; class words in `src/class/screens/words.ts` and each `words.ts`
- [x] **Screen reader announcements (live regions)** · All · automatic · `src/a11y/LiveRegions.tsx`, `announcer.ts` · polite and assertive wording, no duplicates
- [x] **The logo** · All · the main menu, the class area's header, the browser tab, while the app downloads · `src/ui/brand/Logo.tsx`, `artwork.ts`, `public/favicon.svg`, `public/apple-touch-icon.png`, `index.html`, `docs/brand/` · its deep blues lift in the dark and high-contrast themes

## Batch 2: App shell (top corners, menus, dock, bars, panels, hints, notices)

- [x] **Batch 2 done** (all items ticked and its checks pass)

The frame that is always on screen. Do it before the board and tools so they have a stable place to sit; check overlap with the board at every size.
**Shared:** Batch 1; `src/ui/shell/*`, `src/ui/hints.ts`, `src/ui/floatingUi.ts`, `floatingMenu.ts`, `shell/useCramped.ts`. **Depends on:** 1.
**Check:** e2e `shell`, `context-bars`, `third-list-bars`, `third-list-menus`, `phone`, `key-hints`, `workspaces`, `command-box`, `board-panel`, `board-panel-island`, `add-object-menu`, `pages`, `fullscreen`, `track-b` to `track-n`, `focus-mode`; unit `src/ui/shell/*.test.tsx`, `src/ui/hints.test.ts`, `src/ui/PageControls.test.tsx`. Screenshot: the empty board and a board with a selection, both sizes.

- [x] **Top-left island (menu, board name, command field, mic)** · All · top left · `src/ui/shell/TopCorners.tsx` · hidden in geometry, graphing and tile modes; phone: field becomes a search icon
- [x] **Main menu (the logo)** · All · top left button · `src/ui/MainMenu.tsx` · New board (disabled when empty), Open file, Save file, Print or save as PDF, Glossary, Keyboard shortcuts, Classes (preview only); no Settings: that is the gear's; footer shows save status; inside class/assignment boards the items differ (see Batches 13 to 17)
- [x] **Save status line in the menu** · All · menu footer · `src/App.tsx` (`saveNote`) · "Saving on this device…", "Saved only on this device. No account, no tracking.", "Can't save in this browser. Use Save file…"
- [x] **Cannot-save warning on the board** · All · bottom left, only when storage fails · `src/App.tsx` (`data-save-warning`) · danger style with icon
- [x] **Command field ("What would you like to do?")** · All · press `/`, or click the field or search icon · `src/ui/shell/CommandField.tsx`, `commands.ts` · starts with eight rows that fit what is selected (`startingSuggestions`), then what matches, "Nothing matches yet…", close button; VO: "Or hold the mic and say it"; every command row is listed here (tool, add, view, focus mode, solve)
- [x] **Top-right island: Read aloud** · All · top right · `TopCorners.tsx` · "Read board" / "Read selected"; disabled with a reason when the browser can't speak
- [x] **Top-right island: Board panel button** · All · top right · `TopCorners.tsx` · pressed when open
- [x] **Top-right island: Class button** · T and anyone on a preview build · top right · `TopCorners.tsx` · opens the class panel (T) or the license page · preview only
- [x] **Settings panel (gear): Theme, Text size, Buttons (Compact, Accessible, Largest), All settings** · All · the gear, top right · `src/ui/shell/QuickSettings.tsx`, `settingRows.tsx` · the same rows as the full dialog's first page and the class area's Display page
- [x] **Settings panel (gear): View (Simple / Advanced)** · All · the gear · `QuickSettings.tsx`, `settingRows.tsx` · Simple hides tools. Unlocking the background is in the Pages menu now
- [x] **Workspace picker (All tools, Elementary, Middle school, Algebra, Geometry, Precalculus and calculus, Statistics)** · All · the gear → Workspace · `src/ui/shell/settingRows.tsx`, `workspaces.ts` · changes which tools the dock shows
- [x] **Mode switch (Student / Teacher)** · All · the gear · `src/ui/shell/settingRows.tsx` · teacher mode shows background and teacher-only add rows
- [x] **Profile picker** · All with profiles · the gear / Settings · `src/ui/shell/ProfileSelect.tsx` · "No profile", "Profile"
- [x] **Key hint line (top center)** · All · always while a tool or editor is in hand · `src/ui/shell/KeyHint.tsx`, `src/ui/hints.ts` · off in Settings; hidden while a menu, dialog or command field is open; dwell adds "Rest on a button to press it"; switch scanning shows its keys; touch-only wording; connecting and graph-label hints. One line at most three parts long that leaves out a whole part where it would not fit, never "…" (on a phone it has its own line under the corners). The class screens use the same component: look at it there in Batches 14, 18 and 20
- [x] **Tool dock** · All · bottom center · `src/ui/shell/ToolDock.tsx`, `src/ui/tools.tsx` · Select, Move, tools grouped in flyouts; hidden in modes; a row may wrap. On a phone the tools scroll and the "+" stands still at the end. Check it on teacher boards (Batches 13 to 15)
- [x] **Shapes flyout** · All · dock → Shapes · `ToolDock.tsx`, `shapeTools.ts` · Rectangle, Diamond, Oval, Line, Arrow; last used is shown
- [x] **Add object button and search** · All · dock "+" · `src/ui/AddMenu.tsx`, `addObject.ts` · groups Math, Writing and shapes, Pictures and more, For teachers, Stickers; "Nothing fits that…" empty state; two columns from 48rem wide, where Left and Right go across
- [x] **Tool style bar (pen, highlighter, shapes, text)** · All · above the dock while a drawing tool is in hand · `src/ui/shell/ToolStyleBar.tsx`, `StyleControls.tsx` · color, width, fill, text size, shape chooser
- [x] **Sticky note flyout** · All · choose Note · `ToolStyleBar.tsx` (`NoteFlyout`) · note colors
- [x] **Formula "Function / System of equations" flyout** · All · choose Formula · `src/ui/shell/FunctionFlyout.tsx`
- [x] **Zoom island (−, %, +, Fit all, Full screen)** · All · bottom left · `src/ui/shell/ZoomBar.tsx`, `zoomLabel.ts`, `useFullscreen.ts`, `canvasZoom.ts` · percent is a reset button; "Leave full screen"; hidden while paused
- [x] **History island (Undo, Redo)** · All · bottom right · `ZoomBar.tsx` (`HistoryBar`) · disabled; tooltips name the action · always one row with the page bar
- [x] **Page bar and Pages menu** · All · bottom right, in the history island · `src/ui/PageControls.tsx` · previous/next (Alt+Page Up/Down), New page, New page from template, New pages from a worksheet, Rename, Move earlier/later, Delete, and for a teacher Unlock or Lock the background; "Page 1" alone, "2 of 3" of many
- [x] **Name this page dialog** · All · Pages menu → Rename · `PageControls.tsx` (`NamePageDialog`) · empty returns to number
- [x] **Delete this page dialog** · All · Pages menu → Delete · `PageControls.tsx` · danger; can be undone
- [x] **New page from template dialog** · All · Pages menu · `PageControls.tsx` · template list
- [x] **Board panel (drawer with List and Details tabs)** · All · top-right button, or `F6` · `src/ui/shell/BoardPanel.tsx` · count "N things", "Nothing selected", phone: a full sheet under the top row; "Back to list"; cramped placement
- [x] **The way back to the board on phones** · All · phone with a panel open · `src/ui/shell/TopCorners.tsx`, `BoardPanel.tsx` · the panel's Close X, or the lit Board button in the top row; the floating "Back to board" button is gone (1 January 2027)
- [x] **File error banner** · All · after a bad Open file · `src/App.tsx` (`fileError`) · "Couldn't open NAME. …"
- [x] **Focus mode banner (previous, next, exit)** · All · "focus" command, object menu or voice · `src/ui/FocusBanner.tsx`, `focusMode.ts` · "Focus: that problem is gone"
- [x] **Editing frame over an editor (Done, "also goes back")** · All · while editing in place · `src/ui/shell/FocusFrame.tsx` · "Editing the {object}"
- [x] **Update available notice** · All · under the top row after a new version (the bottom of a page without a board) · `src/pwa/UpdateNotice.tsx`, `words.ts` · "Reload"/"Later", "Close your other AbleMath tabs" variant; not printed
- [x] **Board failed screen ("The board stopped")** · All · only on a crash · `src/ui/ErrorBoundary.tsx` · Show the board again, Reload, Save a copy, "What happened (for a teacher or helper)"
- [x] **App failed screen ("AbleMath stopped")** · All · crash outside the board · `ErrorBoundary.tsx` · Reload, Save a copy
- [x] **Loading states: "Loading the canvas…" and "The board isn't ready yet."** · All · slow first load · `src/App.tsx` · also the blank page before fonts

## Batch 3: The board and objects on it

- [x] **Batch 3 done** (all items ticked and its checks pass)

What a person does with anything already on the board: select, move, resize, connect, label, find and edit its details. It comes before the editors, which open from these.
**Shared:** 1, 2; `src/canvas/svg/*`, `src/ui/shell/ContextBar.tsx`, `ObjectMenu.tsx`, `src/ui/objectMenu.ts`. **Depends on:** 1, 2.
**Check:** e2e `board`, `object-menu`, `context-bar`, `snap-to-grid`, `copy-picture`, `links`, `connect-points`, `link-function`, `frames`, `stroke-groups`, `resize-together`, `live-drag`, `keyboard`, `keyboard-return`, `details-sections`, `pictures`, `persistence`, `canvas-sync`, `q0-bugs`; unit `src/canvas/svg/*.test.ts*`, `src/ui/OutlinePanel.test.tsx`, `src/ui/objectMenu.test.ts`. Screenshot: a full board with each object kind, one and two selected, locked.

- [x] **Board canvas and grid** · All · the whole window · `src/canvas/svg/SvgCanvas.tsx`, `board.css`, `layers.ts`, `viewport.ts` · empty board, show/hide grid (Ctrl+'), pinch and two-finger, background locked layer · SR: the canvas has a description and everything is in the outline
- [x] **Board toast ("board notice")** · All · after actions such as copy · `SvgCanvas.tsx` (`.mc-board-notice`, in the `NOTICE` look) · under the top row; visual only; must match the announcement
- [x] **Selection box, resize and rotate handles** · All · select an object · `SvgCanvas.tsx`, `resizing.ts`, `board.css` · an outline a little outside the object, squares at its corners, short bars on its sides, a circle with a turning arrow, a line's points, min 44 px targets at every zoom
- [x] **Group selection box and group resize** · All · select two or more · `SvgCanvas.tsx`, `groupResize.ts`, `aligning.ts`
- [x] **Snap guides and snap-to-grid** · All · drag or draw · `SvgCanvas.tsx`, `moving.ts`, `snapping.ts` · Alt disables grid snap
- [x] **Keyboard movement and focus ring on objects** · All · Tab, arrows, Enter · `SvgCanvas.tsx`, `focus.ts`, `readingOrder.ts`, `ObjectView.tsx` · SR: reading order
- [x] **Stroke groups ("N strokes written together")** · All · Enter on a handwritten group · `ObjectView.tsx`, `strokeGroups.ts`
- [x] **Attach points (arrows onto shapes)** · All · drag a line end · `src/canvas/svg/AttachPoints.tsx`, `attaching.ts`
- [x] **Connection points, wires and wire letters** · All · Connect mode, table/equation/graph links · `src/canvas/svg/ConnectionPoints.tsx`, `wires.ts`, `src/ui/connectMode.ts`, `src/ui/shell/WireBar.tsx` (the bar over a chosen wire) · "+" targets, "Those two can't be connected", wires hidden or lettered by Settings
- [x] **Function labels beside a graph** · All · graphs with linked functions · `ConnectionPoints.tsx` (`FunctionLabelView`), `labelPlaces.ts` · move with arrows or M, drag
- [x] **Details button beside a selected object** · All · select any one object with the panel closed · `src/ui/LinkIcon.tsx` · the Board panel's icon; above the corner where there is no room beside it; hidden where there is none at all
- [x] **Open link button** · All · select an object that has a web link · `src/ui/OpenLink.tsx` · opens in a new tab, Ctrl+click
- [x] **Context bar over a selection** · All · select something · `src/ui/shell/ContextBar.tsx`, `contextBarActions.ts`, `contextBarPlacement.ts` · per type: edit, read, description, rename, replace picture, link; hidden while Shift is held; a locked object has only Unlock, Listen, Read aloud and More; phone: one row at the bottom, which scrolls and fades at its end; "Move and resize" and "Align" menus; X-box +1/−1 items
- [x] **Context bar's line width and text style toggles (Bold, Italic, Underline)** · All · in the bar; on a phone the width is one button that steps through the widths · `src/ui/shell/SelectionStyle.tsx` · mixed state
- [x] **Object menu ("More" / right-click) for one object** · All · More on the bar, right-click, long-press · `src/ui/shell/ObjectMenu.tsx`, `src/ui/objectMenu.ts`, `shell/objectMenu.ts` · tiles Duplicate, Lock, Copy as picture, Arrange; Cut/Copy/Paste; Show as; connections (Connect to…, Disconnect… when there is something to, Link to graph…, equations); Add/Edit link…, frame, style copy/paste; Details; Assignment rows; Flip is in Arrange
- [x] **Object menu for locked objects** · All · select locked · same files · only Unlock, Copy, Details
- [x] **Object menu on the empty board** · All · right-click empty space · same files · Paste, Select all, Copy board as picture, grid, snap, Unlock all
- [x] **Object menu for several objects (align, arrange, frame)** · All · select 2+ · same files, `shell/alignObjects.ts` · Left/Centers/Right/Top/Bottom edges
- [x] **Outline (List tab)** · All · Board panel → List · `src/ui/OutlinePanel.tsx` · empty state ("Nothing on the board yet…"), Find box, Sort menu (Board order, A to Z), "Nothing matches", locked and link marks, row actions, strokes expand, keyboard help text · SR: listbox
- [x] **Outline row actions and "More" menu** · All · row icons · `OutlinePanel.tsx` · Show on board, More (Duplicate, Lock or unlock, Details)
- [x] **"Your teacher's marks" list** · S, T · List tab on marked work · `src/ui/BackgroundList.tsx` (`MarksList`) · read buttons
- [x] **"Teacher's help" list** · S · List tab during live help · `BackgroundList.tsx` (`HelpList`)
- [x] **Background list / "The student's work, locked"** · All; T on review boards · List tab · `BackgroundList.tsx` · read buttons; teacher-hidden note for students
- [x] **Details panel: header, name and description** · All · Details tab, or `F2` to rename · `src/ui/Inspector.tsx` (`DetailsName`) · "What a screen reader calls this", "Description (alt text)"
- [x] **Details panel: nothing selected / several selected** · All · · `Inspector.tsx` · "Choose something…", "N things selected", Show on board, Delete; a locked object says so, with Unlock
- [x] **Details panel: position, size, rotation, look** · All · · `Inspector.tsx`, `src/ui/fields.tsx` · X, Y, width, height, rotation, text size, color, fill, note color
- [x] **Details: Frame choice and "Put in a new frame"** · All · · `src/ui/inspector/FrameDetails.tsx` · frame contents list, Take out, Select what's in it, empty frame
- [x] **Details: web link** · All · · `src/ui/inspector/LinkDetails.tsx` · Open, Remove link, invalid address
- [x] **Connect to… / Disconnect dialog** · All · object menu · `src/ui/ConnectDialog.tsx` · nothing to connect, nothing connected
- [x] **Link to graph dialog** · All · table menu · `src/ui/LinkGraphDialog.tsx` · "Fill the y column from the graph" switch, new graph beside table
- [x] **Description dialog ("Description of …")** · All · bar or menu → Describe · `src/App.tsx` (`describe-dialog`)
- [x] **Delete and undo confirmations on the board** · All · Del key · announcements only; check feedback is visible
- [x] **Frames on the board (and frame names)** · All · add a Frame · `src/canvas/svg/objects.tsx`, `src/doc/frames.ts`

## Batch 4: Writing, drawing and picture tools

- [x] **Batch 4 done** (all items ticked and its checks pass)

Tools that put freeform content on the board. Together because they share the style bar, placement, and the "where does it go" flow.
**Shared:** Batch 3 handles and bar, `src/ui/Placement.tsx`, style controls. **Depends on:** 1 to 3.
**Check:** e2e `sticky-notes`, `text-box`, `glossary`, `glossary-cards`, `pictures`, `background`, `templates`, `add-object-menu`; unit `src/canvas/svg/drawing.test.ts`, `erasing.test.ts`, `pen.test.ts`, `textLayout.test.ts`, `ui/glossary/*.test.tsx`, `ui/gestures.test.ts`, `ui/twoFingers.test.ts`.

- [x] **Select tool** · All · dock or `S` · `src/ui/tools.tsx`, `SvgCanvas.tsx` · hint: click, Shift-click, drag, Alt, F6
- [x] **Move (hand) tool** · All · dock · same · hint: drag, scroll or pinch
- [x] **Placement prompt layer (ghost and "click where it goes")** · All · after picking a placing tool · `src/ui/Placement.tsx` · Enter puts it in the middle; Esc cancels · SW and DW
- [x] **Rectangle, Diamond, Oval, Arrow, Line tools** · All · Shapes · `SvgCanvas.tsx`, `shapes.ts` · Shift for even sides or 45°
- [x] **Pen** · All · dock · `pen.ts`, `strokeWidths.ts` · widths, colors; stylus-only option
- [x] **Highlighter** · All · dock · same · translucent; no fill
- [x] **Eraser** · All · dock · `erasing.ts` · erases pen drawings only
- [x] **Text tool and text editor** · All · dock → Text · `src/canvas/svg/TextEditor.tsx`, `textLayout.ts` · plain and wrapping boxes, formula inside text (Alt+=), Esc done
- [x] **Sticky note and note editor** · All · dock → Note · `TextEditor.tsx`, `objects.tsx` · colors; drag for bigger
- [x] **Sticker** · T on marking boards · Add → Stickers · `src/doc/stickers.ts`, `src/ui/stickerIcons.ts` · Well done, Good effort, Great thinking, Check this, Nearly there, Neat work; move and delete only · VO
- [x] **Picture (from a file, paste, drop)** · All · Add → Picture, Ctrl+V, drag in · `src/ui/pictures.ts`, `SvgCanvas.tsx` · too big or wrong-type messages; alt text prompt; Replace picture
- [x] **Template objects (Coordinate plane, Graph paper, Number line, Frayer model, Cornell notes, others)** · T (teacher mode) · Add → For teachers · `src/doc/templates.ts`, `addObject.ts` · locked background
- [x] **Worksheet import (PDF pages)** · T · Add → For teachers → Worksheet, Pages menu · `src/ui/worksheet.ts`, `worksheetPicker.ts`, `src/doc/worksheet.ts` · "Reading page N of M", password/damaged PDF, too many pages
- [x] **Locked background and "Unlock the background"** · T · Pages menu or voice · `src/App.tsx`, `PageControls.tsx` · key hint "background"
- [x] **Glossary dialog** · All · menu → Glossary · `src/ui/glossary/GlossaryDialog.tsx` · search, definitions, pictures, example, Read aloud, no-match state
- [x] **Glossary word popovers in hints and text** · All · tap a dotted word · `src/ui/glossary/GlossaryText.tsx` · "what does it mean?"
- [x] **Glossary card picker** · All · Add → Glossary card, or "Change word" · `src/ui/glossary/GlossaryCardPicker.tsx`, `GlossarySearch.tsx` · add vs change word
- [x] **Glossary card on the board** · All · · `objects.tsx`, `GlossaryPicture.tsx` · diagrams (lines, parabolas, number lines, mapping) read by SR
- [x] **Frame object** · All · Add → Frame · `objects.tsx` · empty and filled

## Batch 5: Math editors (equations, systems, calculator, tables, grid math)

- [x] **Batch 5 done** (all items ticked and its checks pass)

The in-place math editors and their Details sections. They share the math field, the insert keys and the big keyboard, so polish them as one family.
**Shared:** `src/ui/math/*`, `src/ui/Placement.tsx`, Batch 3. **Depends on:** 1 to 3.
**Check:** e2e `math`, `math-moves`, `math-suggestions`, `system-of-equations`, `function-system`, `calculator`, `table-editor`, `table-swap`, `table-graph`, `grid-math*`, `function-labels`, `color-terms`, `no-precision`; unit `src/ui/math/*.test.ts*`, `src/math/*.test.ts`, `src/doc/*.test.ts`, `src/ui/inspector/*.test.tsx`.

- [x] **Formula placement and inline math editor** · All · dock → Formula, or double-click an equation · `src/ui/Placement.tsx`, `src/ui/math/MathField.tsx` · empty equation, Done, Esc, "where am I" (Alt+W) · BK, VO
- [x] **Math field (shared)** · All · any math box · `src/ui/math/MathField.tsx` · show keyboard button, read-cursor button, paste math · BK
- [x] **Math insert keys (fraction, power, root, pi, piecewise)** · All · under math boxes · `src/ui/math/InsertKeys.tsx`
- [x] **System of equations editor** · All · Function flyout or double-click a system · `src/ui/SystemEditor.tsx` · Add/Delete function, Done · BK
- [x] **Equation on the board (rendered)** · All · · `src/ui/math/EquationView.tsx`, `canvas/svg/MathLayer.tsx`, `mathPicture.tsx` · color-coded terms; "Empty equation"; rich error for bad input
- [x] **Details: Equation editor ("Add a second equation")** · All · Details · `src/ui/inspector/EquationEditor.tsx`
- [x] **Details: System editor ("Make it one equation")** · All · Details · `src/ui/inspector/SystemDetails.tsx`
- [x] **Details: "Words in this equation" and listen/copy (LaTeX, MathJSON)** · All · Details · `src/ui/inspector/SolveSection.tsx` · copy buttons
- [x] **Details: braille (Nemeth) show, copy, warning** · All · Details · `src/ui/inspector/BrailleSection.tsx`, `src/braille/nemeth.ts` · loading, "Not yet checked by a transcriber"
- [x] **Calculator on the board** · All · Add → Calculator · `src/ui/CalculatorEditor.tsx`, `canvas/svg/objects.tsx` · DEG/RAD, history lines, error sums, size changes
- [x] **Calculator-off note** · S (class rule) · a locked calculator · `canvas/svg/CalculatorOffNote.tsx`, `src/ui/classRules.ts` · "Your teacher has turned the calculator off."
- [x] **Details: calculator** · All · Details · `src/ui/inspector/CalculatorDetails.tsx`
- [x] **Table editor on the board** · All · Add → Table, double-click a table · `src/canvas/svg/TableEditor.tsx` · row and column menus, Clear table, Details, Done, Read aloud, y column filled from a graph, heading cells
- [x] **Details: table** · All · · `src/ui/inspector/TableDetails.tsx` · Edit table, Rows, Columns
- [x] **Grid math on the board (writing and reading)** · All · Add → Grid math · `canvas/svg/GridMathEditor.tsx`, `gridMathView.tsx`, `gridMathDraw.tsx`, `src/ui/math/gridSteps.ts` · one term per box, Space/Enter/arrows
- [x] **Grid math tools bar (Move term, Delete box)** · All · while editing · `canvas/svg/GridMathMove.tsx`
- [x] **Grid math move mode (Pick up, spots, Place here, Cancel)** · All · Alt+M or "pick up" · `GridMathMove.tsx` · ghost, source, spot highlights · SW and DW: the main way

## Batch 6: Graphs, number lines and interactive graphing

- [x] **Batch 6 done** (all items ticked and its checks pass)

Everything about plotting, including the full-screen graphing mode.
**Shared:** Batch 5 math fields, `src/ui/math/*`, `src/ui/graphing/*`, mode shell (`ModeCorners`, `ModeDock`, `ModePanel`, `ModeTop`). **Depends on:** 1 to 5.
**Check:** e2e `graphing`, `graphing-gaps`, `graph-grid`, `special-points`, `sound`, `read-aloud`, `function-row`, `link-function`, `mode-flyouts`, `graphs-laptop`; unit `src/ui/graphing/*.test.ts`, `src/math/plot.test.ts`, `pieces`, `sonify`, `numberLine*`, `src/ui/inspector/GraphSound.test.tsx`.

- [x] **Graph placement and graph edit panel** · All · dock → Graph, double-click a graph · `src/ui/GraphEditPanel.tsx` · function rows, x>, y=, Listen/Stop, "Move points", sliders appear; phone centers the graph
- [x] **Function rows (color with solid/dashed, keyboard, read out, delete)** · All · in graph editor · `src/ui/math/FunctionRow.tsx` · color never the only cue
- [x] **Sliders and exact value box** · All · graph editor and graph · `src/ui/math/GraphSliders.tsx`, `SliderRow.tsx`
- [x] **Graph on the board (axes, curves, points, shading)** · All · · `src/ui/math/GraphView.tsx`, `GraphPlot.tsx`, `PlanePieces.tsx`, `PiecewiseMarks.tsx` · axis numbers, sound cursor, dark theme text (a known weak spot)
- [x] **Number line on the board** · All · dock → Number line · `src/ui/math/NumberLineView.tsx`
- [x] **Details: graph functions, sliders, points** · All · Details · `src/ui/inspector/GraphEditor.tsx` · no points yet
- [x] **Details: graph view (range, zoom, move, Make square) and look (line width, numbers)** · All · Details · `GraphEditor.tsx`
- [x] **Details: graph linked items ("Unlink from graph")** · All · Details · `GraphEditor.tsx` (`GraphLinked`)
- [x] **Graph sounds: play each function, say each point** · All · Details → Listen · `src/ui/inspector/GraphSound.tsx`, `src/audio/graphSound.ts` · "can't play sounds", "Can't be played"
- [x] **Graph explorer and special points (keyboard)** · All · Details · `GraphSound.tsx` · SR
- [x] **Number line sounds and explorer** · All · Details · `GraphSound.tsx`
- [x] **Details: pieces editor for lines, segments, shading** · All · Details · `src/ui/inspector/PiecesEditor.tsx` · none-yet states, closed/open dot
- [x] **Details: number line pieces (points, segments, rays)** · All · Details · `PiecesEditor.tsx`
- [x] **Interactive graphing mode: top bar, Done, Read graph, Stop** · All · Graph menu/panel "Move points" or command · `src/ui/graphing/InteractiveGraphing.tsx`, `shell/ModeTop.tsx`, `ModeCorners.tsx` · Escape also goes back
- [x] **Interactive graphing dock (Select, Move and zoom, points, lines, shade, segment, ray)** · All · in the mode · `graphing/graphingTools.tsx`, `shell/ModeDock.tsx` · descriptions under tool names
- [x] **Interactive graphing piece options menu** · All · tap a piece or Enter · `src/ui/graphing/PieceMenu.tsx` · Closed/Open, Solid/Dashed, ends, color, delete
- [x] **Interactive graphing sliders panel** · All · Sliders button · `InteractiveGraphing.tsx`, `shell/ModePanel.tsx`
- [x] **Interactive graphing drag readout** · All · while dragging · `graphing/dragReadout.ts` · announced and shown

## Batch 7: Geometry mode

- [x] **Batch 7 done** (all items ticked and its checks pass)

A large mode of its own (biggest single file), with its own dock and panels.
**Shared:** mode shell from Batch 6; `src/ui/geometry/*`. **Depends on:** 1 to 3, 6.
**Check:** e2e `geometry*`, `modes`, `mode-flyouts`, `graphs-laptop`; unit `src/ui/shell/modeLayout.test.ts`, `menuPlace.test.ts`, `src/ui/base/menuBeside.test.ts`, `src/ui/geometry/marksLayout.test.ts`, `src/math/geo*.test.ts`, `src/voice/geometryCommands.test.ts`.

- [x] **Geometry placement and geometry on the board** · All · dock → Geometry, double-click · `src/ui/geometry/GeometryView.tsx` · shown with or without grid
- [x] **Geometry mode shell (heading, Done, Read shape/shapes, Snap and labels)** · All · double-click a geometry, Details → Open geometry · `src/ui/geometry/GeometryMode.tsx`
- [x] **Geometry dock: Select, Move and zoom, Triangle, Quadrilateral, Pentagon, Hexagon, Polygon, Circle, Line, Measure** · All · in the mode · `geometry/geometryTools.tsx`, `shell/ModeDock.tsx` · flyouts; at the side on a laptop
- [x] **Constructions flyout (midpoint, perpendicular, parallel, angle bisector, center, foot, square)** · All · dock → Construct · `geometryTools.tsx`, `ModeDock.tsx`
- [x] **More shapes panel (Triangles, Quadrilaterals, Polygons)** · All · dock → More shapes · `src/ui/geometry/MoreShapes.tsx`
- [x] **Figure actions bar (Show, Style, Reset, Exact…, Duplicate, Delete)** · All · select a shape · `src/ui/geometry/FigureMenu.tsx` · reset angles/sides/snap, free shape
- [x] **Exact sizes popup ("Sizes of …", "Make it")** · All · Exact… · `src/ui/geometry/DimensionChips.tsx`, `ExactPanel.tsx` · invalid input help
- [x] **Side and angle label editor** · All · Enter or tap a measurement · `src/ui/geometry/LabelEditor.tsx` · set length/angle, write instead, hide/show, arcs, ticks, keep middle still
- [x] **Snap and labels panel** · All · button · `src/ui/geometry/SnapPanel.tsx` · Snap to grid, whole sides, whole angles, edges; letters, sides, angles, coordinates, bold axes, text size; Ctrl suspends
- [x] **Scale, Measures, Marks by hand panel sections** · All · Details/figure panel · `src/ui/geometry/FigureTools.tsx`
- [x] **Turn, flip, slide, dilate section** · All · · `FigureTools.tsx` (`TransformSection`)
- [x] **Corners, circle radius/arc and Compare sections** · All · · `FigureTools.tsx`
- [x] **Canvas overlays (measurements, angle marks, badges, bisector halves, crossings)** · All · · `GeometryMarks.tsx`, `GeometryExtras.tsx` · overlapping labels, text size
- [x] **Details: geometry (background, units, vertices, Open geometry)** · All · Details · `src/ui/inspector/GeometryDetails.tsx` · no shapes yet

## Batch 8: Step-by-step solving, algebra tiles, X-box

- [x] **Batch 8 done** (all items ticked and its checks pass)

The three "work through it" tools; each takes over the screen or the object and has its own bar.
**Shared:** math fields (Batch 5), mode shell (Batch 6). **Depends on:** 1 to 6.
**Check:** e2e `solving`, `solving-access`, `step-by-step`, `algebra-tiles`, `tile-mode`, `tile-access`, `tile-link`, `tile-pickup`, `tiles-laptop`, `x-box`, `question-box`; unit `src/ui/solving/SolveSteps.test.tsx`, `src/ui/tiles/*.test.ts`, `src/doc/tile*`, `xbox`, `src/math/solving.test.ts`.

- [x] **Step-by-step solving screen (steps, next line, Check)** · All · Details → Start step by step, command, voice · `src/ui/solving/SolveSteps.tsx` · two sides, system, relation menu, right/not yet marks, taken back lines, "Change the equation…"
- [x] **Step-by-step hints ("Hint", "Another hint", "Show me the next step")** · All unless the teacher turns hints off · in solving · `SolveSteps.tsx` · hint count; "Hints are off in Settings."
- [x] **Step-by-step tool bar (Previous step, Read, More: Back to start, signs)** · All · · `SolveSteps.tsx` · one bar with Done at its end; Check is on the line · BK
- [x] **Details: "Start step by step" / "Go on" / "Take away the steps"** · All · Details · `src/ui/inspector/SolveSection.tsx`
- [x] **Algebra tiles mat on the board** · All · Add → Algebra tiles · `canvas/svg/tileDrawing.tsx`, `objects.tsx` · "No tiles yet"; Plain mat, Equation mat, Area frame
- [x] **Tile mode (tray, mat, "Tiles say …", totals)** · All · Enter on a mat · `src/ui/tiles/TileMode.tsx` · tools at the side on a laptop, drag or tap, selection, Read tiles, Stop · VO, SW, DW
- [x] **Tile actions (Flip F, Rotate R, Delete, Take away)** · All · select a tile · `TileMode.tsx`, `tiles/tileBarPlacement.ts`
- [x] **Zero pairs (highlight, "Remove zero pairs")** · All · in tile mode · `TileMode.tsx`
- [x] **Tile put-here targets (keyboard and switch placement)** · All · pick up a tile · `TileMode.tsx`
- [x] **Tile link status with an equation** · All · mats made from an equation · `src/doc/tileLink.ts`
- [x] **X-box object and Details (boxes, +1/−1, Hint, Write factored form, Clear)** · All · Show as → An X-box, or Add · `src/ui/inspector/XBoxDetails.tsx`, `canvas/svg/objects.tsx` · "Factored form: …", empty boxes
- [x] **Question box on a board (a class question placed on it)** · S, T · assignment boards · `canvas/svg/QuestionBoxView.tsx`, `src/doc/questionSlot.ts` · "Enter into the question" (content in Batch 13 and 17)

## Batch 9: Accessibility input surfaces

- [x] **Batch 9 done** (all items ticked and its checks pass)

Voice, switch scanning, dwell, the big keyboard, read aloud and braille. They sit over every screen, so do them after the screens have settled and re-check them on every earlier batch.
**Shared:** `src/access/*`, `src/voice/*`, `src/audio/*`, `src/ui/math/bigKeyboard*`. **Depends on:** 1 to 3 (and re-check 4 to 8).
**Check:** e2e `switch-scanning`, `switch-scanning-board`, `dwell`, `voice`, `voice-color`, `command-box`, `big-keyboard`, `big-keyboard-layout`, `eye-gaze-layout`, `access-laptop`, `read-aloud`, `read-parts`, `braille`, `a11y`; unit `src/access/*.test.ts`, `src/voice/*.test.ts`, `src/audio/*.test.ts`; manual `docs/screen-reader-checklist.md`.

- [x] **Voice input mic button** · All · top left or `Shift+Space` (hold, or tap to toggle) · `src/ui/VoiceControls.tsx` (`VoiceButton`) · off, listening, unsupported, permission denied
- [x] **Voice strip / pill ("Speak now", "Heard …", Dismiss)** · All · while listening · `VoiceControls.tsx` (`VoiceStrip`), `MicMeter.tsx` · floats above the dock on phones
- [x] **Command field as the voice readout** · All · wide screens · `CommandField.tsx`
- [x] **Voice command help** · All · "what can I say" or Keyboard shortcuts → Voice commands · `src/ui/ShortcutsDialog.tsx`, `src/voice/commands.ts` · off notice, search, no-match
- [x] **Switch scanning ring, levels and panel (Back, Exit scanning)** · All · Settings → Switch scanning · `src/ui/shell/ScanPanel.tsx`, `src/access/scanning.ts`, `useScanning.ts`, `scanState.ts` · stopped state, one and two switches
- [x] **Switch typing panel (Done typing, Keyboard)** · All · switch scanning in a text box · `ScanPanel.tsx` (`TypingPanel`), `access/typing.ts`
- [x] **Dwell ring and dwell keyboard panel** · All · Settings → Dwell to click · `src/access/dwell.ts`, `useDwell.ts`, `ScanPanel.tsx` (`DwellKeyboardPanel`)
- [x] **Big math keyboard (ABC, 123, Math tabs, suggestions row)** · All · automatic with scanning or dwell, or Settings → On-screen math keyboard · `src/ui/math/BigKeyboard.tsx`, `bigKeyboardKeys.ts`, `keyboardPolicy.ts` · phone, landscape, very short screens
- [x] **Standard math keyboard (MathLive)** · All · keyboard button on a math box · `MathField.tsx`, `math/mathlive-setup.ts`, `src/index.css` · theming; Graph tool stays chosen after Return (known weak spot)
- [x] **Reading strip (part N of M, previous, repeat, next, stop)** · All · Read aloud · `src/ui/ReadingStrip.tsx`, `src/audio/parts.ts`
- [x] **Voice notices (no voice, online voice unreachable, Choose a voice)** · All · Read aloud on a device with no voice · `ReadingStrip.tsx` (`VoiceNotice`)
- [x] **Single-letter tool shortcuts and keyboard navigation** · All · keys · `src/ui/keys.ts`, `regions.ts`, `App.tsx` · can be turned off
- [x] **Screen reader reading of every screen** · All · NVDA/VoiceOver · `docs/screen-reader-checklist.md`

## Batch 10: Settings, help, printing and files

- [x] **Batch 10 done** (all items ticked and its checks pass)

Dialogs about the app itself and what leaves it. Do after 9, because Settings describes the features above.
**Shared:** Dialog, `src/ui/settings/parts.tsx`, Switch, SegmentedControl. **Depends on:** 1, 2, 9.
**Check:** e2e `settings-dialog`, `profiles`, `shortcuts-dialog`, `dialog-phone`, `print`, `worksheet`, `offline-open`; unit `src/settings/*.test.ts`, `src/ui/ShortcutsDialog.test.tsx`, `src/ui/print.test.ts`.

- [x] **Settings dialog (section list and Back on phones, Reset all settings and its Undo)** · All · the gear → All settings · `src/ui/SettingsDialog.tsx` · remembers last section
- [x] **Settings: Look and text** · All · · `LookSettings.tsx` · theme, text size, sizes, font, motion, color-coded terms
- [x] **Settings: Reading aloud (speed, voice lists, online-voice warning, word highlight, Try it)** · All · · `src/ui/settings/ReadingSettings.tsx`, `src/ui/voicePicker.ts` · no voice, can't read aloud
- [x] **Settings: Voice input (commands, hold/tap, privacy note)** · All · · `VoiceSettings.tsx`
- [x] **Settings: Microphone (device, sensitivity, test meter)** · All · · `VoiceSettings.tsx` (`MicTest`), `MicMeter.tsx` · permission not yet given, unplugged mic
- [x] **Settings: Keyboard (letters, key hints, math keyboard, suggestions, See all)** · All · · `BoardSettings.tsx`
- [x] **Settings: Switches and dwell (scanning with its speed, keys and typing mode, dwell, repeated press)** · All · · `SwitchSettings.tsx` · "Press a key" capture, Cancel
- [x] **Settings: Board and drawing (stylus only, snap to grid, wires, wire letters)** · All · · `BoardSettings.tsx`
- [x] **Settings: Graphs and geometry (graph sounds)** · All · · `BoardSettings.tsx`
- [x] **Settings: Graphs and geometry (measurements, right angles)** · All · · `BoardSettings.tsx`
- [x] **Settings: Step by step (teacher switches: marks, hints)** · All (marked "For teachers") · · `BoardSettings.tsx`
- [x] **Settings: Profiles (make, rename, use, stop, delete and undo, bring back ready-made)** · All · · `ProfilesSettings.tsx` · none yet, none in use
- [x] **Settings: Privacy** · All · · `AboutSettings.tsx` · link "What is stored and who can see it" (new tab)
- [x] **Settings: About** · All · · `AboutSettings.tsx` · AGPL, source, license; "Plans and prices for classes" (preview only)
- [x] **Keyboard shortcuts help** · All · `?`, menu · `src/ui/ShortcutsDialog.tsx` · search, Keys/Voice, Tools, Everywhere, Outline, With selection, In modes, "letters are off" notes, no-match
- [x] **Print dialog (the paper, this page / all, blank worksheet)** · All; worksheet for T · menu → Print · `src/ui/PrintDialog.tsx`, `canvas/svg/PrintSheet.tsx`, `printRequest.ts`
- [x] **Printed page output (footer, name/date line)** · All · browser print · `src/ui/print.ts`, `canvas/svg/BoardStill.tsx`, `boardPicture.ts`, `src/index.css` (`@media print`) · blank worksheet, dark theme prints light
- [x] **Open file (file picker, result messages)** · All · menu → Open file · `src/App.tsx`, `src/persistence/file.ts` · invalid file, same as board
- [x] **Save file (download) and its message** · All · menu · `src/persistence/file.ts`
- [x] **Copy as picture / paste / clipboard messages** · All · object menu, Shift+Alt+C · `canvas/svg/boardActions.ts`, `clipboard` · clipboard blocked

## Batch 11: Class area shell and shared class pieces

- [x] **Batch 11 done** (all items ticked and its checks pass)

The frame every class screen shares, and the few building blocks (Screen, Confirm, Problem, lists). Fix it before any class page. Preview only, as are all batches below.
**Shared:** `src/class/screens/ui.tsx`, `words.ts`, `notice.ts`, `Display.tsx`, `ClassApp.tsx`; the base components of Batch 1. **Depends on:** 1, 2.
**Check:** e2e-class `header`, `classes`, `access`, `device`, `class-panel`, `class-chunk`, `no-license`, `tiers`; unit `src/class/logic/router.test.ts`, `logic/leave.test.ts`, `src/freeApp.test.ts`; `e2e/public-site`. Screenshot: header with a long school name, a Screen with a list, a Confirm.

- [x] **Class header (Back to the board, Classes, Assignments, My boards, Caseload, Admin, school name(s), Invitations, Licenses, Display, Your account)** · T, Adm, CM, O; less for S · every `/class` page · `src/class/screens/Header.tsx` · signed-out, student-only, demo, "Back to my classes"
- [x] **Current-page marking in the header** · signed in · · `ui.tsx` (`Go`, `aria-current`) · not color alone
- [x] **"Test site: made-up students only" line** · preview · top of class pages · `ClassApp.tsx`
- [x] **Display settings dialog (theme, text size, button size, font)** · all class visitors and S · header → Display settings · `src/class/screens/Display.tsx` · same settings as the board
- [x] **Your account dialog** · signed in · header → Your account · `Account.tsx`, `Billing.tsx` (`Payment`) · name and email; student's class list; unsent-changes warning; Sign out / everywhere; Delete my account…
- [x] **Screen heading, loading page and page title** · all class pages · · `ui.tsx` (`Screen`, `Loading`) · focus moves to the heading
- [x] **Problem message with Try again** · all · any failed request · `ui.tsx` (`Problem`, `Banner`), `words.ts` (`FAILURES`) · offline, signed out, forbidden, not found, rate limited, conflict, full, locked, license ended, internal
- [x] **Confirm dialog** · all · destructive actions · `ui.tsx` (`Confirm`) · busy, failure inside
- [x] **Select and Name field** · all · forms · `ui.tsx` (`Select`, `NameField`)
- [x] **Lists, rows and links styles** · all · · `ui.tsx` (`LIST`, `ROW`, `LINK`, `PRIMARY_LINK`) · rows wrap; long names
- [x] **One-time notice carried to the next screen (e.g. "Class deleted.")** · T · after delete · `src/class/screens/notice.ts`, `ui.tsx`
- [x] **Leave without saving? dialog** · T, S · leaving with unsaved marks or changes · `src/class/screens/LeaveGuard.tsx` · Stay / Leave without them
- [x] **"There's nothing at this address" page** · signed in · bad URL · `ClassApp.tsx`
- [x] **Class panel over the board (stuck, away, pause, open class page, all classes)** · T · board → Class button · `src/class/screens/panel/ClassPanel.tsx`, `words.ts` · loading, no running classes, no one on AbleMath, paused, several classes (picker), phone drawer
- [x] **Teacher's screen read-only controls** · T · a class whose license ended · `keeping/readOnly.tsx`, `useReadOnly.ts` · controls disabled with a reason

## Batch 12: Teacher class pages: classes, students, joining, people, settings

- [x] **Batch 12 done** (all items ticked and its checks pass)

The day-to-day roster work, all reached from the class tabs, sharing lists, dialogs and confirms.
**Shared:** Batch 11; `JoinWays.tsx`, `CardSheet.tsx`. **Depends on:** 11.
**Check:** e2e-class `classes`, `students`, `people`, `join`, `joining`, `keeping`, `retention`; unit `class/logic/joining.test.ts`, `keeping.test.ts`, `logic.test.ts`, `classDownload.test.ts`.

- [x] **Your classes list ("Classes I teach", "Classes I'm in")** · T, CM, S-with-account · `/class` · `Classes.tsx` · none yet, loading, ended classes, student-only, teach-with-AbleMath offer
- [x] **New class page and class form** · T · New class · `Classes.tsx` (`NewClass`, `ClassFields`), `logic/newClass.ts` · school picker or own space, trial note with "18 or older" box, "You can't make classes"
- [x] **Trial days left / access ended notice** · T in own space · on Classes · `TierNotice.tsx`, `planWords.ts` · subscribe button; "Thanks — your plan starts in a moment."
- [x] **Class page header and tabs (Work, Live, Goals, Students, Joining, People, Class settings, Access log)** · T, CoT, CM, Adm (fewer tabs) · `/class/:id` · `ClassPage.tsx`, `TabRow.tsx` · ended class banner, admin-only banner with "Back to the admin page", could-not-open
- [x] **Read-only (license ended) and year-end warning banners** · T · class page · `keeping/readOnly.tsx`, `keeping/Warning.tsx` · Hide for today, Download
- [x] **Students tab (grid of students, a menu on each)** · T · `/class/:id` · `Students.tsx` · none yet, Google-linked and school-email lines
- [x] **A student's menu (cards and code, supports, case managers, record, rename, take out, delete)** · T · the ⋯ on their card · `Students.tsx`
- [x] **Rename student dialog** · T · · `Students.tsx` (`Rename`)
- [x] **Case managers for a student dialog** · T in a school or district · · `Students.tsx` (`CaseManagers`) · none yet, unknown email
- [x] **Unlink Google account / remove school email confirm** · T · · `Students.tsx` · key hint "unlink"
- [x] **Take out of class / Delete student confirms** · T · · `Students.tsx` · "only class" rule
- [x] **Add students (type names or CSV file)** · T · Students → Add students, `/class/:id/add` · `AddStudents.tsx` · layout help, count, duplicates, too many, refused emails, "can't be added", how the names were read (`ReadAs`)
- [x] **Possible matches with students you already teach** · T · after Add · `AddStudents.tsx` · radio groups
- [x] **Supports dialog (time, hints, calculator, fewer questions)** · T, CM · student actions or caseload · `assignments/Supports.tsx` · read-only view, changed-by-someone-else
- [x] **Ways to join dialog (card, code, personal code)** · T · student → join ways · `JoinWays.tsx` · shown-once codes, stop old
- [x] **Joining tab: intro and personal codes** · T · `/class/:id/joining` · `JoiningTab.tsx` · closed class: only teachers
- [x] **Joining tab: QR cards (for shared computers, for their own devices)** · T · · `JoiningTab.tsx` (`ClassCards`) · confirm make new cards
- [x] **Cards to print sheet and QR picture** · T · after making cards · `CardSheet.tsx`, `QrPicture.tsx` · "can't be shown again", "Making the code…", print layout, no students
- [x] **Class code (start, stop, show large dialog)** · T · Joining · `JoiningTab.tsx` (`ClassCode`) · none running, expiry
- [x] **Waiting to join list (Let in, Not this class)** · T · Joining · `JoiningTab.tsx` (`Waiting`) · nobody, already your student
- [x] **When each student last joined (Look again, Sign out everywhere)** · T · Joining · `JoiningTab.tsx` (`LastJoined`)
- [x] **People tab (co-teachers, remove)** · T, CoT, Adm · `/class/:id/people` · `People.tsx` · own space: "co-teachers need a school license", See plans
- [x] **Add a co-teacher dialog** · T · People · `People.tsx` (`AddPerson`) · unknown email
- [x] **Case manager requests (Approve / Decline)** · T, Adm · class page · `Requests.tsx`
- [x] **Class settings: name and dates** · T · `/class/:id/settings` · `ClassPage.tsx` (`Settings`) · conflict, saved
- [x] **Class settings: move to a school** · T with own class · · `MoveClass.tsx` · confirm
- [x] **Class settings: class list download, end, reopen, delete** · T · · `ClassPage.tsx` · three confirms
- [x] **Download the class (zip progress)** · T · settings, warnings · `keeping/Download.tsx` · progress, what couldn't be put in, failed, cancel
- [x] **Download one student's record** · T, CM · student actions, caseload · `keeping/Download.tsx` (`DownloadRecord`)
- [x] **Access log tab** · T, CoT, Adm · `/class/:id/access-log` · `ClassPage.tsx`, `keeping/AccessLog.tsx`, `keeping/words.ts` · filter, loading, empty, Load more

## Batch 13: Assignments and questions (teacher authoring)

- [x] **Batch 13 done** (all items ticked and its checks pass)

Making an assignment, its board, its form, giving it to a class. They share the question editor and card.
**Shared:** Batches 3, 5, 11; `questions/*`. **Depends on:** 1 to 6, 11.
**Check:** e2e-class `assignments`, `questions`, `share`; unit `class/logic/assignments/*.test.ts`, `questions/questions.test.ts`, `screens/questions/QuestionCard.test.tsx`; `e2e-class/page/questions.tsx`.

- [x] **Assignments list (New, ready-made, options)** · T · `/class/assignments` · `assignments/AssignmentList.tsx` · none yet, offline, device-only list, loading
- [x] **New / Rename assignment dialog (title, folder)** · T · list · `AssignmentList.tsx` (`Naming`)
- [x] **An assignment's menu (questions, settings, give, rename, duplicate, delete)** · T · the ⋯ on its card · `AssignmentList.tsx`
- [x] **Delete assignment dialog ("and the students' work")** · T · · `AssignmentList.tsx` (`Deleting`)
- [x] **Ready-made sets dialog (Algebra 1 drafts)** · T · Ready-made sets · `assignments/ReadyMade.tsx` · "These are drafts" warning
- [x] **Assignment page tabs (Questions, Settings, Give to a class) and Open the board** · T · `/class/assignment/:id` · `assignments/AssignmentScreen.tsx` · could not open
- [x] **Assignment board (teacher mode, New question)** · T · · `assignments/AssignmentBoard.tsx` · menu: settings, form, give, all; warning; per-object "Students can move and change this"
- [x] **About this assignment dialog** · T · · `AssignmentBoard.tsx`
- [x] **Save warnings and notes (Not saved, Not sent, Sign in, Save a copy)** · T · offline or full · `boards/SaveNote.tsx`, `assignments/words.ts`
- [x] **Changed in two places (keep this / other / both)** · T · conflict · `assignments/Problems.tsx`
- [x] **Not on the board / empty boxes fix-up** · T · · `Problems.tsx`
- [x] **Questions of an assignment in a list (order, edit, remove, add)** · T · `/form` · `assignments/Form.tsx` · no questions, remove confirm
- [x] **Assignment settings form (when checked, tries, points, due date, lock, test, shuffle, numbers, time limit)** · T · `/settings` · `assignments/SettingsForm.tsx`, `DateField.tsx`
- [x] **Give to a class (class, who, due date, fewer questions)** · T · `/give` · `assignments/Give.tsx` · no class yet, not given
- [x] **"What a student will see" example dialog** · T · Give · `Give.tsx` (`Example`)
- [x] **Question editor dialog (kind, question, points, right answer, parts)** · T · New question, Edit · `questions/Editor.tsx` · problems list "to fix before saving", Cancel/Save · BK
- [x] **Editor: answer kinds (Number or equation, Multiple choice, Graph, Step by step, Table, Match or sort, Geometry, Open answer)** · T · · `Editor.tsx` (`TypeFields`, `TableFields`, `RightToggle`, `Items`)
- [x] **Editor: made-up numbers ([[a]])** · T · · `Editor.tsx` (`Numbers`)
- [x] **Editor: "What a student gets" try-it and Check** · T · · `Editor.tsx` (`TryIt`)
- [x] **Question card (teacher view: right answer, Edit, Open larger)** · T · board and form · `questions/QuestionCard.tsx`, `MakeBody.tsx`, `parts.tsx`, `slot.tsx` · scrolls, verdict chips
- [x] **Printed assignment / worksheet** · T · print · `questions/Printed.tsx`, `print.ts`
- [x] **Share a copy dialog (make, copy, new link, stop)** · T · assignment · `assignments/ShareCopy.tsx`
- [x] **Open a shared copy page** · T · `/class/copy#…` · `assignments/SharedCopy.tsx` · bad, incomplete, stopped link; sign-in first; "Making your copy…"
- [x] **Work tab: what was given, at the head of its column of marks** · T · class → Work · `assignments/Work.tsx` · nothing given
- [x] **Given work's menu (due date/lock, release answers, correct a question, add students, take back)** · T · the ⋯ at the head of its column · `Work.tsx` (`DueDialog`, `AddDialog`, confirms)

## Batch 14: Saved boards (My boards and folders)

- [x] **Batch 14 done** (all items ticked and its checks pass)

The teacher's online boards, a file-manager-like area with its own save states.
**Shared:** Batch 11; the board (2, 3). **Depends on:** 3, 11.
**Check:** e2e-class `boards`, `boards-pictures`, `offline-open`; unit `class/logic/boards/library.test.ts`, `logic/sync/*.test.ts`, `shareLink.test.ts`.

- [x] **My boards page (folder path, folder list, boards list)** · T with a license · `/class/boards` · `boards/MyBoards.tsx`, `Folders.tsx`, `BoardPicture.tsx` · none, empty folder, offline "last seen", list unfetched, "N of M used", over limit, loading
- [x] **Copy the board on this device to My boards offer** · T · first time · `MyBoards.tsx` (`LocalBoard`) · Add a copy / Not now
- [x] **New board / New folder dialogs** · T · · `MyBoards.tsx`, `Folders.tsx` (`FolderName`)
- [x] **A board's menu (rename, move, duplicate, delete)** · T · the ⋯ on its card · `MyBoards.tsx` · confirm delete
- [x] **A folder's menu (rename, move, delete)** · T · the ⋯ on its card · `Folders.tsx`
- [x] **Move to folder dialog** · T · · `Folders.tsx` (`MoveDialog`)
- [x] **"Not online any more" list (save a copy, remove from device)** · T · deleted elsewhere · `MyBoards.tsx` · confirm
- [x] **Saved board screen (board with save state)** · T · `/class/board/:id` · `boards/BoardScreen.tsx`, `SaveNote.tsx`, `status.ts`, `BoardDoor.tsx` · opening, not on device, try again, Saved online / on device / waiting to send, offline. Check the **dock wrap** known issue (Batch 2)

## Batch 15: Marking, review and replay

- [x] **Batch 15 done** (all items ticked and its checks pass)

Looking at and marking students' work.
**Shared:** Batches 3, 13; the question card. **Depends on:** 11, 13.
**Check:** e2e-class `marking`, `marks-layer`, `replay`, `student-feedback`; unit `class/logic/marking/*.test.ts`, `screens/marking/*.test.ts`.

- [x] **Marks grid (students × assignments, CSV)** · T, CM · class → Work · `marking/Grid.tsx` · Not started, Started, Handed in, Sent back, Late, offline, after the time, needs a look, no students, not given
- [x] **Marking page (one student's work: per question, points, comment, Done / Not yet)** · T, CM · grid → student · `marking/Marking.tsx` · could not open, "you can look, not mark". Fixed: the known issue of 31 Dec 2026 ("No mark ○ Done ○ Not yet": unclear which label each circle belongs to); the student before and the next one
- [x] **Whole-work mark and comment box** · T · · `Marking.tsx`
- [x] **Send back to fix / count late answers confirms** · T · · `Marking.tsx`
- [x] **Save mark indicator ("Saving…", "All marks saved")** · T · · `marking/SaveMark.tsx`
- [x] **Their board (review board with marks, stickers, notes)** · T, CM · "Open their board" `/work/:id/board` · `marking/ReviewBoard.tsx` · locked student work under, out of date, read-only, hint "marks"
- [x] **Replay their work (play, step, speed, slider)** · T, CM · `/replay` · `marking/Replay.tsx`, `logic/marking/replay.ts` · loading, cannot replay, view only

## Batch 16: Live class (teacher)

- [ ] **Batch 16 done** (all items ticked and its checks pass)

The wall of student boards and controls; time-critical, check on a phone or tablet held by a walking teacher.
**Shared:** Batches 3, 11. **Depends on:** 11, 15.
**Check:** e2e-class `live-teacher`, `live-room`, `live-boards`; unit `class/logic/live/*.test.ts`; `e2e-class/page/live.*`.

- [ ] **Live tab wall (work picker, stuck, away, boards grid)** · T, CoT · class → Live · `live/LiveTab.tsx` · for teachers only while class runs, nothing given, no students, connecting, everyone here
- [ ] **Board tile (thumbnail, state, "I'm stuck", options)** · T · wall · `live/Tile.tsx`, `logic/live/thumbs.ts` · nothing yet, doesn't have this work
- [ ] **Tile options dialog (open board, show without name, clear stuck)** · T · Options · `LiveTab.tsx`
- [ ] **Screen controls (Pause / Resume all, Stop showing, Show my board, Tools, Quick question)** · T · Live · `LiveTab.tsx`
- [ ] **Pause all screens dialog with message** · T · · `live/Controls.tsx` (`PauseDialog`)
- [ ] **Show my board dialog** · T · · `Controls.tsx` · no boards yet
- [ ] **Tools for everyone dialog (calculator, hints)** · T · · `Controls.tsx` (`ToolsDialog`)
- [ ] **Quick question dialog and live answers list** · T · · `live/Question.tsx` · show without names, close question
- [ ] **Help on a student's board (with Show help / Hide help)** · T · `/class/:id/live/:workId` · `live/HelpBoard.tsx` · opening, unavailable, their board couldn't be read, hint "help"/"liveWork"

## Batch 17: Student side

- [ ] **Batch 17 done** (all items ticked and its checks pass)

Joining, signing in as a student, their home, doing work, and what a live lesson does to their screen. Phone and shared Chromebook matter most.
**Shared:** Batches 3, 5, 9, 11, 13 (question card). **Depends on:** 9, 11, 13, 16.
**Check:** e2e-class `join`, `joining`, `scan`, `signin`, `student-accounts`, `student-home`, `student-work`, `student-work-more`, `live-student`, `device`; unit `class/logic/student*.test.ts`, `screens/student/workWords.test.ts`.

- [ ] **Join your class page (Scan card, personal code, class code; shared or own device)** · S · `/join` · `student/StudentPages.tsx` (`Ways`), `forms.tsx` · someone else signed in; codes rejected; too many tries
- [ ] **Card scanner (camera)** · S · Scan my card · `student/Scanner.tsx`, `logic/camera.ts` · camera off, denied, in use, none, try again
- [ ] **Join with a card link: "Use this card?" and "Is this your own device?"** · S · open a card link · `StudentPages.tsx` (`CardButton`, `UseCard`)
- [ ] **Waiting for your teacher** · S · after asking to join · `StudentPages.tsx` (`Waiting`) · Stop waiting, too many waiting
- [ ] **Join as your school account** · S with Google · `/class` or join · `StudentPages.tsx` (`AsAccount`), `forms.tsx` · sign-in errors, unverified email
- [ ] **Before you start notice** · S · first sign-in · `StudentPages.tsx` (`Notice`)
- [ ] **Student home ("Hello, NAME": classes, work, my own boards, join another, sign out)** · S · `/join` or `/class` as student · `StudentPages.tsx` (`Home`), `WorkList.tsx` · loading work, none, late, due, time left
- [ ] **"This class can't be opened" and unavailable / failed pages** · S · · `StudentPages.tsx` · ended or unlinked, Sign in, Back, Open my own board
- [ ] **Opening your work… screen** · S · · `StudentPages.tsx` (`OpeningWork`)
- [ ] **Student work board (questions on the board)** · S · `/join/work/:id` · `student/WorkBoard.tsx` · time shown or hidden, one at a time (previous/next), hand in, offline, not sent, sent back, locked, time up. **Known issue, 31 Dec 2026:** questions the teacher placed low open partly under the dock and controls
- [ ] **Hand in now? dialog** · S · hand in · `WorkBoard.tsx` · "can / can't change after", "Handing in…"
- [ ] **Answering: choices, writing (type, dictate, draw)** · S · question card · `questions/AnswerBody.tsx` · nothing written; empty · VO, BK
- [ ] **Answering: math box** · S · · `AnswerBody.tsx` (`MathBox`) · BK
- [ ] **Answering: graph (cursor, put/remove points)** · S · · `questions/GraphAnswer.tsx` · SW: arrows buttons
- [ ] **Answering: table, match/sort, geometry parts, step lines, measure** · S · · `AnswerBody.tsx`
- [ ] **Question card for students (Check, tries left, verdicts, read aloud, Open larger)** · S · · `QuestionCard.tsx`, `parts.tsx`, `words.ts`
- [ ] **Teacher's marks, comments and stickers on returned work** · S · work board · `WorkBoard.tsx`, `BackgroundList.tsx`, `pictures.tsx` · hidden marks
- [ ] **Paused screen ("Your teacher has paused the class")** · S · live pause · `WorkBoard.tsx` (`keeper.paused`), `App.tsx` · message, Read board, dimmed board
- [ ] **Teacher's screen view (look only) and "Back to my work"** · S · when shown · `student/ShownBoard.tsx` · teacher's help hidden until Show help; hint "shown"
- [ ] **"I'm stuck" button** · S · home and work · `student/StuckButton.tsx` · pressed state, per class
- [ ] **Quick question card** · S · when asked · `student/QuickQuestion.tsx` · close; answered
- [ ] **Student Display settings and saved boards of their own** · S · header · `Display.tsx` · own boards stay on the device

## Batch 18: Sign-in, accounts, plans and billing

- [ ] **Batch 18 done** (all items ticked and its checks pass)

Everything before and around having an account. Includes the public marketing-like pages on the preview.
**Shared:** Batch 11; `licenseWords.ts`, `planWords.ts`. **Depends on:** 11.
**Check:** e2e-class `signin`, `tiers`, `no-license`, `about-for-schools`; unit `class/logic/session.test.ts`, `tiers.test.ts`, `markdown.test.ts`.

- [ ] **Sign in to AbleMath classes** · signed out · `/class` · `Entry.tsx` (`SignIn`) · shared-computer box, refusals (not invited, unverified, stopped, failed), sign-in not set up, shared-copy return, teacher invitation note, join link
- [ ] **Make a free account (year of birth)** · signed out · under Sign in · `Entry.tsx` (`SignUp`) · choose-year error, under-13 message
- [ ] **"Classes aren't available here yet" / "couldn't be opened"** · all · · `Entry.tsx` (`Unavailable`, `Failed`)
- [ ] **Plans and prices page (Free, Individual Educator, School and District)** · anyone · `/plans` · `Plans.tsx`, `planWords.ts` · **Known issue, 31 Dec 2026:** while signed in it still says "Sign in to start a free trial" and shows no account links
- [ ] **Subscribe buttons ($60 a year / $7 a month) and age box** · T · Plans, notices · `Billing.tsx` (`Subscribe`) · tick-box error, sign in to subscribe, payment failures
- [ ] **Manage payment / refund the unused part** · subscriber · account dialog · `Billing.tsx` (`Payment`)
- [ ] **Stripe checkout and billing portal (hosted by Stripe)** · T · Subscribe · `logic/checkout.ts`, `billing.ts` · not restylable; check return to `/class?billing=done`
- [ ] **"Classes are part of the paid version" page** · anyone without a license · Class button, `/class/license` · `License.tsx` · demo button, plans, school info, sign in
- [ ] **"Ask about a school license" email link** · anyone · Plans · `logic/billing.ts` (mailto)
- [ ] **For school administrators ("Information for school review", print)** · anyone · `/class/about-for-schools` · `AboutForSchools.tsx`, `src/class/logic/markdown.ts` · long document, print layout, key hint
- [ ] **Before students use a class (school approval confirm)** · T · first class · `Approval.tsx` · test-site warning, nothing to confirm
- [ ] **A document for your administrator (read or print)** · T · Approval · `Approval.tsx` (`ApprovalDocument`) · draft notice
- [ ] **Invitations page (invite a teacher to their own space)** · O · `/class/invite` · `School.tsx` (`Invitations`, `Invites`) · bad email, nobody waiting, withdraw
- [ ] **Delete my account** · signed in · account → Delete · `keeping/DeleteAccount.tsx` · what goes and stays, blocked (only teacher or admin), type to confirm. Check the **phone key hint** known issue (Batch 2)
- [ ] **Retention notices (unused account, leaving a school: download boards, Hide for today)** · signed-in adults · top of class pages · `keeping/Notices.tsx`, `keeping/words.ts`

## Batch 19: Admin, caseload and owner pages

- [ ] **Batch 19 done** (all items ticked and its checks pass)

Roles that look across classes, all list-and-search screens.
**Shared:** Batches 11, 12. **Depends on:** 11, 12.
**Check:** e2e-class `admin-classes`, `tiers`, `access`, `people`, `retention`; unit `class/logic/tiers.test.ts`.

- [ ] **Admin home (districts and schools)** · SA, DA · `/class/admin` · `Admin.tsx` · nothing / loading
- [ ] **Admin organization page (teachers, classes, students)** · SA, DA · `/class/admin/:orgId` · `Admin.tsx` (`AdminOrganization`, `DistrictClasses`) · no classes; not an admin: "There's nothing here"
- [ ] **Admin student search and student rows (work, goals, supports, case managers)** · SA, DA · · `Admin.tsx` (`AdminStudents`) · Load more, none to show
- [ ] **Admin log** · SA, DA · · `Admin.tsx` (`AdminLog`) · refresh, nothing yet, Load more
- [ ] **Looking at a class as an admin (read-only)** · Adm · from admin · `ClassPage.tsx` · banner; disabled controls
- [ ] **School page: people (admins and members), invite, remove** · SA · header → school name · `School.tsx` · "You", confirm with consequences
- [ ] **School page: classes and staff (add a teacher, remove)** · SA · · `SchoolClasses.tsx` · no license (read-only), no teacher, ended
- [ ] **Add a teacher to a class dialog** · SA · · `SchoolClasses.tsx` (`AddTeacher`)
- [ ] **School page: access log** · SA · · `School.tsx`, `keeping/AccessLog.tsx`
- [ ] **School page: "What AbleMath stores" link** · SA · · `School.tsx`
- [ ] **Caseload page (students, requests waiting, Ask to add a student search)** · CM · `/class/caseload` · `Caseload.tsx` · not part of a school license (See plans), none yet, waiting, no name found
- [ ] **Caseload student page (classes, work, goals, supports, download, take off)** · CM · `/class/caseload/:id` · `Caseload.tsx` (`CaseloadStudent`) · not on caseload, in no class, confirm
- [ ] **Owner licenses page (find a school, switch on/change/end, tiers)** · O · `/class/licenses` · `keeping/Licenses.tsx` · first N of M, date order error, confirm end
- [ ] **License form (tier, dates, note) and district picker / make a district** · O · · `keeping/Licenses.tsx` (`LicenseForm`, `DistrictOf`, `NewDistrict`)
- [ ] **Invite an admin for a school or district, and its pending invitations (being built 31 Dec 2026)** · O · `/class/licenses`, each school and district · `keeping/Licenses.tsx` · empty, sent, withdrawn, bad email; also a district admin managing each school's People and invitations
- [ ] **School license block on the school page** · SA · school page · `keeping/Licenses.tsx` (`SchoolLicense`)

## Batch 20: Goals, reports and exports

- [ ] **Batch 20 done** (all items ticked and its checks pass)

Individual goals, their graphs and the progress report builder, including the files it produces.
**Shared:** Batches 1, 5, 6 (graph drawing), 11. **Depends on:** 11, 12.
**Check:** e2e-class `goals`; unit `class/logic/goals/*.test.ts`, `reports/*.test.ts`.

- [ ] **Goals tab (students and their goals, Open)** · T, CM · class → Goals · `goals/GoalsTab.tsx` · status words Goal met / On track / Not on track yet / Not enough data; none; no students
- [ ] **Add a goal dialog (student, goal fields)** · T, CM · · `GoalsTab.tsx` (`AddGoal`)
- [ ] **Goal form (goal, measure, out of, rubric rows, start, target, reach by, notes)** · T, CM · add or change · `goals/GoalForm.tsx` · per-measure hints and errors. **Known issue, 31 Dec 2026:** the missing "Reach it by" message shows twice
- [ ] **Goal page (header, graph, data points, links, actions)** · T, CM · `/class/:id/goals/:student/:goal` · `goals/GoalPage.tsx`, `useGoal.tsx` · ended, couldn't open; end and delete confirms; check phone key hint (Batch 2)
- [ ] **Goal graph and its words version** · T, CM · goal page, report · `goals/Graph.tsx` · no data; dark theme; SR: words
- [ ] **Data points list, add and change dialog, remove confirm** · T, CM · goal page · `goals/Points.tsx` · from a question (only help and note)
- [ ] **Linked questions and Link questions dialog** · T, CM · goal page · `goals/Links.tsx` · no work yet, none linked
- [ ] **Report builder (dates, what to include, "Now", samples, sentences)** · T, CM · goal → Make a report · `goals/ReportBuilder.tsx` · date errors, no work, loading, hint "report"
- [ ] **Report preview** · T, CM · · `goals/ReportView.tsx`
- [ ] **Printed / PDF progress report (and IEP wording)** · T, CM · Print or save as PDF · `class/logic/reports/layout.ts`, `graph.ts`, `text.ts` · page breaks, samples
- [ ] **Word document report** · T, CM · · `reports/docx.ts`, `png.ts`
- [ ] **CSV of the data** · T, CM · · `reports/index.ts`, `numbers.ts`
- [ ] **Downloaded class zip, class list CSV, marks CSV, student record zip (file contents)** · T, CM · · `class/logic/classDownload.ts`, `download.ts`, `keeping/pictures.tsx` · file names, picture pages

## Batch 21: Demo, offline, public build and static pages

- [ ] **Batch 21 done** (all items ticked and its checks pass)

Edges that are easy to miss: the demo class, what happens with no internet, what the public site shows, and the few files outside the app.
**Shared:** the whole app; **run last** as a regression pass. **Depends on:** all.
**Check:** e2e `public-site`, `hosting`, `offline-open`; e2e-class `bundle`, `offline-open`; unit `src/pwa/*.test.ts*`, `src/freeApp.test.ts`, `class/logic/demo/server.test.ts`, `security/trustedTypes.test.ts`; `npm run test:e2e-offline`.

- [ ] **Demo class banner (made-up students, Leave the demo, Plans)** · anyone on preview · `/class/demo/…` · `License.tsx` (`DemoBanner`), `logic/demo/*` · hint "demo"
- [ ] **"This isn't part of the demo" page** · demo visitors · whole board, teacher-only pages · `License.tsx` (`NotInDemo`)
- [ ] **Demo versions of every class screen (saving says "In the demo, this isn't saved.")** · demo · · `logic/demo/data.ts`, `boards.ts`, `install.ts` · check each screen for parity
- [ ] **Offline: board opens from the service worker** · All · reload with no internet · `src/pwa/start.tsx`, `sw.ts` · first visit online only
- [ ] **Offline: class screens and boards ("No internet…", waiting to send)** · T, S · · `boards/MyBoards.tsx`, `AssignmentList.tsx`, `SaveNote.tsx`, `words.ts`
- [ ] **Public build differences (no Classes menu item, Class button, Plans link; `/class`, `/join`, `/plans` show the board)** · public visitors · ablemath.app · `src/classesOn.ts`, `src/main.tsx` · check that no class word or link leaks
- [ ] **Student's shared device cleanup** · S · after the time is over · `src/persistence/studentDevice.ts` · what they see next time
- [ ] **Browser tab title, favicon and meta description** · All · tab, search results · `index.html`, `public/favicon.svg`, `ui.tsx` (title per page) · "PAGE: NAME · AbleMath"
- [ ] **Blank or unsupported browser (no storage, no speech, no JavaScript)** · All · · `index.html`, `main.tsx` · there is no `<noscript>` text
- [ ] **Hosted headers behind the pages (user-visible only as blocked content)** · All · · `public/_headers` · not UI; listed so nothing is dropped

## Index (alphabetical, with batch number)

- A document for your administrator (read or print) — 18
- About this assignment dialog — 13
- Access log tab — 12
- Add a co-teacher dialog — 12
- Add a goal dialog (student, goal fields) — 20
- Add a teacher to a class dialog — 19
- Add object button and search — 2
- Add students (type names or CSV file) — 12
- Admin home (districts and schools) — 19
- Admin log — 19
- Admin organization page (teachers, classes, students) — 19
- Admin student search and student rows (work, goals, supports, case managers) — 19
- Algebra tiles mat on the board — 8
- Answering: choices, writing (type, dictate, draw) — 17
- Answering: graph (cursor, put/remove points) — 17
- Answering: math box — 17
- Answering: table, match/sort, geometry parts, step lines, measure — 17
- App failed screen ("AbleMath stopped") — 2
- "Ask about a school license" email link — 18
- Assignment board (teacher mode, New question) — 13
- An assignment's menu (questions, settings, give, rename, duplicate, delete) — 13
- Assignment page tabs (Questions, Settings, Give to a class) and Open the board — 13
- Assignment settings form (when checked, tries, points, due date, lock, test, shuffle, numbers, time limit) — 13
- Assignments list (New, ready-made, options) — 13
- Attach points (arrows onto shapes) — 3
- Background list / "The student's work, locked" — 3
- Before students use a class (school approval confirm) — 18
- Before you start notice — 17
- Big math keyboard (ABC, 123, Math tabs, suggestions row) — 9
- Blank or unsupported browser (no storage, no speech, no JavaScript) — 21
- Board canvas and grid — 3
- Board failed screen ("The board stopped") — 2
- A board's menu (rename, move, duplicate, delete) — 14
- Board panel (drawer with List and Details tabs) — 2
- Board tile (thumbnail, state, "I'm stuck", options) — 16
- Board toast ("board notice") — 3
- Browser tab title, favicon and meta description — 21
- Button (primary, secondary, quiet, danger, icon-only) — 1
- ButtonGroup — 1
- Calculator on the board — 5
- Calculator-off note — 5
- Cannot-save warning on the board — 2
- Canvas overlays (measurements, angle marks, badges, bisector halves, crossings) — 7
- Card scanner (camera) — 17
- Cards to print sheet and QR picture — 12
- Case manager requests (Approve / Decline) — 12
- Case managers for a student dialog — 12
- Caseload page (students, requests waiting, Ask to add a student search) — 19
- Caseload student page (classes, work, goals, supports, download, take off) — 19
- Changed in two places (keep this / other / both) — 13
- Checkbox and radio rows — 1
- Class code (start, stop, show large dialog) — 12
- Class header (Back to the board, Classes, Assignments, My boards, Caseload, Admin, school name(s), Invitations, Licenses, Display, Your account) — 11
- Class page header and tabs (Work, Live, Goals, Students, Joining, People, Class settings, Access log) — 12
- Class panel over the board (stuck, away, pause, open class page, all classes) — 11
- Class settings: class list download, end, reopen, delete — 12
- Class settings: move to a school — 12
- Class settings: name and dates — 12
- "Classes are part of the paid version" page — 18
- "Classes aren't available here yet" / "couldn't be opened" — 18
- CloseButton — 1
- Color swatches, line width, fill choices — 1
- Color tokens and themes (light, dark, high contrast) — 1
- Command field as the voice readout — 9
- Command field ("What would you like to do?") — 2
- Confirm dialog — 11
- Connect to… / Disconnect dialog — 3
- Connection points, wires and wire letters — 3
- Constructions flyout (midpoint, perpendicular, parallel, angle bisector, center, foot, square) — 7
- Context bar over a selection — 3
- Context bar's line width and text style toggles (Bold, Italic, Underline) — 3
- ContextMenu (right-click / long-press) — 1
- Copy as picture / paste / clipboard messages — 10
- Copy the board on this device to My boards offer — 14
- Corners, circle radius/arc and Compare sections — 7
- CSV of the data — 20
- Current-page marking in the header — 11
- Data points list, add and change dialog, remove confirm — 20
- Delete and undo confirmations on the board — 3
- Delete assignment dialog ("and the students' work") — 13
- Delete my account — 18
- Delete this page dialog — 2
- Demo class banner (made-up students, Leave the demo, Plans) — 21
- Demo versions of every class screen (saving says "In the demo, this isn't saved.") — 21
- Description dialog ("Description of …") — 3
- Details: braille (Nemeth) show, copy, warning — 5
- Details: calculator — 5
- Details: Equation editor ("Add a second equation") — 5
- Details: Frame choice and "Put in a new frame" — 3
- Details: geometry (background, units, vertices, Open geometry) — 7
- Details: graph functions, sliders, points — 6
- Details: graph linked items ("Unlink from graph") — 6
- Details: graph view (range, zoom, move, Make square) and look (line width, numbers) — 6
- Details: number line pieces (points, segments, rays) — 6
- Details panel: header, name and description — 3
- Details panel: nothing selected / several selected — 3
- Details panel: position, size, rotation, look — 3
- Details: pieces editor for lines, segments, shading — 6
- Details: "Start step by step" / "Go on" / "Take away the steps" — 8
- Details: System editor ("Make it one equation") — 5
- Details: table — 5
- Details: web link — 3
- Details: "Words in this equation" and listen/copy (LaTeX, MathJSON) — 5
- Dialog — 1
- Display settings dialog (theme, text size, button size, font) — 11
- Download one student's record — 12
- Download the class (zip progress) — 12
- Downloaded class zip, class list CSV, marks CSV, student record zip (file contents) — 20
- Drawer — 1
- Dwell ring and dwell keyboard panel — 9
- Editing frame over an editor (Done, "also goes back") — 2
- Editor: answer kinds (Number or equation, Multiple choice, Graph, Step by step, Table, Match or sort, Geometry, Open answer) — 13
- Editor: made-up numbers ([[a]]) — 13
- Editor: "What a student gets" try-it and Check — 13
- Equation on the board (rendered) — 5
- Eraser — 4
- Exact sizes popup ("Sizes of …", "Make it") — 7
- Figure actions bar (Show, Style, Reset, Exact…, Duplicate, Delete) — 7
- File error banner — 2
- Focus mode banner (previous, next, exit) — 2
- Focus ring and focus management — 1
- A folder's menu (rename, move, delete) — 14
- For school administrators ("Information for school review", print) — 18
- Forced colors (Windows high contrast) — 1
- Form fields (text, area, number, select, heading) — 1
- Questions of an assignment in a list (order, edit, remove, add) — 13
- Formula "Function / System of equations" flyout — 2
- Formula placement and inline math editor — 5
- Frame object — 4
- Frames on the board (and frame names) — 3
- Function labels beside a graph — 3
- Function rows (color, solid/dashed, options menu, delete, keyboard) — 6
- Geometry dock: Select, Move and zoom, Triangle, Quadrilateral, Pentagon, Hexagon, Polygon, Circle, Line, Measure — 7
- Geometry mode shell (heading, Done, Read shape/shapes, Snap and labels) — 7
- Geometry placement and geometry on the board — 7
- Give to a class (class, who, due date, fewer questions) — 13
- Given work's menu (due date/lock, release answers, correct a question, add students, take back) — 13
- Glossary card on the board — 4
- Glossary card picker — 4
- Glossary dialog — 4
- Glossary word popovers in hints and text — 4
- Goal form (goal, measure, out of, rubric rows, start, target, reach by, notes) — 20
- Goal graph and its words version — 20
- Goal page (header, graph, data points, links, actions) — 20
- Goals tab (students and their goals, Open) — 20
- Graph explorer and special points (keyboard) — 6
- Graph on the board (axes, curves, points, shading) — 6
- Graph placement and graph edit panel — 6
- Graph sounds: play each function, say each point — 6
- Grid math move mode (Pick up, spots, Place here, Cancel) — 5
- Grid math on the board (writing and reading) — 5
- Grid math tools bar (Move term, Delete box) — 5
- Group selection box and group resize — 3
- Hand in now? dialog — 17
- Help on a student's board (with Show help / Hide help) — 16
- Highlighter — 4
- History island (Undo, Redo) — 2
- Hosted headers behind the pages (user-visible only as blocked content) — 21
- Icons — 1
- "I'm stuck" button — 17
- Interactive graphing dock (Select, Move and zoom, points, lines, shade, segment, ray) — 6
- Interactive graphing drag readout — 6
- Interactive graphing mode: top bar, Done, Read graph, Stop — 6
- Interactive graphing piece options menu — 6
- Interactive graphing sliders panel — 6
- Invitations page (invite a teacher to their own space) — 18
- Join as your school account — 17
- Join with a card link: "Use this card?" and "Is this your own device?" — 17
- Join your class page (Scan card, personal code, class code; shared or own device) — 17
- Joining tab: intro and personal codes — 12
- Joining tab: QR cards (for shared computers, for their own devices) — 12
- Key hint line (top center) — 2
- Keyboard movement and focus ring on objects — 3
- Keyboard shortcuts help — 10
- Leave without saving? dialog — 11
- License form (tier, dates, note) and district picker / make a district — 19
- Details button beside a selected object — 3
- Link to graph dialog — 3
- Linked questions and Link questions dialog — 20
- Lists, rows and links styles — 11
- Live tab wall (work picker, stuck, away, boards grid) — 16
- Loading states: "Loading the canvas…" and "The board isn't ready yet." — 2
- Locked background and "Unlock the background" — 4
- Logo — 1
- Looking at a class as an admin (read-only) — 19
- Main menu (the logo) — 2
- Make a free account (year of birth) — 18
- Manage payment / refund the unused part — 18
- Marking page (one student's work: per question, points, comment, Done / Not yet) — 15
- Marks grid (students × assignments, CSV) — 15
- Math field (shared) — 5
- Math insert keys (fraction, power, root, pi, piecewise) — 5
- Menu (menu button) — 1
- Mode switch (Student / Teacher) — 2
- More shapes panel (Triangles, Quadrilaterals, Polygons) — 7
- Motion — 1
- Move (hand) tool — 4
- Move to folder dialog — 14
- My boards page (folder path, folder list, boards list) — 14
- Name this page dialog — 2
- New / Rename assignment dialog (title, folder) — 13
- New board / New folder dialogs — 14
- New class page and class form — 12
- New page from template dialog — 2
- Not on the board / empty boxes fix-up — 13
- "Not online any more" list (save a copy, remove from device) — 14
- Number line on the board — 6
- Number line sounds and explorer — 6
- Object menu for locked objects — 3
- Object menu for several objects (align, arrange, frame) — 3
- Object menu ("More" / right-click) for one object — 3
- Object menu on the empty board — 3
- Offline: board opens from the service worker — 21
- Offline: class screens and boards ("No internet…", waiting to send) — 21
- One-time notice carried to the next screen (e.g. "Class deleted.") — 11
- Open a shared copy page — 13
- Open file (file picker, result messages) — 10
- Open link button — 3
- Opening your work… screen — 17
- Outline (List tab) — 3
- Outline row actions and "More" menu — 3
- Owner licenses page (find a school, switch on/change/end, tiers) — 19
- Invite an admin for a school or district, and its pending invitations — 19
- Page bar and Pages menu — 2
- Pause all screens dialog with message — 16
- Paused screen ("Your teacher has paused the class") — 17
- Pen — 4
- People tab (co-teachers, remove) — 12
- Picture (from a file, paste, drop) — 4
- Placement prompt layer (ghost and "click where it goes") — 4
- Plans and prices page (Free, Individual Educator, School and District) — 18
- Possible matches with students you already teach — 12
- Print dialog (this page / all, blank worksheet) — 10
- Printed / PDF progress report (and IEP wording) — 20
- Printed assignment / worksheet — 13
- Printed page output (footer, name/date line) — 10
- Problem message with Try again — 11
- Profile picker — 2
- Public build differences (no Classes menu item, Class button, Plans link; `/class`, `/join`, `/plans` show the board) — 21
- Question box on a board (a class question placed on it) — 8
- Question card for students (Check, tries left, verdicts, read aloud, Open larger) — 17
- Question card (teacher view: right answer, Edit, Open larger) — 13
- Question editor dialog (kind, question, points, right answer, parts) — 13
- Quick question card — 17
- Quick question dialog and live answers list — 16
- Reading strip (part N of M, previous, repeat, next, stop) — 9
- Read-only (license ended) and year-end warning banners — 12
- Ready-made sets dialog (Algebra 1 drafts) — 13
- Rectangle, Diamond, Oval, Arrow, Line tools — 4
- Rename student dialog — 12
- Replay their work (play, step, speed, slider) — 15
- Report builder (dates, what to include, "Now", samples, sentences) — 20
- Report preview — 20
- Retention notices (unused account, leaving a school: download boards, Hide for today) — 18
- Save file (download) and announcement — 10
- Save mark indicator ("Saving…", "All marks saved") — 15
- Save status line in the menu — 2
- Save warnings and notes (Not saved, Not sent, Sign in, Save a copy) — 13
- Saved board screen (board with save state) — 14
- Scale, Measures, Marks by hand panel sections — 7
- School license block on the school page — 19
- School page: access log — 19
- School page: classes and staff (add a teacher, remove) — 19
- School page: people (admins and members), invite, remove — 19
- School page: "What AbleMath stores" link — 19
- Screen controls (Pause / Resume all, Stop showing, Show my board, Tools, Quick question) — 16
- Screen heading, loading "Loading…" and page title — 11
- Screen reader announcements (live regions) — 1
- Screen reader reading of every screen — 9
- SearchMenu — 1
- Section (collapsible) — 1
- SegmentedControl — 1
- Select and Name field — 11
- Select tool — 4
- Selection box, resize and rotate handles — 3
- Send back to fix / count late answers confirms — 15
- Settings panel (gear): Theme, Text size, Buttons, All settings — 2
- Settings panel (gear): View (Simple / Advanced) — 2
- Settings: About and source code — 10
- Settings dialog (section list and Back on phones, Reset to defaults) — 10
- Settings: Drawing (stylus only, repeated press, dwell) — 10
- Settings: Geometry — 10
- Settings: Graph sounds — 10
- Settings: Keys and shortcuts (letters, key hints, math keyboard, suggestions, See all) — 10
- Settings: Look and text — 10
- Settings: Microphone (device, sensitivity, test meter) — 10
- Settings: Privacy — 10
- Settings: Profiles (make, rename, use, delete, bring back ready-made) — 10
- Settings: Reading aloud (speed, voice lists, online-voice warning, word highlight, Try it) — 10
- Settings: Step by step (teacher switches: marks, hints) — 10
- Settings: Switch scanning (speed, keys, typing mode) — 10
- Settings: Voice input (commands, hold/tap, privacy note) — 10
- Shapes flyout — 2
- Share a copy dialog (make, copy, new link, stop) — 13
- Show my board dialog — 16
- Side and angle label editor — 7
- Sign in to AbleMath classes — 18
- Single-letter tool shortcuts and keyboard navigation — 9
- Sizes and spacing (Compact, Accessible, Largest) — 1
- Skip links ("Skip to outline", "Skip to canvas") — 1
- Sliders and exact value box — 6
- Snap and labels panel — 7
- Snap guides and snap-to-grid — 3
- Standard math keyboard (MathLive) — 9
- Step-by-step hints ("Hint", "Another hint", "Show me the next step") — 8
- Step-by-step solving screen (steps, next line, Check) — 8
- Step-by-step tool bar (Previous step, Read, More: Take back, Back to start) — 8
- Sticker — 4
- Sticky note and note editor — 4
- Sticky note flyout — 2
- Stripe checkout and billing portal (hosted by Stripe) — 18
- Stroke groups ("N strokes written together") — 3
- A student's menu (cards and code, supports, case managers, record, rename, take out, delete) — 12
- Student Display settings and saved boards of their own — 17
- Student home ("Hello, NAME": classes, work, my own boards, join another, sign out) — 17
- Student work board (questions on the board) — 17
- Student's shared device cleanup — 21
- Students tab (grid of students, a menu on each) — 12
- Subscribe buttons ($60 a year / $7 a month) and age box — 18
- Supports dialog (time, hints, calculator, fewer questions) — 12
- Switch — 1
- Switch scanning ring, levels and panel (Back, Exit scanning) — 9
- Switch typing panel (Done typing, Keyboard) — 9
- System of equations editor — 5
- Table editor on the board — 5
- Tabs — 1
- Take out of class / Delete student confirms — 12
- "Teacher's help" list — 3
- Teacher's marks, comments and stickers on returned work — 17
- Teacher's screen read-only controls — 11
- Teacher's screen view (look only) and "Back to my work" — 17
- Template objects (Coordinate plane, Graph paper, Number line, Frayer model, Cornell notes, others) — 4
- "Test site: made-up students only" line — 11
- Text size stepper (A− / A+) — 1
- Text tool and text editor — 4
- Their board (review board with marks, stickers, notes) — 15
- "There's nothing at this address" page — 11
- "This class can't be opened" and unavailable / failed pages — 17
- "This isn't part of the demo" page — 21
- Tile actions (Flip F, Rotate R, Delete, Take away) — 8
- Tile link status with an equation — 8
- Tile mode (tray, mat, "Tiles say …", totals) — 8
- Tile options dialog (open board, show without name, clear stuck) — 16
- Tile put-here targets (keyboard and switch placement) — 8
- ToggleButton and ToolButton — 1
- Tool dock — 2
- Tool style bar (pen, highlighter, shapes, text) — 2
- Tools for everyone dialog (calculator, hints) — 16
- Tooltip — 1
- Top-left island (menu, board name, command field, mic) — 2
- Top-right island: Board panel button — 2
- Top-right island: Class button — 2
- Top-right island: Read aloud — 2
- Trial days left / access ended notice — 12
- Turn, flip, slide, dilate section — 7
- Type: sizes, line height, fonts — 1
- Unlink Google account / remove school email confirm — 12
- Update available notice — 2
- Voice command help — 9
- Voice input mic button — 9
- Voice notices (no voice, online voice unreachable, Choose a voice) — 9
- Voice strip / pill ("Speak now", "Heard …", Dismiss) — 9
- Waiting for your teacher — 17
- Waiting to join list (Let in, Not this class) — 12
- Way back to the board on phones — 2
- Ways to join dialog (card, code, personal code) — 12
- "What a student will see" example dialog — 13
- When each student last joined (Look again, Sign out everywhere) — 12
- Whole-work mark and comment box — 15
- Word document report — 20
- Words and tone — 1
- Work tab: what was given, at the head of its column of marks — 13
- Worksheet import (PDF pages) — 4
- Workspace picker (All tools, Elementary, Middle school, Algebra, Geometry, Precalculus and calculus, Statistics) — 2
- X-box object and Details (boxes, +1/−1, Hint, Write factored form, Clear) — 8
- Your account dialog — 11
- Your classes list ("Classes I teach", "Classes I'm in") — 12
- "Your teacher's marks" list — 3
- Zero pairs (highlight, "Remove zero pairs") — 8
- Zoom island (−, %, +, Fit all, Full screen) — 2

## Items per batch

- Batch 1 (Foundations (tokens, type and base components)): 29
- Batch 2 (App shell (top corners, menus, dock, bars, panels, hints, notices)): 35
- Batch 3 (The board and objects on it): 33
- Batch 4 (Writing, drawing and picture tools): 19
- Batch 5 (Math editors (equations, systems, calculator, tables, grid math)): 17
- Batch 6 (Graphs, number lines and interactive graphing): 18
- Batch 7 (Geometry mode): 14
- Batch 8 (Step-by-step solving, algebra tiles, X-box): 12
- Batch 9 (Accessibility input surfaces): 13
- Batch 10 (Settings, help, printing and files): 20
- Batch 11 (Class area shell and shared class pieces): 15
- Batch 12 (Teacher class pages: classes, students, joining, people, settings): 30
- Batch 13 (Assignments and questions (teacher authoring)): 25
- Batch 14 (Saved boards (My boards and folders)): 8
- Batch 15 (Marking, review and replay): 7
- Batch 16 (Live class (teacher)): 9
- Batch 17 (Student side): 22
- Batch 18 (Sign-in, accounts, plans and billing): 15
- Batch 19 (Admin, caseload and owner pages): 16
- Batch 20 (Goals, reports and exports): 13
- Batch 21 (Demo, offline, public build and static pages): 10
- **Total: 380 items in 21 batches**
