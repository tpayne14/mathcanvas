# Phase 2: motor and writing supports, and tables and equations linked to graphs

**Written:** 9 December 2026. **Last updated:** 12 December 2026 (Steps M1 to M9, G1 to G5, A1 to A5, B1 to B4, C1 and D1 done; Tracks C and D planned). **Roadmap items:** 2.1 to 2.7 (track M) and the rest of 2.9 (track G). Like [`phase1-plan.md`](phase1-plan.md), each step leaves the branch working, and a "Done" note is added to Progress as it lands.

Phase 1 is merged into `main` (9 December 2026). The owner decided the same day that Phase 2 runs in **two tracks at once**: the motor and writing supports, in the roadmap's order with 2.5 brought forward, and the rest of 2.9. Every step is built by a **Sonnet agent**, one per track, and the project manager reviews each pushed step.

**Done when:** a student who finds writing or fine movement hard can set up their profile once and then do an Algebra 1 problem (type it, solve it a step at a time, graph it) with only a switch, only dwell, or only voice. A table or an equation can be linked to a graph, and each follows the other. Axe passes in every theme at Largest, and the screen-reader checklist has a Phase 2 section.

## Ground rules

- Work on `redesign` only. If a push is rejected, `git fetch origin redesign && git merge --no-edit origin/redesign`, then push again. Never force-push, and never open a pull request unasked.
- Read `CLAUDE.md`, `docs/pm/board.md` and this file first. Claim the step under "In progress" (date, session link), push the claim, and move it to "Done" with one line when it lands.
- One step at a time. Each step ends with these passing: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test` and `npm run test:e2e -- --trace off`. Then commit, push and check CI.
- Write the step's Progress line here. Tell the project manager what the roadmap and teacher page should say; it updates and republishes them, and the prototype when the design changes.
- Design rules: tokens only. Target sizes come from `--mc-size-target`, `--mc-size-target-key` and `--mc-size-gap` in `src/design/tokens.css` (compact, accessible, and largest at 64 px). Color is never the only cue, and nothing is under 14 px.
- Every new mode, editor or tool adds its hint to `src/ui/hints.ts` in the same step, with a touch hint (`src/ui/hints.test.ts` fails without one).
- A new setting bumps the schema in `src/settings/settings.ts` (version 9 today), with a migration and a migration test.
- Keep what works: every shortcut, voice command, accessible name and e2e test id. A changed selector is updated in the same commit. Never skip, delete or weaken a test.
- Nothing is collected or sent anywhere. Accommodation settings stay on the device (`docs/security-design.md` treats them like health data).

## Code map (on `origin/redesign`, 9 December 2026)

- **Settings:** `src/settings/settings.ts`: the zustand `useSettings` store, persisted under `mathcanvas-settings` (v9), with `migrateSettings`, `DEFAULT_SETTINGS`, `update()` and `reset()`.
  - `ButtonSize` is `"compact" | "accessible" | "largest"`.
  - `useApplySettings` writes `data-theme`, `data-font`, `data-motion` and `data-targets` to `<html>`. `useResolvedSettings` resolves "system".
- **Settings UI:**
  - `src/ui/SettingsDialog.tsx` has a `SECTIONS` list and a `SectionBody`.
  - `src/ui/shell/AaMenu.tsx` is the shared Display menu: theme, text size, Accessible sizes and Largest, View, Mode and Workspace.
  - Covered by `e2e/settings-dialog.spec.ts`.
- **Math input:** MathLive 0.111.4. Its virtual keyboard is managed by `manageKeyboard` in `src/ui/math/keyboardPolicy.ts`.
  - Fields: `src/ui/math/MathField.tsx`, `src/canvas/svg/TextEditor.tsx`, `src/ui/Placement.tsx`, `GraphEditPanel` and `SolveSteps`.
  - Set up once in `src/math/mathlive-setup.ts`.
- **Voice:**
  - `src/voice/recognition.ts` and `src/voice/voice.ts` (`useVoice`, `runTypedCommand`).
  - `src/voice/commands.ts` (`boardCommand`, `fieldCommand`, `VOICE_COMMANDS`).
  - `boardCommands.ts` (`runBoardCommand`, `findObjects`), plus `geometryCommands.ts`, `graphingCommands.ts`, `solvingCommands.ts` and `spokenMath.ts`.
  - The command box: `src/ui/shell/CommandBox.tsx`, with suggestions in `src/ui/shell/commands.ts`.
  - Read-aloud: `src/audio/speech.ts` and `useReadAloud.ts`.
- **Focus:**
  - `src/ui/shell/ContextBar.tsx` is a `role="toolbar"` with roving tabindex.
  - Board Tab stops are in `src/canvas/svg/focus.ts` and `readingOrder.ts`, with `boardStops` in `SvgCanvas.tsx`.
  - The F6 `REGIONS` and the skip links are in `src/App.tsx`.
  - Shared button behaviour is in `src/ui/base/behaviour.ts`.
- **Pointer-only paths today:**
  - Double-click to edit (`SvgCanvas.tsx`, `doubleClick`). Enter and the bar's Edit cover most cases, but a graph still needs it to start dragging points.
  - Drags: drawing, move, resize and rotate (`moving.ts`, `resizing.ts`), graph points, geometry vertices, and pan and zoom.
  - There is no long press anywhere. Hold-to-talk has `voiceTap` as its alternative.
- **Tables and graphs:**
  - The table object and its editor come from Phase 1.10.
  - Graphs are drawn by `GraphView`, and their functions are edited in `GraphEditPanel`.
  - Every board change goes through the checked command layer and Yjs (`sync.test.ts`).
- **Tests:**
  - vitest with jsdom: `src/**/*.test.ts(x)`, with axe in `src/test/axe.ts`.
  - Playwright in `e2e/`: Chromium locally, plus `webkit-board` in CI. Shared code is in `e2e/helpers.ts`.

## Steps

### Track M: motor and writing (one Sonnet worker)

**Step M1. Accommodation profiles (2.1).**

- **The model.** `src/settings/profiles.ts`: a profile is a name plus a snapshot of the accommodation fields:
  - `buttonSize`, `textScale`, `font`, `motion`, `speechRate`, `voiceURI`, `highlightWords`, `voiceTap`, `voiceCommands`, `keyHints` and `solveHints`;
  - later steps add their own fields (dwell, scanning, repeat guard, math keyboard, and turning time limits off).
- **Settings v10** adds `profiles` and `activeProfile`. Changing an accommodation setting while a profile is active updates that profile.
- **Settings** gets a "Profiles" section: make one from the current settings, switch, rename and delete.
  - It comes with four ready-made profiles, named by input method: Switch, Eye gaze, Voice and Keyboard only.
- **The Aa menu** gets a profile select.
- Tests:
  - unit tests for taking a snapshot, applying it and the v9 to v10 migration;
  - an e2e that makes a profile, switches away and back, and reloads.

**Step M2. No precision or timing (2.5).**

- **Repeat guard.** A second press on the same control within `repeatGuardMs` is ignored (off by default). It is built once in `src/ui/base/behaviour.ts` and the toolbar handlers, and stored in profiles.
- **No double-click or hold needed anywhere:**
  - a graph can start editing from the bar's Edit or Enter;
  - every hold has a tap alternative;
  - `voiceTap` is on in the presets.
- **Tap alternatives to drags:**
  - Move and Resize get step buttons in the bar's Move and resize menu.
  - Graph points and geometry vertices get typed coordinates wherever they lack them.
- Tests:
  - unit tests for the guard;
  - `e2e/no-precision.spec.ts` does draw, move, resize, edit, graph a point and pan with taps and keys only.

**Step M3. Dwell to click (2.3).**

- `src/access/dwell.ts`: resting the pointer on a pressable element (a button, a menu item or `[data-dwell]`) for `dwellMs` presses it.
  - A ring fills while it waits; with motion reduced, a static outline shows the wait.
  - A cooldown follows each press, and nothing repeats until the pointer leaves.
- On the board, dwell selects an object. Dwell never draws.
- Settings: a Dwell switch and a time setting, both stored in profiles. The Eye gaze preset turns dwell on, with Largest (64 px).
- Add the hint.
- Tests: unit tests with fake timers, and an e2e that presses a dock button and a bar button by resting on them.

**Step M4. Switch scanning, part 1: the engine and the shell (2.2).**

- `src/access/scanning.ts` builds a scan tree (regions, then groups, then items) from the DOM.
- **One switch:** scanning moves on its own every `scanIntervalMs`, and the switch selects.
- **Two switches:** one switch moves to the next item, the other selects.
- The switch keys are set in Settings. The defaults are Space and Enter, which most switch interfaces send.
- The highlight is a thick ring with an outline pattern, so color is never the only cue.
- Regions: the top corners, the dock and the bottom corners. Add the hint to `MODES` in `hints.ts`.
- Tests: unit tests for the scan engine; an e2e that picks a tool with one switch and with two.

**Step M5. Switch scanning, part 2: the board and the contextual bar (2.2).**

- Scanning goes through the board's objects in `readingOrder.ts` order. Selecting one opens its contextual bar, which is scanned next.
- Each level has a "Back" item and an "Exit scanning" item.
- Tests: an e2e that selects a shape and recolors it with switches only.

**Step M6. A big-key math keyboard (2.4).**

- `src/ui/math/BigKeyboard.tsx`: keys sized by `--mc-size-target-key`, inserting with `executeCommand("insert", …)`.
  - One-tap templates: fraction, exponent, square root and parentheses.
  - While solving, step keys ("subtract from both sides", "divide both sides", and so on) work through `src/voice/solvingCommands.ts`.
- A setting `mathKeyboard: "standard" | "big"`, stored in profiles. `keyboardPolicy.ts` shows the big keyboard instead of MathLive's when it is chosen.
- The keyboard can be scanned (M4) and pressed by dwell (M3).
- Tests: unit tests for what each key inserts; an e2e that types `\frac{x}{2}=3` and does one solving step.

**Step M7. More by voice (2.6).**

- Choosing tools by name.
- "Press …" for any button in the dock or the contextual bar, by its accessible name.
- Moving the cursor in a math field: left, right, "next term" and "out of the fraction".
- Spoken punctuation in text: "period", "comma", "question mark" and "new line".
- Extend `src/voice/commands.ts` and `VOICE_COMMANDS`, and update the README's Known limitations.
- Tests: a unit test for each phrase; extend `e2e/voice.spec.ts`.

**Step M8. Math prediction (2.7).**

- A row of suggestions above the big keyboard, worked out by rules on the device. There is no model and nothing is collected.
  - Suggestions: the closing bracket, the likely next symbol (for example "=" after a complete expression), and, while solving, the next move from the existing solver.
- Each suggestion can be pressed, scanned, dwelled on, or chosen by voice ("choose two").
- Tests: unit tests for the rules; an e2e that solves a step using a suggestion.

**Step M9. Check the track.**

- An e2e that solves one Algebra 1 problem with switches only, with dwell only, and with voice only (typed commands).
- Axe in every theme at Largest.
- A Phase 2 section in `docs/screen-reader-checklist.md`, for the owner.

### Track G: 2.9, the rest (a second Sonnet worker, in parallel)

**Step G1. Links in the document.**

- A link record in the Yjs document joins a table, or an equation, to a graph. It is created and removed through the checked command layer, like every board change.
- Deleting either object removes the link, and undo restores both.
- Tests: unit tests, and the link added to the random sync test's commands.

**Step G2. Table to graph.**

- The table's More menu and its right-click menu get "Link to graph…": choose a graph on the board, or make a new one beside the table.
- The table's rows are plotted as points on the graph, live as cells are typed. Rows that aren't numbers are skipped and shown as skipped.
- Tests: unit tests for reading the points; an e2e that types a row and sees the point.

**Step G3. Graph to table.**

- A table linked to a function on a graph fills its y column from its x values, and updates when the function changes.
- Typing an x adds its y. Each edit is one undo step.
- Tests: unit and e2e.

**Step G4. Link Function to Graph** (the owner's request, decided 1 December 2026).

- With exactly an equation and a graph selected, the right-click menu has "Link Function to Graph". The graph follows the equation as it's typed.
- "Unlink" is in both objects' More menus. Details and read-aloud say what each object is linked to.
- Add a voice and command-box command ("link to graph") and its hint.
- Tests: unit and e2e.

**Step G5. Check the track.**

- The whole e2e suite in Chromium; CI runs WebKit.
- Axe on a board with links.
- Roadmap 2.9 is Done.

### Track A: 2.8, systems and quadratics step by step (the second worker, after Track G)

Added 10 December 2026, when Track G finished. The solver is `src/math/solving.ts` (one variable, linear: `readStep`, `checkStep`, `hintFor`, `Move`, `movePhrase`, `solvedState`). Its steps are written on the board under the equation (1.5), and spoken and typed moves go through `src/voice/solvingCommands.ts`. Each step keeps everything linear working as it does today, and the existing solving tests pass unchanged.

**Step A1. Quadratics: reading and checking.**

- `solving.ts` reads degree-2 polynomials in one variable, in any arrangement: `x^2+5x+6=0`, `(x+2)(x+3)=0`, `x^2=9`.
- `checkStep` accepts a next line that is equivalent (the same solution set) and names the move: expand, factor, move a term, divide by a leading coefficient, take a square root of both sides (the line must keep ±), or split by the zero-product property (`x+2=0` or `x+3=0`, written as two branches on one line, or as the next two lines; say which).
- `solvedState` knows a quadratic is solved when every branch is `x = number`, and says so when there is no real solution.
- Tests: unit tests for each move and for wrong lines (a lost ±, a wrong factor).

**Step A2. Quadratics: hints, completing the square and the formula.**

- `hintFor` suggests a next move by the form: factor when it factors over the integers, take square roots when there's no x term, otherwise complete the square or use the quadratic formula.
- Completing the square is a checked move sequence (move the constant, add (b/2)² to both sides, write as a square).
- The quadratic formula is a move that writes the substituted formula, then simplifies the discriminant, then splits into ±.
- Typed and spoken moves: "factor", "complete the square", "use the quadratic formula", "square root both sides" (`solvingCommands.ts`, `VOICE_COMMANDS`).
- Tests: unit and one e2e that solves `x^2+5x+6=0` by factoring on the board.

**Step A3. Systems: entering and substitution.**

- A system is two equations in x and y in one equation object, written one above the other (an aligned or cases layout). Decide how a student makes one: typing both into the formula field with a new line, and a "system" entry in Add object and the command box. Say your call.
- Solving a system writes the steps on the board as for one equation, each line able to hold one or two equations.
- Substitution moves: solve one equation for a variable, substitute into the other, solve that, and substitute back. Each is checked by solution set.
- `solvedState`: solved when x and y are both known; also no solution (parallel) and infinitely many (the same line).
- Tests: unit and an e2e that solves `y=2x+1, x+y=7` by substitution.

**Step A4. Systems: elimination, and the graph.**

- Elimination moves: multiply an equation by a number, add or subtract the equations. Checked by solution set.
- Hints pick substitution when a variable is already alone or has a coefficient of 1, else elimination.
- A system linked to a graph (2.9's `graphLink`) draws both lines, and its solution is marked as their crossing.
- Voice and typed moves: "multiply the first equation by 2", "add the equations", "substitute".
- Tests: unit and an e2e that solves by elimination.

**Step A5. Check the track.** Full e2e; axe on a board with a quadratic and a system being solved, in every theme; read-aloud of each new move; roadmap 2.8 Done.

### Track B: 2.10, algebra tiles and X-box factoring (a third worker)

Added 11 December 2026. Algebra tiles are the hands-on way into expressions, equations and factoring, and the roadmap wants them placed by tapping, never dragging. Every step goes through the checked command layer and the Yjs document, works with dwell and switch scanning, never relies on color alone (a negative tile has a minus sign and a hatched fill; a positive tile has a plus sign and a plain fill), and uses only tokens. The solver is `src/math/solving.ts` (linear and quadratic), and Track A's checks stay as they are.

**Step B1. A tiles object: data, drawing, tap to add, read aloud.**

- A `tiles` board object (a new canvas object kind) holds a list of tile counts: how many of 1, x and x², each positive or negative (six counts), validated in `src/doc/validate.ts` and changed only by new checked commands: add a tile, remove a tile, and make a zero pair (a positive and a negative of one kind cancel). The tiles are drawn in a tidy grid (x² as a square, x as a bar, 1 as a small square, each with its sign and its name as text), never placed by hand.
- Tap to add: Add object → Algebra tiles, the object's contextual bar has an Add button for each kind and sign (1, x, x², and the negatives) and Remove, and Remove zero pairs. Position and size use Move and resize and the keys. No drag is needed anywhere.
- Command box and voice: "add two x tiles", "add three negative ones", "add an x squared tile", "remove an x tile", "remove zero pairs". Saying only "remove a tile" asks which one.
- Read aloud and the outline: "Algebra tiles: x squared, 2 x, negative 3. Equals x squared plus 2 x minus 3".
- Key hint in `src/ui/hints.ts`.
- Tests: unit tests for validation, the commands (including undo and zero pairs), the voice parser and the description; a sync test case; and an e2e that adds tiles by tapping, by the command box and with only the keyboard and a switch-style Enter press.

**Step B2. A mat for an equation, checked against the solver.**

- A tiles mat has two sides with tiles on each, linked to an equation object (the existing link style): the mat can be made from the equation, and the equation shown from the mat.
- Moves are tapped: add the same tile to both sides, remove the same tile from both sides, remove zero pairs, and split the tiles into equal groups. Each is checked against the solver (`checkStep`), so a move that changes the solution is refused with a plain reason.
- Tests: unit tests for each move, and an e2e that solves `2x + 3 = 7` with tiles.

**Step B3. The X-box factoring layout.**

- A guided X-box: the four boxes (product at the top, sum at the bottom, the two factors left and right) are filled by typing or by the keyboard, and checked: the product and sum must match the quadratic `ax² + bx + c` and the two numbers must multiply and add correctly, with a plain hint when they don't.
- Linked to the quadratic solver in `src/math/solving.ts`: the factored form it gives is written under the box, and the tiles for the quadratic can be arranged into a rectangle by a tap, the factors being the sides.
- Tests: unit tests on right and wrong factor pairs (negatives, a leading coefficient other than 1, a quadratic that does not factor), and an e2e.

**Step B4. Check the track.** Tiles, the mat and the X-box with only the switch (scanning), only dwell, only voice and only the keyboard, counting pointer presses; axe in every theme at Largest; read-aloud of each move; a Track B section of `docs/screen-reader-checklist.md`; roadmap 2.10 Done.

### Track C: graphing gaps (2.11)

Added 12 December 2026. Roadmap 2.11 closes four gaps in what a graph can draw: ≠, compound inequalities on the plane, piecewise functions and absolute value. Graphs are read by `src/math/functions.ts` (`parseFunction`, `holds`, the `Inequality` type), described in `src/math/graph.ts` (`analyzeFunction`, `describeFunction`, `describeGraph`), drawn by `src/ui/math/GraphView.tsx` (the shading, `paintRegionsIn`) and `GraphPlot.tsx` (the curves), played by `src/math/sonify.ts`, and typed in `GraphEditPanel`, the command box and by voice (`spokenMath.ts`). Absolute value and `Which` (cases) already evaluate in `src/math/evaluate.ts`. Every step goes through the same paths as today (typed, by voice, in the command box), is told in words in the details panel and read aloud, never relies on color alone (a dash, a hatching or a mark of shape says what the color says), and uses only tokens. Existing graph tests and e2e stay as they are, except one that said ≠ can't be graphed (C1).

**Step C1. Absolute value and ≠.**

- Absolute value (`y = |x − 2|`, typed, or said "graph y equals absolute value of x minus 2") is described as a V: "V-shape opening upward, vertex (2, 0), slope −1 to the left and 1 to the right, y-intercept 2, crosses the x-axis at …", and for x = |y| sideways. It is drawn and played by the paths a curve already has.
- ≠ (`y ≠ 2x + 1`, `x ≠ 3`, and any curve: `x² + y² ≠ 25`) is an inequality that holds on both sides of its boundary and not on it (`Inequality.sign` 0). The boundary is drawn dashed (left out) and the rest of the plane is shaded with diagonal hatching, never a plain fill, so it is told from `<` and `>` without color. It is described ("Shaded on both sides of the boundary, with hatching … the boundary is dashed: not included"), points are told to be in the shaded region or on the boundary, and the sound explorer plays the boundary and says the boundary is left out.
- A graph on the plane that was told "put it on a number line" for `x ≠ 3` now draws it; a new graph that starts with `x ≠ 3` still opens as a number line.
- Tests: unit tests for the parse, `holds`, the V description and the ≠ description (y, x and implicit); the voice parser for "graph y equals absolute value of x minus 2" and "graph y is not equal to 2 x plus 1"; the SVG plot (hatch, dashed boundary); an e2e that types `y=|x-2|` and `y≠x`, reads the description and checks the hatching and the dash.

**Step C2. Compound inequalities on the plane.**

- `a < y < b`, `y > 1 and y < 3`, `x < −1 or x > 3` (and, or, and the chained form) are read as one function and shaded where the whole holds. "And" is the overlap; "or" is either. A region is told from another by its pattern (each inequality in a function has its own hatching direction and spacing, and the boundaries are solid or dashed as each says), never by color alone.
- Described in words ("Shaded between the two boundaries: y greater than 1 and less than 3. Lower boundary dashed, upper boundary solid"), read aloud, played as sound, and accepted by voice ("graph y is greater than 1 and less than 3") and the command box.
- Tests: unit tests for the parse, `holds`, the description and the voice parser; the shading's pattern per inequality; an e2e that types two compound inequalities and checks the description and the pattern.

**Step C3. Piecewise functions.**

- A piecewise function (`y = { x² for x < 0; x + 1 for x ≥ 0 }`) is entered in MathLive as cases (the cases template on the formula island and in the Add object dialog) and by voice ("graph y equals x for x less than 0, and 2 for x at least 0"), and drawn as separate pieces.
- At each end of a piece, a closed endpoint is drawn as a filled dot and an open one as a hollow ring (shape, not color), told in the description ("closed at (0, 1), open at (0, 0)"), and passed on to the sound explorer.
- Tests: unit tests for the parse of cases, the pieces and their ends (open, closed, a jump, no gap), the description and the voice parser; the plot's endpoint shapes; an e2e that enters cases in MathLive and checks the dots.

**Step C4. Check the track.** Absolute value, ≠, a compound inequality and a piecewise function entered with only the keyboard, only voice and two switches (counting pointer presses); axe in every theme at Largest with all four on a graph; read-aloud of each; a Track C section of `docs/screen-reader-checklist.md`; roadmap 2.11 Done.

### Track D: pages, templates and a locked background (2.12, 2.13)

Added 12 December 2026. A lesson is a set of pages, and a worksheet or a template (a coordinate plane, graph paper, a number line, a Frayer model, Cornell notes) is a background that stays put while the student works on top of it. Every step goes through the checked command layer and the Yjs document (`sync.test.ts` gets property tests for each new command), works with the keyboard, a switch, dwell and voice, is read aloud, never relies on color alone, and uses only tokens. Nothing about pages is new to the security design: a page's name and its objects are board content, so they are stored and encrypted as the board is (`docs/security-design.md`), and nothing about a student is added.

How pages work (decided here, so D1 to D3 agree):

- `WorkspaceDocument.pages` is an optional, ordered list of `{ id, name }`. Missing means one page, the default (`DEFAULT_PAGE_ID`, "page-1", no name), so every board saved before pages loads unchanged as one page, and a one-page board is saved without the list. An object's optional `page` names its page; missing means the default page, and a `page` that names no page (another device deleted it) is shown on the first page. In Yjs there is a `pages` map beside `objects` (each page a small map with its `name` and a fractional-index `z`, as objects have), covered by the same undo manager.
- A page is changed only by new checked commands: `addPage`, `deletePage` (its objects go with it, and undo brings both back), `renamePage` and `movePage`. A new object is stamped with the page being looked at as it is added. The last page can't be deleted.
- The page being looked at is view state in the store, not in the document, so two people on one board can be on different pages. Everything the board draws, lists, scans, reads and finds is that page's objects (`pageView`, which returns the document itself for a one-page board, so nothing changes there).

**Step D1. Pages and the page switcher.**

- The document model above, with the migration (a board with no pages is one page, and saving it again writes no `pages`), validation for `pages` and `page` (`validate.ts`, a board file too), and the Yjs form (`ydoc.ts`, `ydiff.ts`, `store.ts`).
- A page switcher, in the List drawer (every board) and in a small island by the zoom bar (only with more than one page, so a one-page board looks as it did): Previous page, Next page, a list of the pages with the current one marked in words and a mark (never color alone), Add page, Name page, Move earlier or later, Delete page. Each is a button of the usual size, so keyboard, switch scanning and dwell reach it; none needs a drag. The drawer's is inline, with no pop-up (a pop-up there was cut off by the drawers).
- Voice and the command box: "next page", "previous page", "go to page 3", "first page", "last page", "add a page", "rename this page to Warm-up", "delete this page" (which says "undo brings it back": undo restores the page and its work, as it does for any delete). Moving to a page says "Page 2 of 4, 3 things" aloud and in the live region; Read aloud reads the page (its name and "Page 2 of 4", then its objects); the outline lists only the page's objects.
- No new tool, mode or editor, so no new hint in `src/ui/hints.ts`; Alt + Page Down and Alt + Page Up are in the Keyboard shortcuts dialog, and the controls say them in their tooltips.
- Tests: unit tests for the migration (an old board loads as one page and saves back without `pages`), validation, each command with its inverse, `pageView`, and the voice parser; property tests in `sync.test.ts` (random page commands among three stores converge, and every object still reads on a page that exists or on the first one); an e2e that adds pages, draws on each, goes between them by tapping, keys and voice, reloads, and undoes a delete page.

**Step D2. A locked background layer.**

- An object can be on a page's background (`background: true`). A background object is drawn under everything else on its page, the pointer goes through it (as `locked` does today, but a student can't unlock it), and it can't be selected, moved, resized, erased or deleted by a student. It is skipped by Tab, scanning and the reading order, the outline, Select all and the voice commands that find objects, unless asked for ("show the background", which lists it and says what it is: "Background: Graph paper"). One text line for it is read aloud when the page is: "This page has a worksheet behind it".
- In Teacher mode, "Edit the background" (a switch in the Aa panel's Mode section, and a voice command) lets a teacher select, move, unlock and delete background objects, and "Put on the background" (the bar's More menu) moves a selected object there. Checked commands only (`update` with `background`), so it syncs and undoes.
- A picture, a graph and a frame can all be a background. A worksheet picture the teacher drops on the board becomes one with a tap.
- Tests: unit tests for validation, the commands, the view (what is skipped by reading order and scanning), student against teacher; a sync property test; an e2e where a student draws over a background and can't move it, and a teacher can.

**Step D3. Templates.**

- Templates are backgrounds made from the objects the board already draws, so no new renderer: a coordinate plane (a graph object with the grid and axes), graph paper (a graph object with a grid and no axes), a number line (the number line object), a Frayer model (a frame with a box, four quadrants and labels), and Cornell notes (a cue column, a notes area, a summary row and labels). Each is a function that returns objects stamped `background: true`, with accessible names ("Frayer model: definition, characteristics, examples, non-examples").
- Add object → Templates adds one to the current page, and "New page from template" (the page menu, and by voice: "new page with graph paper") adds a page with it. Each is one undo step. The command box and voice reach both.
- Tests: unit tests that each template validates and is all background, a sync test case, the voice parser, and an e2e that makes a page from each template and writes on it.

**Step D4. Check the track.** A lesson (three pages, one from a template, a worksheet behind another) made and worked through with only the keyboard, only voice, two switches and dwell only (counting pointer presses); axe in every theme at Largest with the page switcher and a template; read-aloud of each page; a Track D section of `docs/screen-reader-checklist.md`; roadmap 2.12 and 2.13 Done.

### After these

In the roadmap's order: 2.10 to 2.15 (2.8 is Track A above), then 2.16 onward. The project manager refills the board from them as the tracks finish. The rare sync merge bug (on the board) stays low priority.

## Calls made here (the owner can overrule)

- Profiles stay on the device. Bringing them from the class comes in Phase 3, after the security review.
- The ready-made profiles are named for how the student works the device (Switch, Eye gaze, Voice, Keyboard only), never for a diagnosis.
- A ≠ is hatched on both sides of a dashed boundary, never a plain fill, so a student can tell it from < and > without color (C1). By voice an absolute value of more than one term ends with "end absolute value": "absolute value of x minus 2" alone is |x| − 2, as it has been.
- Dwell never draws. On the board it only selects.
- The switch keys default to Space and Enter.
- Prediction follows rules and never learns from the student.
- The big keyboard is a setting, in profiles. MathLive's stays the default.
- 2.5 comes before 2.3 and 2.2. It is small, and dwell and switch users need it first.

## Verification

- **Every step:** lint, format check, typecheck, `npm test` and `npm run test:e2e -- --trace off` pass locally, and CI on `redesign` is green. The board and Progress are updated.
- **Track M by hand:** at 1280×800, 390×844 and 844×390, in light, dark and high contrast, at Compact and at Largest, try:
  - each ready-made profile;
  - dwell on the dock and on the bar;
  - one-switch and two-switch scanning to a recolored shape;
  - the big keyboard typing a fraction;
  - "press Delete" by voice.
- **Track G by hand:** link a table to a graph and type rows; link an equation to a graph and edit the equation; unlink, undo, reload.

## Progress

- Step M1: done 9 December 2026 — accommodation profiles: `src/settings/profiles.ts`, settings v10 (`profiles`, `activeProfile`; changing an accommodation setting updates the active profile), a Profiles section in Settings (make from current, use, rename, delete, bring back the ready-made ones), four ready-made profiles (Switch, Eye gaze, Voice, Keyboard only) and a Profile select in the Aa menu; unit tests and `e2e/profiles.spec.ts`.
- Step M2: done 9 December 2026 — a repeat guard (`repeatGuardMs`, off by default, in profiles, 0.5 to 2 seconds in Settings → Drawing; settings v11) built once in `guardedClick` in `behaviour.ts`, so every base button, toggle, tool and switch has it, and on in the Switch and Eye gaze profiles; the bar has a Move and resize menu with Move left, right, up and down and Make bigger and smaller (new `stepChanges` in `boardActions.ts`; a run of taps is one undo step); the audit found typed coordinates already there for graph points and pieces, and for every geometry point, and Enter and the bar's Edit already start editing a graph, so nothing else was added; `voiceTap` was already on in the ready-made profiles for switch, eye gaze and voice; `e2e/no-precision.spec.ts`.
- Step M3: done 9 December 2026 — dwell to click: `src/access/dwell.ts` (`startDwell`, switched on by `useDwell` in `App.tsx` while the setting is on) presses a button, menu item, switch, radio, tab or `[data-dwell]` the pointer rests on for `dwellMs`, with a ring that fills (`.mc-dwell-ring` in `index.css`, tokens only; a still dashed outline with Reduce motion), a 600 ms cooldown, and no repeat until the pointer has left the thing or its place; on the board it selects the object under the pointer with the Select tool only, so it never draws; touch is left alone; `dwell` and `dwellMs` are in profiles (Eye gaze turns it on, with Largest), settings v12 with a migration; the key hint starts "Rest on a button to press it" while it is on; unit tests with fake timers and `e2e/dwell.spec.ts`.
- Step M4: done 9 December 2026 — switch scanning part 1: `src/access/scanning.ts` reads the page into regions (the top corners, the dock, the bottom corners, or the open menu, dialog or panel alone), groups (by `[role=group]`, nav, toolbar and the dock's `data-scan-break` dividers) and items (the same pressables dwell uses), with `createScanner` (one switch: moves every `scanIntervalMs`; two: `next` moves, `select` chooses; Back and Exit scanning end every level; choosing an item presses it and returns to the top); `useScanning` holds the two keys (`scanKeyNext`, `scanKeySelect`, default Space and Enter) for scanning everywhere except in a text or math field (`isTypingTarget`), where scanning pauses; `ScanPanel` (the label, Back, Exit scanning), `.mc-scan-ring` (thick outline, dashed edge, hatched fill, still with Reduce motion), a Switch scanning section in Settings with a key-capture Change button, `scanningHint` in the key hint, settings v13 (`scanning`, `scanIntervalMs`, `scanKeyNext`, `scanKeySelect`, in profiles; the Switch profile is one switch); unit tests with fake timers and `e2e/switch-scanning.spec.ts`. The board and the contextual bar are M5.
- Step M5: done 10 December 2026 — switch scanning part 2: `buildScanTree` adds the selected object's bar (`[role=toolbar][data-floating-bar]`, first), the board's objects in `readingOrder` order (a `ScanBoard` adapter from `App.tsx`), and the List and Details drawers when open; choosing an object selects it and, 80 ms later, scans its bar (`BAR_DELAY_MS`, dropped if anything else was done); Back and Exit scanning on every level. Typing: `scanner.typing(true)` while a text or math box has the focus makes the typing panel (`TypingPanel` in `ScanPanel.tsx`: Done typing, Keyboard, Exit scanning) the only level; plain keys still type, and the switch reaches the panel by holding Alt with its keys (Alt + choose key, Alt + move key); Esc and Alt + K are the typed keys (`src/access/typing.ts`); one switch's ring moves over the panel by itself. `e2e/switch-scanning-board.spec.ts`.
- Step M5 fix 1: done 10 December 2026 — switch keys while typing. A setting, While typing, switch keys (keep scanning or type; `typingKeys`, settings v14, in profiles, the Switch profile keeps scanning), decides what the two keys do in a text or math box: with keep scanning they still move and choose (a single switch cannot hold Alt), with type they type and the Alt combinations stay. `switchKey` in `src/access/typing.ts` classifies a key press; unit tests and an e2e (two switches in a text box, no Alt).
- Step M5 fix 2: done 10 December 2026 — a text box's contextual bar has Edit (primary), which starts editing as Enter does. `e2e/switch-scanning-board.spec.ts` opens its text box with Edit (reached with the two switches) instead of a double-click; `e2e/context-bar.spec.ts` checks Edit.
- Step M6: done 10 December 2026 — the big-key math keyboard. `mathKeyboard: "standard" | "big"` (settings v15, in profiles; the Switch and Eye gaze profiles have big; Settings → Keys and shortcuts). `src/ui/math/bigKeyboard.ts` holds the keys (groups: Templates, Numbers, Operations, Letters, Symbols, Solving steps while solving, Moving and deleting, Keyboard) and what each does (`executeCommand(["insert", …])`); `BigKeyboard.tsx` draws them with `--mc-size-target-key`, never takes the focus off the box, and is a letters keyboard (alphabet in order, capitals, numbers, marks, space, delete, new line) in a text box. Step keys send `SOLVE_STEP_EVENT` to the solving field: `bothSidesStep` in `solvingCommands.ts` does add, subtract, multiply or divide with the number typed in the box, and Check the line is a key because Enter is the switch's choose key. Opened by the typing panel's Keyboard (and Alt + K), the formula island's and a math box's keyboard buttons (`showMathKeyboard` in `keyboardPolicy.ts`, which also shows ours on a tap); the scanner reads it first in the typing level, group then key; dwell presses its keys as buttons; it is not an editor, so it has no hint. Keys' spoken names hold their visible label (axe label-content-name-mismatch). Unit tests for every key and for `bothSidesStep`; `e2e/big-keyboard.spec.ts` types `\frac{x}{2}=3` and does a step by pointer, by one switch (Playwright's clock moves the ring one step at a time), by dwell, and in a text box with two switches. A text box reaches the keyboard only through the typing panel (scanning on); with dwell alone a text box has no keyboard button yet.
- Step A1: done 10 December 2026 — quadratics, reading and checking (2.8): `solving.ts` reads degree-2 polynomials in one variable in any arrangement and checks them by their exact answers from the coefficients (so `x^2=400` is fine), naming the move (expand, factor, move a term, divide, square root with ± kept, zero-product split, or the same on each branch); branches are one line joined by “or” (typed `or`, `\lor`, a list, or `x=±3`, all read as `x=3 or x=-3`), so they line up on the board and read aloud with no new UI; `solvedState` knows branches and surds like `(−1+√5)/2` are worked out and that a square equal to a negative has no real solution; a lost ±, a wrong factor and a wrong expansion each get their own message; unit tests and one e2e in `e2e/solving.spec.ts`.
- Step A2: done 10 December 2026 — quadratics, hints and the two methods (2.8): `hintFor` picks the move by the line's form (brackets to multiply out, everything to one side, factor when it factors over whole numbers, square root when only squared, complete the square when it doesn't factor and the middle number is even, otherwise the quadratic formula, branches solved together); completing the square (divide, move the constant, add (b/2)², write as a square, square root) and the formula (substitute, work out the discriminant and the bottom, split ±, simplify a root) are each a checked line-by-line sequence, and `quadraticStepFor` writes the next line of one for “factor”, “complete the square”, “use the quadratic formula” and “square root both sides” (said while solving, or typed in the command box, which now tries the solving commands first while a line is being solved; listed in What you can say and as command-box suggestions); no real solution is named for a square equal to a negative or a negative discriminant; e2e “x² + 5x + 6 = 0 solved by factoring”. Also: the two random-run property tests that timed out under load (`ydiff.test.ts`, `equationMarkup.test.ts`) now have a timeout that grows with their run count (15 s at least, 100 ms a run), not the default 5 s.
- Step A3: done 11 December 2026 — systems, entering and substitution (2.8): a system is `\begin{cases}A\\B\end{cases}` in one equation (`src/math/systemRows.ts`; Add object → System has a box for each equation, the command box has “Add a system of equations”, and an equation's details have “Add a second equation” and “Make it one equation”); `src/math/systems.ts` reads each equation as a straight line and checks a line by its solution set (nothing, a point, a line, the plane), names the moves (solve for a letter, substitute, simplify), gives hints by the substitution method, and knows x and y both known, no solution (a false equation, parallel lines) and infinitely many (the same line); solving a system is kept with the marker `system` as its variable (the file check allows it); each line of the board holds one or two equations in a brace, lined up on the equals signs, and the new line has a pair of boxes for each; “substitute” (said or typed) writes the next line; read-aloud says “system of 2 equations. First equation: …. Second equation: …”; unit tests (`systems.test.ts`) and e2e “the system y = 2x + 1, x + y = 7 solved by substitution”. Open for A4: elimination moves, the graph.
- Step A4: done 11 December 2026 — systems, elimination and the graph (2.8): `systems.ts` names three more moves, multiply an equation by a number (`scale`), add the equations and subtract them (the result is written in place of one equation, checked like every line by the solution set); `nextStep` now gives, in this order, substitute a known number, solve a one-letter equation, substitute a letter that is alone, then add or subtract when a letter has the same size of number in both equations, then solve for a letter with a 1 in front, and only with no 1 anywhere multiply to line two numbers up; `eliminationStepFor` writes the line for “eliminate”, “multiply the first equation by 2” (first or second, a number, negative, a half) and “add/subtract the equations” (`solvingCommands.ts`, typed or said, with command-box rows and What you can say rows); a system linked to a graph (the existing link) draws one line for each equation (`linkedFunctions`) and a pink point where they cross (`crossingPoints`, worked out when drawn, not draggable), and the graph's description says “The two lines cross at (2, 5)”; unit tests (`systems.test.ts`, `solvingCommands.test.ts`, `linkedFunctions.test.ts`) and e2e “solved by elimination” and “a system linked to a graph”. Open for A5: axe on a system being solved, the graph's edit panel not showing the crossing.
- Step A5: done 11 December 2026 — Track A checked (2.8): `e2e/solving-access.spec.ts` solves a quadratic and a system with no mouse (keyboard only by the hints; by voice, adding the equation or system by voice, saying “factor”, “substitute”, “hint” and “done”; and through the command box with “Add a system of equations”, “Solve the equation” and “add the equations”), each counting pointer presses and finding none; reads the steps, moves and endings back as accessible names and descriptions (“system of 2 equations. First equation: …”); and runs axe on a board solving a quadratic and a system in all three themes; section 6b-2 of `docs/screen-reader-checklist.md` lists the manual checks. Gaps fixed: the empty-system template (now two `\placeholder{}` rows, which MathLive keeps; a placeholder row reads as no equation yet), a voice phrase “add a system of equations”, and the context bar hiding when Shift went down while the focus was in it (the focus dropped to the page, so Shift + Tab started from nowhere; this was the cause of the load-flaky `board.spec.ts:2001`; new test in `context-bar.spec.ts`). Roadmap 2.8 is Done.
- Step G1: done 9 December 2026 — a table or an equation holds an optional `graphLink` (the graph's id, in its own Yjs map), set and cleared only by the new `linkGraph` and `unlinkGraph` commands; deleting either end drops the link and undo restores both; load and the live board drop a link to a missing graph; no UI yet (G2 to G4).
- Step G2: done 9 December 2026 — a table's More menu and right-click menu have "Link to graph…" (pick a graph, or make a new one beside the table, fitted to its points), "Change graph…" and "Unlink from graph"; the linked graph draws the table's rows as points (x from the first column, y from the second), worked out from the table as it is drawn, never stored on the graph, so they follow every typed cell; rows with a non-number in x or y are skipped and marked "Not plotted" beside the table and in its editor (`src/doc/tablePoints.ts`).
- Step G3: done 9 December 2026 — the link dialog has a "Fill the y column from the graph" switch (a table's `fillY`, set by `linkGraph` with `fill`, off by default so linking never overwrites typed values); the y column is then worked out from the graph's first plain y = f(x) function (inequalities, x = curves and empty functions skipped) as the table is drawn, read and plotted, never stored, so it follows every change to the function or a slider, typing an x adds its y in the same single undo step, the y cells can't be typed in and say "y comes from the graph"; a row whose y is undefined is marked "Not plotted". Details and read-aloud say "3 points from Table 1" for a graph and "Plotted on Graph 1, its y column filled in from the graph's function" for a table (`src/doc/tablePoints.ts`, `describe.ts`).
- Step G4: done 9 December 2026 — with exactly an equation and a graph selected, the right-click menu has "Link Function to Graph" (also "link to graph" in the command box and by voice, which also links a selected table, and "unlink from graph"), through `linkGraph`; the graph draws the equation as one more function, worked out from the equation as it is drawn and never stored in the graph (`src/doc/linkedFunctions.ts`), and follows it as it is typed on the board, before it is saved; "Unlink from graph" is in the equation's More menu and the graph's More menu lists "Unlink …" for each equation and table linked to it; Details and read-aloud say "Shows y equals 2 x plus 1" for a graph and "Linked to Graph 1, which follows it" for an equation. (Its letters got sliders in G5.)
- Step G5: done 10 December 2026 — Track G is done. Checked the whole track: the full Chromium e2e passes on the pushed commit; axe passes on a board with a linked table and a linked equation in light, dark and high contrast (`e2e/a11y.spec.ts`); a linked equation's letters (m, b) now have sliders on the graph like the graph's own, moved through the same actions (`slidered` in `mathActions.ts`). Open for later, none blocking: the graph's own edit panel, Interactive graphing and Geometry mode don't show a linked equation's curve or a table's points; a table's fill uses only the graph's first plain y = f(x); "link to graph" by voice can't pick among several graphs (it asks for a selection).
- Gap fix after M6: done 11 December 2026 — a dwell-only user (dwell on, scanning off) gets a small Keyboard panel beside a text or math box being typed in (`DwellKeyboardPanel` in `ScanPanel.tsx`, the same place and look as the typing panel); resting on it opens the big keyboard (or MathLive's when `mathKeyboard` is "standard"). e2e in `big-keyboard.spec.ts`.
- Prototype update: done 11 December 2026 — `docs/prototype/ui-prototype.html` shows Phase 2's parts: a Profile select (the four ready-made profiles and Custom) and switches in the Aa panel that show the dwell ring and the scan ring on a sample button, a Move and resize menu in the contextual bar (Move left, right, up, down, Make bigger and smaller), and the typing panel's Keyboard button opening a big-key math keyboard while an equation or text is edited. For the project manager to republish.
- Step M7: done 11 December 2026 — more by voice. `commands.ts` has `tool` ("pen tool", "use the highlighter", all 16 tools by name, before the plot and select patterns so "graph tool" is not a plot) and `press` ("press delete", "click more": `pressCommands.ts` finds the button in the dock or the contextual bar by its aria-label or words, exact first, then starting with, then containing, and lists the buttons instead of guessing); in a math field `move` commands (left, right, next term, previous term, out of the fraction, go to the start or end; `cursor.ts` finds term stops by operator, the rest are MathLive's own moves; a move that goes nowhere says so); spoken punctuation in text (`punctuation.ts`: comma, question mark, exclamation mark, new line, new paragraph, full stop, and "period" only as the last word and not after "the", "its" and the like; typed in a text box, the selected text or a new one, and joined to the word before; off when voice commands are off). `VOICE_COMMANDS` and the command box (two Press rows) updated, README's Known limitations too. Unit tests for every phrase, and four tests in `voice.spec.ts`.
- Step B1: done 11 December 2026 — algebra tiles object (2.10): a `tiles` board object (`Tiles` in `src/doc/types.ts`: six whole counts, 1, x and x squared each positive or negative, up to 20 each, and the `unit`, the side of the 1 tile) with `createTiles`, validation (`validate.ts`: a missing count is 0, a negative, fractional or too-large one is refused), and its fields in `PATCHABLE` (`counts`, `unit`, position, rotation, label, style); the counts change only by the existing checked `update` command, built by `changeTiles`, `withoutZeroPairs` and friends in `src/doc/tiles.ts` (so each is one undo step, and it syncs through Yjs as one whole `counts` value). Its layout (`tilesLayout`) is from the counts alone: x squared, x, then 1, the positive tiles above the negative ones, in tidy rows, so nothing is placed by hand. Drawing (`drawTiles` in `objects.tsx`): a positive tile has a plain tint, a solid edge and a plus sign; a negative tile has diagonal hatching, a dashed edge and a minus sign, so they never differ by color alone; the colors are the object's own. Adding by tap: Add object → Algebra tiles makes an empty set; its bar has an Add tile menu and a Take away tile menu (each lists 1, x and x squared, positive and negative), and Remove zero pairs. Position and size by Move and resize in the bar, the details panel's X and Y, and the board's own keys (Alt + arrows from the outline; arrows on a focused object). By voice and the command box: "add two x tiles", "add an x squared tile", "add a negative x tile", "add three negative ones", "remove an x tile", "remove zero pairs", "add tiles" (an empty set), each on the selected set, the board's one set, or a new set (made with the tiles in it, one undo step); the command box has rows "Add algebra tiles" and "Remove zero pairs"; "select algebra tiles 1" finds a set. Read aloud: "Algebra tiles: 1 x squared tile, 2 x tiles, 3 negative 1 tiles. Together: x squared plus 2 x minus 3. 1 zero pair can be taken away". Key hint (`EDITORS` gains `tiles`, shown while a set is the one thing selected). Unit tests (`tiles.test.ts`, voice, the dialog, the drawing and axe), and `e2e/algebra-tiles.spec.ts`: keyboard only with no pointer press, the command box, voice, Move and resize, dwell only, two switches only, axe in light, dark and high contrast with the bar's menu open. A gap fixed on the way: after a press opened a menu, the scanner read the page before the menu was drawn, so a switch user could not reach any bar menu's items (Move and resize, More, and the new tile menus); `createScanner` now looks again for a few tenths of a second and makes the menu what is scanned (`scanning.test.ts`). Open for later: tiles aren't linked to an equation yet (B2), and a single tile can't be picked on the board (the counts are changed through the bar's menus, voice and the command box).
- Step M8: done 11 December 2026 — math prediction (2.7). A setting `mathSuggestions` (settings v16, in profiles, off by default, on in the Switch and Eye gaze profiles; Settings → Keys and shortcuts) puts a row of up to five suggestions above the big keyboard in a math box: the bracket still open ("Close the bracket", which moves the caret out), the solver's next step while solving (`data-solve-suggest` on the solving card from `hintFor`; `SolveKey` has `next`, which does what "Show me the next step" does), then the likely next symbol by rules (`src/ui/math/prediction.ts`: `predict`, `enclosingBracket`, `suggestionsFor`, `chooseSuggestion`; after a number the letter, then =, then an operator; after an operator or = something to go on with; = once). Rules only: nothing learned, stored or sent. Each suggestion is a `BigKey` pressed through `pressMathKey`, so tap, dwell and the scan (a `Suggestions` group first in the keyboard) work as for the keys; each is named in words ("Suggestion 2: Equals"). Voice: "choose one" to "choose five" in a math box (also "pick", "suggestion", and the homophones to, too, for, won) through `fieldCommand`, with a "What you can say" row; the command box has "Choose suggestion one" to "five" (they act on the math box last used). Unit tests (rules, voice phrases, migration, command box) and `e2e/math-suggestions.spec.ts` (tap, voice, dwell, one switch, and the solver's next step with axe).
- Step B2: done 11 December 2026 — an equation mat (2.10): a `tiles` object with a `right` side is a mat (`counts` is its left side), with `equation`, a soft link to an equation (if that equation is gone the mat is just not linked, so there is nothing to clean up on delete; validated only as a string, and dropped without a `right`). `tilePolynomials` in `solving.ts` reads an equation in x with whole-number coefficients of degree 2 or less (no inequalities, no other letters, each number up to 20), and `matFromEquation`, `matLatex` and `applyMatMove` in `src/doc/tiles.ts` do the rest: a move is "add the same tile to both sides", "take the same tile from both sides" (both sides must have it), "remove zero pairs" and "split into N equal groups" (every number on both sides must divide by N; one group of each is kept), and each result is checked by `checkStep` (the solver) before it is kept, so a move that would change the answers is refused with the solver's reason and nothing changes. The mat is drawn as two sides with an equals sign; read aloud as "Equation mat. Left side: …. Right side: …. Together: 2 x plus 3 equals 7. Linked to Equation 1", and the equation says "Shown as tiles on Algebra tiles 1". Tapping: an equation's More menu has "Show with tiles"; a mat's bar has Add to both sides, Take from both sides, Split (2 to 5 equal groups), Remove zero pairs, Write equation, Update from equation (when linked) and, to set a mat up, Add to / Take from the left side and the right side. Voice and the command box: "make an equation mat" (from the selected or only equation, or an empty mat), "add two x tiles to both sides", "remove a negative one tile from both sides", "split into 2 equal groups", "remove zero pairs", "add three x tiles to the left side" (setting the equation up), "write the mat as an equation" (changes the linked equation, or adds one beside the mat in the same undo step) and "update the mat from the equation"; the command box has rows for them. On a mat, "add two x tiles" with no side asks which. The two directions are explicit taps rather than live, so a half-typed equation never makes tiles jump. Unit tests (`tiles.test.ts`, voice, runner) and e2e in `e2e/algebra-tiles.spec.ts`: 2x + 3 = 7 solved with the keyboard only and no pointer press (a refused move is announced), the command box, voice, two switches only, axe in every theme with the bar's menu open. Open for B3: the X-box.
- Step C1: done 12 December 2026 — absolute value and ≠ (2.11). Absolute value already graphed, so the work was telling it and testing it: `analyzeFunction` (`src/math/graph.ts`) now finds two straight pieces meeting at a corner inside the view (a new `vee` shape) and says "V-shape opening upward, vertex (2, 0), slope -1 to the left and 1 to the right, y-intercept 2, touches the x-axis at x = 2" (and a sideways V for x = |y|); a W like ||x| − 2| stays "Curve". ≠ is an `Inequality` with `sign` 0 (`src/math/functions.ts`): it holds off its boundary and never on it, for y, x and any curve; it was refused before ("Not equal to can't be graphed"), and the unit test that expected the refusal now checks it reads. Drawing: the boundary is dashed (left out, as for < and >) and the rest of the plane is shaded in diagonal hatching (`src/ui/math/hatch.ts`, painted by `GraphView`'s `paintRegionsIn`, 3 cells in 8, darker than a plain fill), so it is told from a plain shading without color. Described: "Shaded above and below the boundary, with hatching. The boundary itself is dashed: not included. Boundary: …" (to the left and right for x, inside and outside for a circle); a point is "in the shaded region" or "on the boundary". Sound: the explorer follows the boundary and says "on the boundary, which is not included" (`Trace.excluded`). A graph on the plane now draws `x ≠ 3` where it said "put it on a number line"; a new graph that starts with `x ≠ 3` still opens as a number line. Voice and command box: "graph y is not equal to 2 x plus 1", "graph y = |x - 2|", "plot y ≠ 2x + 1" (tests in `commands.test.ts`); by voice an absolute value ends with "end absolute value" (as before: "absolute value of x minus 2" alone is |x| − 2, and the read-back says it). Unit tests in `math.test.ts`, `sonify.test.ts`, `commands.test.ts`, `GraphPlot.test.tsx` and `hatch.test.ts`; `e2e/graphing-gaps.spec.ts` (typed, explored and played, hatching in the pixels, voice, command box, axe). Left for C2: `0 < y < x` still says "Graph one inequality at a time" (`e2e/math.spec.ts` checks it today, and C2 changes it).
- Step M9: done 11 December 2026 — Track M checked (2.1 to 2.7). `e2e/track-m.spec.ts` solves 2x + 3 = 11 (added from Add object, solved a step at a time, ending at x = 4) with dwell only (no mouse press and no key), with two switches only (Space and Enter, no other key, no pointer; the big keyboard and the solver's next-step suggestion) and with voice only (the hold-to-talk key and spoken commands, no pointer); and runs axe on the big keyboard with suggestions, in a formula and while solving, in light, dark and high contrast at the Largest size. Gaps fixed: (1) the big keyboard covered the Add object dialog's formula box and its Add button, so a dwell or switch user could not finish; the dialog now keeps above it. (2) Done typing in the Add object dialog sent Escape, which closed the dialog and lost the formula; it now leaves the box and stays in the dialog. (3) A voice-only user in the solving step box could not leave solving (\"done\" there checks the line); \"stop solving\" now closes it. (4) The label-content-name-mismatch on the Formula island's Fraction and Power buttons was real (visible \"a⁄b\" and \"x²\", names Fraction and Power); they are now \"a⁄b fraction\" and \"x² power\". Also a Track M section (12) in `docs/screen-reader-checklist.md`, and the prototype's big-key keyboard has a Suggestions row.
- Step B3: done 11 December 2026 — the guided X-box (2.10): an `xbox` board object (`XBox` in `src/doc/types.ts`: `a`, `b`, `c` of a x² + b x + c, the four `entries` top, bottom, left and right, a box `unit`, and `equation`, a soft link as the mat has) with `createXBox`, validation (whole numbers, a nonzero x² number) and the same checked `update` command. `src/doc/xbox.ts` holds the logic. `xboxFromQuadratic` reads an equation or an expression through the solver's own reader (`tilePolynomials`, so everything on one side). `xboxChecks` marks each box empty, right or not yet, with a sentence (the top against a × c, the bottom against b, one factor alone is "a good start: one of the two numbers" when n × (b − n) is a × c, a pair together must multiply to the top and add to the bottom, with a different sentence for each way it fails). `xboxHint` goes in turn: the top, the bottom, then the pairs that multiply to the product, then "what number added to 3 makes 5?", and for a quadratic with no whole-number pair it says to use the quadratic formula or completing the square. `xboxFactored` groups the two numbers into brackets and writes `(x+2)(x+3)` only after the solver's `checkStep` agrees it keeps the quadratic's answers. Drawing: the two diagonals, four boxes, each state told by its edge and a mark as well as writing (right: thick solid edge and ✓; not yet: dashed and ✗; empty: dotted and ?), and the quadratic below. Filling in is by tapping and typing numbers, no drag: the bar's "Fill in the boxes" opens the details panel, whose four number fields say each check in words, with Hint, Write factored form and Clear the boxes; an equation's More menu has "Factor in an X-box". Voice and the command box: "make an x box" (from the selected or only equation), "x box for x squared plus 5 x plus 6", "x box product 6", "x box sum is 5", "x box factors 2 and 3" (or left and right, first and second), "x box hint" and "write the factored form" (changes the linked equation to `(x+2)(x+3)=0`, or adds one in the same undo step), with rows in the command box and the voice help. Read aloud: "X-box for x squared plus 5 x plus 6. Top box (the product): 6, right. …". Key hint for the selected X-box. Unit tests (`xbox.test.ts`, voice, runner) and `e2e/x-box.spec.ts`: keyboard only with no pointer press (wrong and right entries, hints, the write), the command box and voice, two switches only, axe in every theme with the bar and the details open. A person can't enter a box on the board itself yet: that is the details panel, voice or the command box. Open for B4: the whole-track check and the screen-reader checklist section.
- Step B4: done 11 December 2026 — Track B checked as a whole (2.10). `e2e/track-b.spec.ts` takes one problem through the track with one way of working each: make tiles, turn 2x + 3 = 7 into a mat and solve it (take 3 from both sides, split into 2 groups, write the equation), then factor x² + 5x + 6 in an X-box and write `(x+2)(x+3)=0`. With two switches only (Space and Enter, no pointer press; the equations are typed on the big keyboard in Add object's Formula, and the boxes filled by the bar's Change a box menu and by the details' +1 buttons), with dwell only (the pointer only rests; no press at all), and by voice only. Axe passes on a mat (bar and a menu open) and on an X-box (bar, details and a menu open) at the Largest button size in light, dark and high contrast. Read-aloud of a set, a mat and an X-box is checked (what they add up to, each box's check, the link). A new section 6b-3 of `docs/screen-reader-checklist.md`; the prototype has a small example of algebra tiles (plus plain and solid, minus hatched and dashed) and an X-box (✓ thick, ✗ dashed, ? dotted). Gaps fixed: (1) a switch or dwell user could not fill an X-box (its boxes were text fields, and the big keyboard types only into math and text boxes): the details have −1 and +1 buttons per box, the bar has a Change a box menu (the details are below the screen's edge for someone who can't scroll), and "x box top add 1", "x box left take away 1" work by voice and the command box; (2) Done typing in Add object's Formula sent Escape and cancelled the whole dialog, so a switch user could not add a typed equation: it now leaves the box for "Add the formula"; (3) the keyboard's button in a dialog put the big keyboard away the second time (it stays "open" after the box is left): the toggle looks at whether it is on screen; (4) "add two x tiles" with an equation selected and no tiles on the board said "Select the tiles first": it now makes a set. Not changed: "add three ones" (no "tile", no sign) is not read as tiles, since it is too general a phrase. Open, none blocking: at the Largest size the bar of a tall object with no room above or below is pushed to the top edge, under the top corners, so its first row can't be reached by a pointer (a keyboard, switch or dwell reach it, since the ring and Tab move the bar's focus); the X-box and the mat can't be entered on the board itself, only through the details, the bar, voice and the command box. Roadmap 2.10 can be marked Done.
- Step D1: done 12 December 2026 — pages (2.12). `WorkspaceDocument.pages` (optional, ordered `{ id, name }`; missing is one default page, `DEFAULT_PAGE_ID`) and each object's optional `page` (missing is the default page; one naming a page that is gone is shown on the first page, `pageOf`). A board saved before pages loads unchanged as one page and is saved without the list (`withPages` keeps it out for just the default unnamed page; `validateDocument`, `fromYDoc` and the autosave rows need no migration step, and `pages.test.ts` loads an old file, an old Y.Doc and an old store). Yjs: a `pages` Y.Map beside `objects` (a small Y.Map each, `name` and a fractional `z`), written by `writeDiff` and read by `readPages`, in the same undo manager. Four checked commands: `addPage`, `deletePage` (takes the page's objects too, so a frame's contents and graph links are let go as a delete does; undo restores both; `only` takes just the page, which is the undo of adding a page that objects already name), `renamePage` and `movePage`. The page being looked at is store state (`page`, `setPage`), not in the document, so two people can be on different pages; `pageView` (once per document and page, the very same objects, the document itself for one page) is what `App` draws, lists, scans and reads, and `runBoardCommand` finds in. Adds are stamped with the page being looked at in the action layer (`run` in `actions.ts`, `stampPage`: the default page is written as nothing), not in the store, so the store still applies a command exactly as given; a pasted copy drops its `page`; a stacking change reported by one page's view keeps the other pages' places. Switcher: `PagesPanel` at the top of the List drawer on every board (Previous, a "Page 2 of 3" button that opens the list of pages with the current one marked in words and `aria-current`, Next, Add a page; open, also Name, Move earlier, Move later, Delete) and `PageBar`, an island by the zoom bar with Previous, a menu (Add, Name, Move, Delete) and Next, only with two or more pages. Alt + Page Down and Alt + Page Up turn the page (in the shortcuts dialog); voice and the command box: "next page", "previous page", "first page", "last page", "go to page 3", "add a page", "rename this page to Warm-up", "delete this page"; each arrival is announced ("Page 2 of 4, 3 things", with a name first) by the app as the page changes, and Read aloud and "read the board" begin with "Warm-up. Page 2 of 4. The page has 3 objects." Also: Clear board drops the pages. Tests: `pages.test.ts` (migration, model, validation, each command with its inverse, the store), property tests in `sync.test.ts` (the random three-store test now includes page commands, `validDocument` makes boards with pages and objects on missing pages, and a new random test goes between, adds, names, moves and deletes pages and draws on whichever page each store looks at; every store ends with distinct pages and every object on exactly one), voice parser and runner tests, `PageControls.test.tsx` (with axe), and `e2e/pages.spec.ts` (adds pages, draws on each, goes by tapping, keys and words, reloads, deletes and undoes; one-page board unchanged; Tab and Enter only; axe at Largest in every theme). Also fixed before it: the contextual bar of a tall object with no room above or below is now put beside the object, or over it at the bottom of the board, not at the top edge under the corners (`placeBar`). Left for D2 and D3: the background layer, templates, moving an object to another page, and a Track D section of the screen-reader checklist (D4).
