# Geometry mode: spec for Claude Code

Paste this whole file (or point Claude Code at `docs/geometry-spec.md`) as the task.

## 0. How to work

- Read `README.md`, `SPEC.md` and the Interactive graphing code first (`src/ui/graphing/`, `src/math/pieces.ts`, `src/ui/math/PlanePieces.tsx`, `src/voice/graphingCommands.ts`, `src/doc/mathActions.ts`). **Geometry is a sibling of Interactive graphing and must reuse its patterns**: enlarged mode, left sidebar (bottom on phones), drag-out-or-tap-then-place, grab spots with arrow-key nudging, options menu beside the selection, per-change undo steps, `aria-live` announcements, voice commands, drag readouts with a halo, `inert` board behind the mode.
- Keep pure logic in `src/math/` with Vitest tests; keep UI in `src/ui/geometry/`. Follow the doc-model rule: the document model is the source of truth, and the canvas is one view.
- Every drag has a keyboard or typed alternative (SPEC section 3.3). Touch targets are at least 44px, WCAG 2.2 AA, `prefers-reduced-motion` respected.
- Add Playwright e2e (`e2e/geometry.spec.ts`) and an axe check. Run `npm run check` before finishing. Update `README.md` with a Geometry section in the same style as the Interactive graphing one.
- Build in the phases in section 9. Commit per phase.

## 1. What it is

A new **Geometry** object on the board plus a new enlarged **Geometry mode** (opened like Interactive graphing: a button in the object's details panel, the `I`-style shortcut (pick a free letter, check `ShortcutsDialog`), or voice "geometry mode"). A Geometry object has a background (blank, dot grid, or unit grid, section 5) and a list of **figures**. Students and teachers use it to build, measure, label and reshape polygons and circles without drawing precisely.

## 2. Data model (`src/doc/types.ts`)

```ts
interface Geometry extends ObjectBase {
  kind: "geometry"
  width: number; height: number            // board box, same as Graph
  unit: number                             // pixels per 1 unit on screen (zoom)
  background: "blank" | "dots" | "grid"
  points: GeoPoint[]                       // every vertex, id + x,y in unit coords (floats)
  figures: Figure[]
  wholeSides: boolean                      // the persistent lock (section 4)
}
type Figure =
  | { id; type: "polygon";  vertexIds: string[]; style; marks }   // 3..12 vertices
  | { id; type: "circle";   centerId; radius; style }
  | { id; type: "segment";  aId; bId; style }                     // free segment/ray/line
interface Marks {                            // all per-figure, individually toggleable
  sideLengths: Record<sideIndex, boolean | { text?: string }>     // show length label (optionally custom text, e.g. "x")
  angles: Record<vertexIndex, boolean | { text?: string }>        // show arc + degree label
  tickEqualSides: boolean                    // tick marks on equal sides (||, |||)
  arcEqualAngles: boolean                    // matching 1/2/3 arcs on equal angles
  rightAngleSquares: boolean                 // square instead of an arc at 90 degrees
  vertexLabels: boolean                      // A, B, C... (auto-named like graph points)
}
```

- Vertices are shared `GeoPoint`s so two figures can share a corner and move together (triangle glued to a square).
- Store floats. Display lengths rounded to 2 decimals and drop trailing zeros; a length within 0.005 of an integer **shows and reads as that integer** (so snapped sides say "5", not "5.00").
- Add `validate.ts` rules, `factories.ts` creators, `describe.ts` descriptions, and a Dexie migration if the schema is versioned. Undo/redo through the existing command layer: **one drag, one preset, or one normalize is exactly one undo step**.

## 3. Interface (mirror the graph editor)

**Sidebar items** (icons like `graphingTools.tsx`; first letter or number key picks them; Enter on an item drops one in the middle, focused):

| Group | Items |
|---|---|
| Select | **Select**, **Move and zoom** (the only thing that pans or zooms, as in graphing) |
| Shapes | **Triangle, Quadrilateral, Pentagon, Hexagon** (preset sizes), **Polygon** (click points, click the first or press Enter to close, 3 to 12), **Circle**, **Segment / Ray / Line** |
| Presets | A **More shapes** flyout (section 6): Right triangle 3-4-5 and friends, Square, Rectangle, Rhombus, Parallelogram, Trapezoid, Kite, Isosceles, Equilateral, Regular n-gon |
| Marks | **Side lengths** toggle, **Angles** toggle (apply to the selection, or to every figure if nothing is selected) |
| Tools | Section 7 (measure, protractor, ruler, midpoint, etc.) |

- A shape is **dragged out onto the canvas, or its item is tapped and then the canvas**; the item turns off after placing (exactly like graphing). Dropping onto the canvas places it centered on the drop point at a default size of about a quarter of the view, with whole-number sides where the shape allows.
- **Polygon tool**: each click adds a vertex (snaps per section 4), a live ghost edge follows the pointer, Enter or clicking the first vertex closes it, Escape cancels, Backspace removes the last vertex. Self-intersecting results are allowed but flagged ("Sides cross") in the description, not blocked.
- **Selecting**: click a figure to select it and open its **options menu beside it** (never over it): color and fill, line style, vertex labels, **Side lengths**, **Angles**, **Equal marks**, **Regularize**, **Whole sides**, Duplicate, Delete. Shift-click adds to the selection, drag a box selects, Ctrl+A selects everything. Several selected figures show only the options they share, and a change applies as one undo step ("Made 2 triangles blue").
- **Grab spots** on each vertex and midpoint-of-side handle, all focusable. Arrow keys move a vertex by one grid step (Shift: 5, with the same rule as graphing); the Whole sides lock applies to those moves too.
- **Click a side length label or an angle label to edit it by typing** (section 4.3). Tab moves between the labels of a figure.
- **Drag readouts** (as `dragReadout.ts`): while a vertex moves, show the two adjacent side lengths and the vertex angle beside it, with a halo, no box, moving away from the pointer near the edges. While a whole figure moves, show nothing but its name.
- Undo/Redo, mic, **Read figure** and **Done** live in the top bar, like graphing. Escape goes back to Select, then closes.
- Color, rounding and look follow the existing themes (high-contrast included). Colors never carry meaning alone: right angles also get the square mark, equal sides also get ticks, selected also gets a thicker outline.

## 4. Manipulating shapes

### 4.1 Free dragging
Dragging a vertex moves only that vertex (a triangle, quad or n-gon deforms freely). Dragging the body slides the whole figure. Dragging a side's midpoint handle slides that side parallel to itself, keeping both neighbors attached. Circles drag by center and resize by an edge handle.

### 4.2 Whole-number snapping (the Ctrl rule)
Unlike Interactive graphing, geometry **starts free** because shapes need to be reshaped freely, but whole-number lengths are one gesture away:

- A visible **Whole sides** toggle (a lock icon, in the top bar and the figure's options menu, persisted per Geometry object as `wholeSides`) sets the default.
- **Holding Ctrl (⌘ on a Mac) flips the current default for as long as it is held**, mid-drag as well (listen to key events during the drag, exactly as `InteractiveGraphing.tsx` does around line 597). A tiny pill by the toolbar always says which mode is active: "Sides: free" / "Sides: whole numbers", with "Hold Ctrl to switch" as a tooltip. Touch users, who have no Ctrl, use the toggle; do not make touch need a modifier.
- **What snapping means while dragging vertex V**:
  1. Find V's neighbors N1, N2.
  2. Candidate positions are where `|V-N1|` and `|V-N2|` are both whole numbers (intersections of the integer-radius circles around N1 and N2). Pick the candidate nearest the pointer, within a capture radius (about 14px). If one neighbor only, snap the length to the nearest integer along the pointer's direction.
  3. If no candidate is in range, fall back to snapping `|V-N1|` only (the side being "led" by the drag direction), then free. A faint ring or tick previews the snap target so the student sees where it will land.
  4. When the figure has grid-aligned vertices, also accept unit-grid points (they give whole sides on axis-aligned edges).
  5. **Angles do not snap** here, except that right angles within about 2 degrees of 90 snap to 90 and say so in the readout (cheap and valuable; toggle off in Settings).
- Moving a whole figure snaps its first vertex to the grid, not the lengths (translation never changes lengths).
- Everything above lives in pure functions in `src/math/geoSnap.ts` with tests: `snapVertex(figure, vertexIndex, pointer, {whole, captureRadius}) -> {x, y, snapped: "both"|"one"|"grid"|"none"}`.

### 4.3 Typing exact values (the most reliable whole-number path)
- Click a side's length label (or focus it and press Enter) to edit it: type `5` and the shape **solves** to make that side 5.
- Which vertex moves: the side's *later* endpoint moves along the side's current direction (so a bigger/smaller length extends/shortens it). Option in the editor: "Keep the center fixed", which scales symmetrically.
- If the figure has an active **constraint** (section 4.5), a typed length respects it (editing one side of a rhombus changes all four; editing one side of a square scales it; a rectangle's opposite side follows).
- Clicking an angle label types an angle: the *next* side rotates about the vertex to make it, with the same constraint behavior.
- Fields use `MathField`/the existing numeric input patterns, accept `5`, `5.5`, `3/2`, `sqrt(2)` (shows 1.41), and reject nonsense with a one-sentence message.

### 4.4 Reset and normalize (the sleek part)
Two small, always-visible buttons in the options menu (and top bar when a figure is selected), plus matching right-click and keyboard entries:

- **Reset angles**: *equalizes angles to the figure's natural form while keeping each side's direction roughly where it is*: triangle becomes 60/60/60, quadrilateral becomes 90 degrees at every vertex (a rectangle: keeps the longest two opposite sides' proportions), n-gon becomes equiangular (interior angle `(n-2)*180/n`).
- **Reset sides**: equalizes lengths: triangle becomes equilateral, quadrilateral becomes a rhombus or square (equal sides, keeping current angles unless Reset angles was also pressed), n-gon becomes equilateral.
- Pressing **both** gives a regular polygon (square, regular pentagon...). Each press is one undo step, and the figure keeps its centroid and approximate size (area-preserving for angles, perimeter-preserving for sides), so it doesn't jump around or run off screen.
- The change is a **short eased tween** (about 250 ms, instant when `prefers-reduced-motion`), and the result announces itself ("Reset angles: Quadrilateral ABCD, all four angles 90 degrees, sides 4, 3, 4, 3").
- Implementation: pure `src/math/normalize.ts` (`resetAngles(figure)`, `resetSides(figure)`) using a least-squares solve toward the target angles/lengths from the current vertex positions (iterative constraint relaxation is fine). Tests: idempotent, preserves vertex count, handles degenerate (zero-length side, collinear) input by nudging, never returns NaN.

### 4.5 Constraints (so normalized shapes stay normalized)
Each figure may carry a `constraint`: `none | parallelogram | rhombus | rectangle | square | kite | isosceles | equilateral | regular`. Presets and Reset set it appropriately; dragging a vertex of a constrained figure moves the other vertices to preserve it (dragging a rectangle corner resizes it; dragging a rhombus vertex rescales it; a parallelogram corner stretches it). A **Free this shape** button (and any Ctrl+Alt drag) drops the constraint. The options menu shows it as a chip ("Rhombus") so it's discoverable. Phase 2 can ship without constraints (presets are just starting positions) if time is short; call that out in the README Known Limitations if so.

## 5. Marks: side lengths and angle arcs

- Off by default on a new freehand polygon, **on by default for presets** (a "3-4-5" triangle with no numbers is pointless). Setting under Settings: "Show measurements on new shapes".
- **Side length label**: a small number centered on the side, offset outward (perpendicular), drawn with a page-colored halo so it never sits on the line. Whole numbers show as `5`. Optional unit text ("cm") set once per Geometry object. Click to edit or hide a single one; right-click or options menu: "Show side lengths: none / all / only unknown".
- **Angle arc**: an arc at each vertex inside the angle, radius scaled to the shorter adjacent side (min and max clamped), degree label placed along the bisector with a halo. 90 degrees draws the **square** mark instead of an arc. Two equal angles get matching single/double arcs. Reflex angles display `>180` correctly for concave polygons.
- **Tick marks** for equal sides (one, two, three ticks per equal group), computed with a 0.005 tolerance.
- Toggles at three levels, fastest first: a global **Lengths** and **Angles** pair in the sidebar (applies to everything), per-figure in its options menu, and per-label by clicking it (the label turns into a small "Hide" popup, or Delete removes it). A hidden label has a faint "+" ghost on hover, and focus lets you bring it back.
- Custom text: a label may be replaced by text or a variable ("x", "?", "2x+1") for worksheet-style problems; it is then not auto-updated, and a small marker says so. Students can also **hide a value to make it a puzzle** ("Hide measurement"), and the reading says "side AB, hidden".
- Marks are SVG in their own layer (`src/ui/geometry/GeometryMarks.tsx`), like `PlanePieces.tsx`, so dragging does not redraw anything else.

## 6. Presets and "easy whole numbers"

Presets live in a **More shapes** flyout, each a one-click drop with whole-number sides, constraints and measurements on:

- **Right triangles**: 3-4-5, 6-8-10, 5-12-13, 8-15-17, plus "Right triangle (type legs)".
- **Triangles**: equilateral (n), isosceles (n, m), scalene (a, b, c with a **triangle inequality check** and a message if impossible).
- **Quadrilaterals**: square (n), rectangle (w x h), rhombus, parallelogram, trapezoid, isosceles trapezoid, kite.
- **Regular polygons**: pentagon to dodecagon, by side length n.
- Presets that need numbers ("Rectangle...") open a small inline **dimension chip row** on the placed shape (two number fields to type, Enter to accept) rather than a dialog.
- **Whole-number helpers on any selected figure**:
  - **Snap to whole sides** (one button): nudges the shape to the nearest configuration where *every* side is a whole number (solve by trying integer lengths near the current ones and picking the closest that satisfies the constraint and the triangle inequality, preferring Pythagorean triples where angles are right). For shapes that can't have all-whole sides while fixed (a regular pentagon's diagonals), say so in plain language and keep sides whole.
  - **Make this ... with whole sides**: suggests triples for a right triangle ("Closest whole-number right triangle: 6, 8, 10").
  - A **Pythagorean triple finder** in the right-triangle chip row: type two whole sides and it offers the third when it's whole, and otherwise shows it exactly ("sqrt(41)", also decimal).
- Scaling: **Scale to...** type a scale factor (2, 1/2) to resize with proportions kept; whole-number results are noted.

## 7. Other geometry tools to include (prioritized)

P1 (needed for a good experience):
1. **Angle and length measure tool**: pick two or three points to read an angle or a distance between any points, even across figures.
2. **Midpoint and perpendicular/angle bisectors**: tap a side or angle, get the construction. The new points are first-class (they move with the shape).
3. **Parallel and perpendicular lines through a point**.
4. **Interior/exterior angle sum readout**: "Angles add up to 360 degrees" in the description, with a "Show the sum" chip.
5. **Perimeter and area readout** (live, in a small tab on the options menu and spoken in descriptions), with units.
6. **Duplicate, rotate (type or drag, 90-degree buttons), reflect (horizontal, vertical, across a chosen line), translate (type a vector)**: the transformation basics, and each is nondestructive (makes a copy; "Replace" is an option).
7. **Coordinate view toggle**: show the vertices' (x, y) and let the student type vertex coordinates like in the graph editor. This is also the non-drag alternative required by SPEC 3.3.

P2 (nice to have):
8. Circle tools: chord, tangent, diameter, radius, central and inscribed angle marks, arc length and sector area.
9. Triangle centers: centroid, circumcenter, incenter, orthocenter with a "show" toggle, and altitudes, medians.
10. Dilation (center + scale factor) and rotation about a chosen point.
11. Similarity and congruence check between two selected figures ("These are similar, ratio 2:1").
12. Pythagorean squares on the sides of a right triangle (classic visual proof).
13. Net/unfold for simple 3D shapes (cube, prism, pyramid) later; out of scope for now, note in README.

P3 (explicitly not now): 3D solids, proofs/theorem checking, constraint-based dynamic geometry beyond section 4.5.

## 8. Accessibility and voice

- **Descriptions** (in `describe.ts`): "Triangle ABC, sides AB 3, BC 4, CA 5, angles A 53.13 degrees, B 90 degrees, C 36.87 degrees, a right triangle, perimeter 12, area 6." Equal sides and angles are called out ("isosceles: AB and AC are equal").
- **Outline panel entry** for every figure and every vertex; Enter edits through typed fields (vertex coordinates, side lengths, angles) with no dragging at all. Announcements via the existing live region for every change, with lengths in plain numbers.
- **Read figure** button reads the description aloud, and each vertex can be read on focus ("Vertex B at 4, 0; angle 90 degrees").
- **Voice commands** (`src/voice/geometryCommands.ts`, same grammar style as `graphingCommands.ts`): "add a right triangle with legs 3 and 4", "add a square with side 5", "add a rectangle 4 by 6", "add a regular hexagon with side 3", "make side AB 5", "set angle B to 90 degrees", "reset the angles", "reset the sides", "show side lengths", "hide the angles", "whole number sides on/off", "rotate 90 degrees", "reflect over the x axis", "undo", "done". Malformed commands get a one-sentence correction like in graphing.
- Sonification is optional later; do not do it now.

## 9. Phases (commit each)

1. **Foundation**: types, `GeoPoint`/`Figure` model, `describe`, undo wiring, the Geometry object on the board (read-only rendering), mode shell with sidebar, Select, Move/zoom, Triangle/Quadrilateral/Polygon placement, free vertex dragging, keyboard nudging, outline entry.
2. **Whole numbers and marks**: `geoSnap.ts` and the Whole sides toggle + Ctrl flip, drag readouts, side-length labels and angle arcs with the three-level toggles, typed lengths and angles, tick marks and right-angle squares.
3. **Normalize and presets**: Reset angles/sides, constraints, the More shapes flyout with whole-number presets and dimension chips, Snap to whole sides, Pythagorean helper.
4. **Tools**: measure, midpoint, perpendicular/parallel, bisector, perimeter and area, transforms, coordinate view.
5. **Voice, polish, P2 tools** as time permits, plus README and e2e coverage.

## 10. Acceptance checks

- Drag a quad vertex freely; hold Ctrl and every side shows whole numbers while it snaps; release and it moves freely. Same result with the toggle and no Ctrl (touch).
- Drag a rectangle corner into a trapezoid, press **Reset angles**: all four angles read 90 degrees, one undo returns the trapezoid.
- Place a 3-4-5 right triangle: shows `3`, `4`, `5`, the 90-degree square mark and 53.13 / 36.87 angles; drag a vertex with Whole sides on and the lengths stay integers.
- Turn **Angles** off: every arc disappears with one click; click a single side label: only it hides.
- Everything above is doable by keyboard only and by typed values, with correct live-region announcements and zero serious axe violations.
- `npm run check` passes.

## 11. Decisions already made

- Geometry is a **new mode and object**, not part of Interactive graphing.
- **Free by default, with a persistent Whole sides toggle; Ctrl (⌘) flips it while held**, which differs from graphing's Ctrl and is called out in the UI and README.
- Whole-number support: **typed lengths, whole-number presets and Pythagorean triples, and length-aware vertex snapping**.
- Normalization is **two buttons: Reset angles and Reset sides** (both together gives a regular polygon).

## 12. Still open (Claude Code: pick the sensible default, note it in the README)

- Which letter shortcut opens Geometry mode (check `ShortcutsDialog` for free letters).
- Exact unit text and whether to support imperial units.
- Whether constraints (4.5) fit Phase 3 or slip to a later phase.
- Whether shapes can be dropped onto an existing Graph's coordinate plane (a good follow-up, since graph points and geometry points could share one model).
