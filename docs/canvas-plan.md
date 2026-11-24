# MathCanvas's own canvas (1.0)

**Written:** 24 November 2026. **Roadmap item:** 1.0, "MathCanvas's own canvas (SVG, so every object is in the page for screen readers), replacing Excalidraw: pan and pinch zoom, pen, shapes, text and selection, with equations, graphs and geometry as real objects rather than embeds. Same document, commands and undo underneath." The owner decided on 24 November 2026 to build it now; 1.1 to 1.7 wait for the prototype tests, and 1.8 moves the remaining features over and removes Excalidraw.

This is the plan for 1.0, then the build in steps of one to two hours. Each step leaves the app working and tested. The new canvas sits behind a hidden setting until 1.8, so `main` and everyone testing it keep Excalidraw.

## 1. Today

**The boundary.** Nothing outside `src/canvas/excalidraw/` imports Excalidraw. `src/canvas/index.ts` lazily loads `ExcalidrawCanvas`, and the app talks to it only through `CanvasViewProps` and `CanvasController` (`src/canvas/types.ts`): the document and selection go in; `onChanges`, `onSelectionChange`, `onToolChange` and `onZoomChange` come out; the controller pans, zooms, converts points (`toScene`, `toClient`), finds objects (`objectAt`, `screenBounds`, `boundsOf`) and sets the drawing style. The new canvas implements the same two interfaces, so `App.tsx`, the outline, voice and the editors don't change.

**What Excalidraw does for us.** Drawing (its static canvas, roughness 0), hit testing, selection with click, Shift and drag box, move, resize and rotate handles, the tools in `CANVAS_TOOLS` (select, hand, rectangle, ellipse, diamond, arrow, line, freehand, text, eraser), text editing in place, text inside shapes and on arrows, arrow binding, frames (wrap in frame, names, clipping), pictures (paste, drop, its file store), copy and paste, its right-click menu, pan, scroll and zoom, pen detection ("pen mode"), arrow keys moving a selection, and the Nunito font for board text.

**What the adapter maps.**

- `mapping.ts`: `elementToObject` turns an element into a document object; `diffScene` compares the scene with the document it was last given (only elements whose `version` moved past the baseline) and returns `ObjectChange`s (`add`, `update`, `delete`, `reorder`); `diffObject` limits each type to the fields the canvas may change (`CANVAS_FIELDS`); `selectedObjectIds` maps Excalidraw's selection, including a shape's inner text, to object ids.
- `build.ts`: `buildElements` turns an object back into elements, carrying Excalidraw-only details from the previous element (`carryFrom`).
- `ExcalidrawCanvas.tsx`: `SceneSync.push` redraws from `doc`, keeping an element when `shown.get(id) === obj` (reference skipping), and reports edits only once a gesture ends (`isInteracting`). It also replaces Excalidraw's pinch (it zoomed around the moving midpoint), forwards wheel events that land on embeds, pans with arrow keys when nothing is selected, and undoes Excalidraw's "pen mode" unless the student chose "Only a stylus draws".
- `strokeWidths.ts`: shapes and lines are drawn thicker than their stored width, to match the pen.
- `exportScene.ts`, `exportImage.ts`, `mathPicture.tsx`: "Copy as PNG / SVG" with equations and graphs drawn as pictures of themselves.

**What's an embed.** Equations, graphs and geometry are Excalidraw `embeddable` elements with a `mathcanvas:` link, their content copied into `customData` (`EmbeddedContent`). `EmbeddedObject.tsx` fills each box with live DOM: `EquationView` (MathLive markup through `sanitizeMathMarkup`), `GraphView` (a JSXGraph board, a `<canvas>` for shading, `AxisNumbers` and `PlanePieces` in SVG) or `NumberLineView` (SVG), `GraphSliders` (HTML range inputs), and `GeometryView` (SVG). It's memoized on the element's `version`, and `mc-embed-inert` keeps graphs from catching the board's pointer. Equation resizing scales the font (`equationScale`).

**What breaks or changes when it goes.**

- **End-to-end tests:** the helpers in `e2e/helpers.ts` read the scene through the `__excalidrawAPI` test hook (`sceneElements`, `canvasSelection`) and drag on `.excalidraw__canvas.interactive` (`dragOnCanvas`). Specs that use them or Excalidraw selectors: `math` (71 lines), `canvas-sync` (21), `voice` (16), `copy-picture` (15), `frames` (15), `links` (10), `keyboard` (8, focusing `#canvas-region .excalidraw`), `graphing` (6), `persistence` (5, `.excalidraw__embeddable-container .ML__latex`), `a11y` (3, including skipping `.excalidraw` in the button-size check), `pictures` and `solving` (3), `geometry` (2), `graph-grid`, `geometry-marks` and `hosting` (1). `e2e/test.ts` ignores Excalidraw's esm.sh font fallback. The other geometry specs, `read-aloud` and `sound` don't touch the canvas.
- **App:** F6's canvas target is `#canvas-region .excalidraw` (`App.tsx`, `REGIONS`); double-click and Enter editing use `objectAt`.
- **Unit tests** `mapping.test.ts`, `exportScene.test.ts` and `strokeWidths.test.ts`, and `scripts/copy-excalidraw-assets.mjs` (run by `predev` and `prebuild`), go with Excalidraw in 1.8.
- **Visible changes** (all settled by the prototype or the README): dragging the empty board pans, as in the prototype, instead of drawing a selection box (Shift + drag draws one); board text uses the student's font setting, fixing the README's "Canvas text always uses Nunito"; graphs, equations and geometry take the pointer like any object. Excalidraw-only details the document never saved (groups, locks, arrow bindings, sketchiness, crop) are gone in 1.8.

## 2. Structure

```
<main id="canvas-region">
  <div class="mc-board" tabindex="-1">           the board: pan and zoom gestures land here
    <svg class="mc-board-svg" role="group" aria-label="Board">
      <g class="mc-view" transform="translate(tx ty) scale(s)">
        <g data-object-id="…" tabindex="0" role="group" aria-roledescription="equation" aria-label="Equation 1">
          <desc>Equation at 120, 80: y equals 2 x plus 1</desc>
          … the object's own SVG, and a hit area …
        </g>
        …one per id in doc.order…
      </g>
      <g class="mc-selection">…outline and handles, sized in screen pixels…</g>
    </svg>
    <div class="mc-board-html" aria-hidden="true" style="transform: …same…">
      …equation glyphs and graph sliders, one box per object, placed over its <g>…
    </div>
  </div>
  …the editors drawn over the board today (InlineMathEditor, GraphEditPanel, LinkIcon…)…
</main>
```

- **One SVG holds every object.** Each is one `<g>` with `data-object-id` set to its id, painted in `doc.order` (bottom first), so z order is DOM order and "bring to front" is a `setOrder` command, as now. Shapes, lines, arrows, pen strokes, text (`<text>` with a `<tspan>` per line), frames (edge, name, and a `clipPath` for what's inside), pictures (`<image href="data:…">`, allowed by `img-src`), geometry (`GeometryView`'s `<svg>`, nested) and graphs (section 5) are native SVG.
- **Equations: an HTML layer over the SVG, not `foreignObject`.** MathLive's markup is HTML laid out with relative positioning (`top`, `left`, `vertical-align` are in the sanitizer's allowed styles), and WebKit draws positioned HTML inside a transformed `foreignObject` in the wrong place. iPads come first, so the glyphs go in one `div` stacked over the SVG with the same transform, each at its object's box. The equation is still a real object: its `<g>` in the SVG has the focus, the name, the hit area and the selection; only the glyphs are painted in the layer, `aria-hidden`. Screen readers lose nothing, since the spoken form is on the `<g>`. Trusted Types and the sanitizer are the same either way: one sink, `EquationView`, through `sanitizeMathMarkup`. The cost is the one Excalidraw has today: equation glyphs always draw above strokes. Graph sliders (HTML range inputs, so they stay real form controls) live in the same layer.
- **The viewport** is `{ tx, ty, s }` in a small store, like `useCanvasZoom`. Panning and zooming set the `transform` attributes directly, once per animation frame, without a React render; only the zoom percentage subscribes. Pure helpers in `src/canvas/svg/viewport.ts` do zoom-around-a-point, limits, fit and the `toScene` / `toClient` round trip, with unit tests.
- **Rendering only what changed.** `Board` maps `doc.order` to `<ObjectView key={id} object={doc.objects[id]} />`, and `ObjectView` is `memo`ized on the object's reference (and theme). `applyCommand` and the Yjs read-back keep unchanged objects as the same reference (`docs/yjs-plan.md`, section 2), so an edit renders one object and a remote change renders only what it touched. No `SceneSync`, baseline or diff is needed: the document is the only scene.
- **Hit testing** uses the browser: `event.target.closest("[data-object-id]")`, and `document.elementsFromPoint` for `objectAt`. Thin lines and pen strokes get an invisible hit stroke at least 16 screen pixels wide (`vector-effect: non-scaling-stroke`), so they're easy to pick. A frame is hit only on its edge and name, as today. The selection box picks objects whose bounds fall inside it, from pure bounds functions (`src/doc/geometry.ts`), with tests.
- **Dark and high contrast:** the drawing keeps today's look by applying the inversion Excalidraw and `mc-embed-dark` use to the object layer only, so palette colors look as they do now; handles, outlines and focus rings use the theme tokens.

## 3. Interaction

Everything changes the document through `createActions` (`src/doc/actions.ts`): `applyChanges` for a finished gesture, `moveBy`, `resize`, `rotate`, `addShape`, `addText`, `setText`, `remove`, `select`. Undo, Yjs and saving don't change. A gesture shows a live preview by changing that object's `transform` only, and commits one command when it ends, so a drag is one undo step and nothing is written while the pointer is down.

- **Pan:** drag on the empty board (one finger, mouse or pen with the Select or Hand tool), two fingers, scroll or arrow keys with the board focused (60 px, Shift four times as far, as today). **Zoom:** Ctrl or ⌘ + scroll and trackpad pinch around the pointer; two-finger pinch around the fingers, reusing `Pinch` (`src/ui/pinch.ts`) so a two-finger pan doesn't shimmer; the zoom buttons through `zoomIn`, `zoomOut`, `resetZoom` and `fitToContent`. Limits stay today's 10% to 3000% until the prototype tests say otherwise (the prototype uses 25% to 300%).
- **Select:** click or tap an object; Shift + click adds or removes one; Shift + drag on the empty board draws a box; Ctrl + A selects all; Escape clears. The selection shows an accent outline and handles.
- **Move, resize, rotate:** drag a selected object to move it (after 4 px, so a tap never moves it). Handles are at least `--mc-size-target` on screen (44, 56 or 64 px with Button size; never under 44, even at Compact), 8 px apart, and keep that size at every zoom. When the object is too small on screen for corner handles to fit apart, it shows one handle below it. Rotation has its own handle, snapping to 15° steps unless Alt is held. Equations resize by font size (`equationScale` moves from `mapping.ts` into `src/doc`), lines, arrows and pen strokes by scaling their points (`scalePoints`). **Nothing needs a drag** (Guiding rule 3): arrow keys move the focused object 10 units (Shift + arrow, 1), one undo step per run of presses (the `coalesce` key), and the details panel already takes exact position, size and rotation.
- **Pen:** pointer events with `getCoalescedEvents()` for smooth lines, real pressure when `pointerType` is `pen`, simulated otherwise (as Excalidraw does), smoothed and outlined with `perfect-freehand` (section 7). The stroke draws as one live path and is added as a `freehand` object when the pointer lifts. "Only a stylus draws" keeps working: once a pen has been seen, fingers pan and pinch. A second finger landing cancels the stroke and starts a pinch.
- **Shapes:** drag out a rectangle, oval or diamond, or tap once to place one at the default size (no drag needed). Lines and arrows: drag, or tap the start and then the end. New shapes take the drawing style from `setDrawingStyle`, and the tool goes back to Select, as today.
- **Text:** with the Text tool, tap to place a text box; Enter, double-click or typing on a selected text edits it. Editing uses an HTML `textarea` over the board, scaled with it, in the board font; Escape or clicking away finishes. Text inside a shape is wrapped to the shape by `textLayout.ts` (canvas `measureText`, cached, with tests).
- **Equations, graphs and geometry** edit as today: double-click or Enter opens `InlineMathEditor`, `GraphEditPanel` or Geometry mode, which find the object through `screenBounds` and `toClient`. A graph being edited (`useCanvasEditing`) takes the pointer, so its points drag.

## 4. Accessibility

- **Every object is in the page and focusable:** `<g tabindex="0" role="group" aria-roledescription="…" aria-label="{displayName}">` with a `<desc>` holding `describeInDocument`, the outline's own description (SVG's `<title>` would show a hover tooltip, so it isn't used). Equation glyphs, graph drawings and geometry drawings are `aria-hidden`; their meaning is in the description. Focus selects (quietly when it's the same selection).
- **Keyboard, as the prototype does:** Tab and Shift + Tab walk the objects in reading order (rows from the top, then left to right, the prototype's `bands`), each followed by what's inside it (graph sliders); after the last object Tab leaves the board. Enter edits, Escape finishes editing, then clears the selection, then returns to the board. Delete or Backspace removes. Arrows move the focused object, or pan when the board itself is focused. F6 lands on the board (`REGIONS` gets the new target). Letter shortcuts keep working through `App.tsx`.
- **Announcements:** unchanged. The store speaks each step's label after do, undo and redo (`lastEvent`), and `App.tsx` announces selection and tool changes. A drag says "Moved Rectangle 1" once, when it ends.
- **Design system:** focus ring `--mc-focus-width` in `focus`, 2 px outside, kept the same width on screen at every zoom (`non-scaling-stroke`), 4 px in high contrast; handles at `--mc-size-target`; selection in `accent` with handles, never color alone; Reduce motion makes fit, scroll-into-view and zooming instant. Tokens only, no literal colors or sizes in the chrome.
- **Checks:** axe on the new board in every theme, empty and with every object type, and on the button-size check (now including the board's handles); unit tests for reading order and the keyboard model; a new section in `docs/screen-reader-checklist.md` for the board (each object read with its type, name and description; Tab order; editing and leaving; moving by arrow keys), run with NVDA and VoiceOver on Mac and iPad before 1.8.

## 5. Security

**`'unsafe-eval'` goes from the page in 1.0** (`docs/security-design.md`, section 8, item 1).

- **What needs it today:** only the Compute Engine's `compile` (`compiled` in `src/math/functions.ts`, used by `parseFunction` and `compileNumber`, so by graphs, sound, descriptions, the number line and solving). Every Compute Engine compile target generates code. JSXGraph doesn't need it for us: it evaluates strings only through JessieCode, and we hand it JavaScript functions; its only other `new Function` is a feature check (`supportsES6`) that nothing calls.
- **Decision: evaluate without generating code, in the page.** A small evaluator (`src/math/evaluate.ts`) walks the boxed MathJSON once and builds a tree of plain closures: numbers, symbols, `Add`, `Multiply`, `Power`, `Sqrt`, `Abs`, trig, logs and the rest of what graphs use. Anything it doesn't know is "can't plot", as a failed compile is today. A worker is the wrong fit: plotting, dragging, sound, descriptions and solving all call these functions synchronously, many thousands of times. Closures are fast enough to plot (to be measured in step 2).
- **Graphs move to our own SVG plotting on the new canvas.** JSXGraph only draws the axes, the grid and the curves for us now; the axis numbers, placed points, lines and shading, the grid steps and the arrowheads are already ours (`axisNumbers.ts`, `PlanePieces.tsx`, `gridSteps.ts`, `arrowheads.ts`, `implicit.ts`). Sampling a curve once per screen pixel, splitting it where it jumps or isn't defined, is a small, well-tested job (`src/math/plot.ts`). Then a graph is real SVG in the board, styled by our tokens, and it brings no inline styles or HTML of its own. JSXGraph stays where it is today (the Excalidraw canvas and Interactive graphing) and goes in 1.8 or 1.4.
- **Trusted Types with one policy.** `src/security/trustedTypes.ts` creates the policy, which only calls `sanitizeMathMarkup`; `EquationView` and `measureEquation` set their markup through it. The page's policy can't depend on a setting, so on the new canvas `main.tsx` adds a `<meta http-equiv="Content-Security-Policy">` with `require-trusted-types-for 'script'` before anything renders (a meta policy can only add restrictions). MathLive's own editor (`math-field`) writes HTML too, so the policy is also the `default` one, and the step measures what reaches it. Excalidraw isn't loaded on the new canvas, so its HTML doesn't matter there. The whole app gets the header in 1.8.
- **No third-party requests:** nothing new is fetched; fonts are this site's. Excalidraw's esm.sh font fallback goes in 1.8.

## 6. Migration

- **A hidden setting.** `canvas: "excalidraw" | "svg"` in `src/settings/settings.ts`, default `"excalidraw"`, not shown in Settings. Opening the app with `?canvas=svg` (or `?canvas=excalidraw`) sets it, so the owner and the tests can try the new board on the `redesign` test link. `src/canvas/index.ts` lazily loads whichever is chosen, so the new board doesn't download Excalidraw.
- **In 1.0:** the board, every object type drawn (frames and pictures drawn, not yet made), pan and zoom, selection, moving, resizing and rotating, pen, shapes, text, the editors for equations, graphs and geometry, the keyboard and screen-reader model, our own graph plotting, no `'unsafe-eval'`, Trusted Types on the new board.
- **In 1.8:** the eraser, making frames, pasting and dropping pictures, copy and paste, the right-click menu, copy as picture (simpler: the board is already SVG), the default switched and Excalidraw removed with its adapter, tests, assets script, overrides stylesheet, font-fallback exception and README limitations.
- **End-to-end tests:** the helpers become board-neutral first. `sceneElements` and `canvasSelection` read the document and selection through a read-only test hook on the store (E2E builds only, like `__excalidrawAPI`), and `dragOnCanvas` drags on `#canvas-region`. Excalidraw-specific checks (its context menu, frames, pictures) are tagged `@excalidraw`. A second Playwright project, `svg-board`, opens every page with `?canvas=svg` and runs every spec not tagged `@excalidraw`, so the same tests prove both boards. `e2e/board.spec.ts` covers what only the new board does (handles, reading order, tap to place). A WebKit project runs `board.spec.ts`, since iPads come first.

## 7. Dependencies

- **`perfect-freehand` 1.2.0** (MIT, about 4 KB, no dependencies of its own) for pen strokes. It's what Excalidraw draws them with today, already in `node_modules` through Excalidraw, so strokes look the same. Routine under the playbook (small, a license that fits AGPL, a routine job): add it as a direct dependency, pinned.
- **Nothing else.** JSXGraph and Excalidraw stay until 1.8 and are then removed.
- The WebKit Playwright project needs Playwright's WebKit build in CI and locally. If downloading it needs a new host in the cloud environment, that's the owner's call (the playbook); the project waits until then and the rest goes on.

## 8. Risks and open questions

**For the owner:**

1. **Trusted Types timing.** The security design puts Trusted Types in 1.0. This plan turns them on for the new board in 1.0 and for the whole page in 1.8, when Excalidraw goes. If MathLive's editor writes markup the static allowlist removes, the default policy needs a second, wider allowlist just for MathLive's editor. That's a change to section 8, item 2, so it would go to the owner and the reviewer first.
2. **Arrows no longer follow shapes (1.8).** Excalidraw binds arrows to shapes on the board (not saved, and not when moved from the outline). The document has no bindings. Dropping them is simplest; keeping them means adding bindings to the document. Asked before 1.8, not needed for 1.0.

**For the prototype tests, not blocking:** Tab order on the board is spatial (the prototype) while the outline lists `doc.order`; whether the outline should follow the same order. The zoom limits (today's 10% to 3000%, or the prototype's 25% to 300%). Moving by arrow keys 10 units at a time (Excalidraw moves 1).

**Risks:**

- **WebKit and iPads.** Pointer capture, pinch and `getCoalescedEvents` differ in Safari; only Chromium runs in CI now. The WebKit project and a hand check on an iPad by the owner cover it.
- **The evaluator must match the Compute Engine.** A property test compares it with `compile` (allowed in Node) on random expressions, and on every function in the unit and e2e tests.
- **Excalidraw also uses `new Function`** (the WebAssembly glue in `chunk-EIO257PC.js`, which looks like its font subsetting for export). If it runs in the page, dropping `'unsafe-eval'` would break copy as picture on the old board until 1.8. The policy guard in `e2e/test.ts` will show it in step 2; if it does, copying falls back to Excalidraw's own copy without subsetting, or `'unsafe-eval'` waits for 1.8 and the owner is told.
- **Performance** on a 500-object board: pan and zoom change one transform; an edit renders one object. Measured in step 16.

## 9. Build steps

Each step: what changes, the tests that prove it, and that both boards keep working (`npm run check` passes, with the `svg-board` project once it exists). Update the board and the roadmap as each lands.

1. **The empty board behind a setting.** The `canvas` setting and `?canvas=`; `src/canvas/index.ts` picks the canvas; `src/canvas/svg/SvgCanvas.tsx` with an empty SVG, the viewport, pan (drag, scroll, arrow keys), Ctrl + scroll and pinch zoom, and the controller's view functions (`zoomIn`, `zoomOut`, `resetZoom`, `setZoom`, `pan`, `toScene`, `toClient`, `getViewportCenter`, `focus`, `getZoom`, `forwardWheel`). **Tests:** `viewport.test.ts` (zoom around a point, limits, round trip); `e2e/board.spec.ts` (loads with `?canvas=svg`, buttons change the percentage, Ctrl + scroll, drag pans, simulated pinch); axe on the empty board.
2. **Functions evaluated without generating code.** `src/math/evaluate.ts`; `compiled` in `functions.ts` uses it. **Tests:** unit tests per operator; a fast-check property test against the Compute Engine's `compile`; every function string in the tests; plotting time on a busy graph measured against today's. All e2e tests pass.
3. **`'unsafe-eval'` dropped.** Removed from `public/_headers`, with its comment, `docs/hosting.md` and section 8 of the security design updated; `scripts/pages-headers.test.ts` checks it stays out. **Tests:** the whole e2e suite under the new policy (the guard fails on any violation); the Excalidraw finding above recorded.
4. **Drawn objects.** `ObjectView` for shapes, lines and arrows (arrowheads, today's stroke widths), pen strokes (`perfect-freehand`), text (the font setting), frames and pictures, in `doc.order`, memoized on the object. **Tests:** jsdom tests that each type renders with its id, style and position, and that an edit to one object renders only it; `board.spec.ts` opens a saved board with every type.
5. **Equations, geometry and graphs on the board.** The HTML layer with `EquationView` and `GraphSliders`; `GeometryView` nested; graphs through today's `GraphView` in the HTML layer for now. **Tests:** e2e: an equation's MathLive markup, a graph's curve and sliders, a geometry's shapes all show at the right place after pan and zoom.
6. **Tests run on both boards.** Board-neutral helpers and the store test hook, `@excalidraw` tags, the `svg-board` project. **Tests:** every untagged spec passes on Excalidraw unchanged; on the new board, the specs that only read (outline, persistence, read-aloud, sound) pass, and the rest are listed as expected failures for the later steps to clear.
7. **Objects in the accessibility tree.** `tabindex`, roles, names and `<desc>`; reading order (`readingOrder.ts`); Tab and Shift + Tab; focus selects; Enter, Escape, Delete; F6. **Tests:** unit tests for reading order and keys; `keyboard.spec.ts` on both boards; axe with every object type in every theme.
8. **Selecting with the pointer.** Click, Shift + click, Shift + drag box, Ctrl + A, Escape; the selection outline; `objectAt`, `screenBounds`, `boundsOf`, `scrollToObjects` with Reduce motion. **Tests:** `canvas-sync`'s selection test on both; box-selection unit tests.
9. **Moving.** Drag to move with a live preview and one `moveBy` at the end; arrow keys with coalescing. **Tests:** "dragging is one undoable step" on both boards; arrow moves and their announcement.
10. **Resizing and rotating.** Handles at `--mc-size-target`, 8 px apart at every zoom and Button size, the single handle for small objects, rotation with snapping; each type resized its own way. **Tests:** handle sizes at every Button size and at 25% and 400% zoom; resize and rotate are one undo step each; equations keep their proportions.
11. **Shapes.** Drag or tap to place a rectangle, oval or diamond; drag or two taps for a line or arrow; the drawing style; back to Select. **Tests:** "a shape drawn with the mouse appears in the outline, selected" and the tool shortcuts on both boards; tap to place.
12. **The pen.** Coalesced events, pressure, smoothing, the live stroke, "Only a stylus draws", a second finger cancels. **Tests:** "freehand drawing becomes an object" on both; synthetic pen and touch pointer events for stylus-only and the cancel.
13. **Text.** Place, edit and finish text; text inside shapes, wrapped. **Tests:** `textLayout` unit tests; "text typed into a shape is read out in the outline" on both; editing text by keyboard only.
14. **The editors in place.** Double-click and Enter open the equation, graph and geometry editors on the new board; a graph being edited takes the pointer; link icons follow their objects. **Tests:** `math`, `graphing`, `solving`, `geometry` and `links` specs pass on the new board.
15. **Graphs in our own SVG.** `src/math/plot.ts` (sampling, breaks at jumps and gaps) and a `GraphPlot` that draws axes, grid, curves and shading as SVG, with `AxisNumbers`, `PlanePieces` and `NumberLineView`; the new board stops using JSXGraph. **Tests:** `plot.test.ts` (1/x, tan x, √x, x = y², inequalities); `graph-grid` and `graphing` specs on both; a screenshot of the same graph on both boards, compared by eye in the step's notes.
16. **Trusted Types on the new board, and speed.** The policy module, `EquationView` and `measureEquation` through it, the meta policy on the new board, and what MathLive's editor sends to the default policy. A 500-object board measured for pan, zoom and edits. **Tests:** the `svg-board` project passes with no policy violations; the timings recorded here; if MathLive needs more than the allowlist, stop and ask (section 8, question 1).
17. **Finish 1.0.** The WebKit project for `board.spec.ts` (if its download is allowed); the board's section in `docs/screen-reader-checklist.md`; high contrast and Reduce motion checks; `docs/roadmap.md` and the teacher page updated (1.0 Done, the new board on the test link with `?canvas=svg`), and the prototype checked against what was built. **Tests:** the whole suite on both boards.

That's about 17 steps, 25 to 35 hours. After step 17, 1.8 finishes the move (section 6) and removes Excalidraw.
