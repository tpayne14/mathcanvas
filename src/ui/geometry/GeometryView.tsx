import { memo, type ReactNode } from "react";
import { DEFAULT_GEOMETRY_TEXT_SIZE, GEOMETRY_LINE_WIDTH, geometryTextSize } from "../../doc/factories";
import type { Figure, GeoPoint, Geometry, Point } from "../../doc/types";
import { angleSum } from "../../math/geoDescribe";
import { isGuide } from "../../math/geoEdits";
import {
  centroid,
  figurePoints,
  formatCoords,
  formatMeasure,
  pointsById,
  polygonArea,
  sidesCross,
} from "../../math/geoMeasure";
import { geoGridStep } from "../../math/geoShapes";
import { marksOf } from "../../math/geoMarks";
import { geoFrame } from "./geoFrame";
import { BisectorHalves, KeptBadges, MeasureOverlay } from "./GeometryExtras";
import { CrossingMarks, GeometryMarks } from "./GeometryMarks";
import { crossingLayout, marksLayout, type CrossingSpot } from "./marksLayout";

/** What GeometryView draws: a geometry's view and content (a draft of it while something's dragged). */
export type GeometryPicture = Pick<
  Geometry,
  "size" | "unit" | "center" | "background" | "geoPoints" | "figures" | "backgroundOnBoard"
> &
  Partial<Pick<Geometry, "showCoordinates" | "axesBold" | "textSize" | "crossingMarks">>;

/** A polygon being drawn corner by corner: its corners so far, and where the next one would go. */
export interface PolygonDraft {
  readonly corners: readonly Point[];
  /** Where the pointer (or the keyboard's cursor) is: a dashed side runs to it. Null: nowhere on the shapes. */
  readonly next: Point | null;
  /** The next corner would close the shape (it's on the first corner). */
  readonly closing: boolean;
  /** Drawn with a crosshair: it's the keyboard's cursor. */
  readonly cursor: boolean;
}

export interface GeometryViewProps {
  geometry: GeometryPicture;
  /** Figures picked out: selected, held, or inside a box being dragged. */
  highlight?: readonly string[];
  /**
   * In Geometry mode with Select chosen: shapes can be pressed (each marked
   * with `data-figure`) and the middle of each side is marked.
   */
  pressable?: boolean;
  draft?: PolygonDraft | null;
  /** Lines (not other shapes) can be pressed, to pick one: with Parallel or Perpendicular line. */
  linesPressable?: boolean;
  /**
   * In Geometry mode: the angles and lengths where lines cross that have a button, as placed (nudged
   * clear of other buttons), so a + is drawn only where it can be pressed. Left out: all, as laid out.
   */
  crossings?: readonly CrossingSpot[];
  /** Written in the middle while there are no shapes (on the board). */
  emptyHint?: string;
  /** Hidden measurements show as a faint "+" (in Geometry mode, where they can be brought back). */
  showHidden?: boolean;
  /** A ring around a dragged corner that snapped (in the geometry's units), so it's clear where it lands. */
  ring?: Point | null;
  /** In Geometry mode: screen pixels per drawing unit, so measurements keep clear of grab spots (see marksLayout). */
  scale?: number;
  /** Points picked with a construction: ringed, and joined by a dashed line. */
  picked?: readonly Point[];
  /** Points picked with Measure: joined by marching dashes, with the distance or angle written on them. */
  measure?: readonly Point[];
  /** In Geometry mode: a faint lock in the middle of each shape that keeps its shape, saying what it's kept as. */
  kept?: boolean;
  /**
   * Drawn on the board (or a copy of it), not in Geometry mode: the shapes on
   * their own, with no grid or dots behind them, no box around them, and plain
   * corners (only points on their own and circles' centers keep their dots).
   */
  board?: boolean;
  /**
   * Drawn inside another SVG (MathCanvas's own board, docs/canvas-plan.md, step 5): sized by its own
   * width and height, not by CSS filling a box.
   */
  nested?: boolean;
}

const INK = "#1e1e1e";
const VERTEX_R = 5.5;
/** How far a corner's letter sits out from the corner, in board units, at the usual text size. */
const LABEL_OFFSET = 15;
/** How wide (screen pixels) a line can be pressed: anywhere along it, not just on its thin stroke. */
const LINE_HIT = 22;

function Background({ geometry }: { geometry: GeometryPicture }) {
  if (geometry.background === "blank") return null;
  const { width, height } = geometry.size;
  const { fromBox, toBox } = geoFrame(geometry);
  const step = geoGridStep(geometry.unit);
  const topLeft = fromBox({ x: 0, y: 0 });
  const bottomRight = fromBox({ x: width, y: height });
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = Math.ceil(topLeft.x / step); i * step <= bottomRight.x; i++) xs.push(i);
  for (let j = Math.ceil(bottomRight.y / step); j * step <= topLeft.y; j++) ys.push(j);
  // Too many to draw (a box made huge): leave it plain rather than slow the board down.
  if (xs.length * ys.length > 40000) return null;
  if (geometry.background === "dots") {
    return (
      <g data-testid="geometry-dots" fill="#8a96a3">
        {xs.flatMap((i) =>
          ys.map((j) => {
            const at = toBox({ x: i * step, y: j * step });
            return <circle key={`${i},${j}`} cx={at.x} cy={at.y} r={i % 5 === 0 && j % 5 === 0 ? 2.6 : 1.9} />;
          }),
        )}
      </g>
    );
  }
  // Every fifth gridline is a little darker, to count by.
  return (
    <g data-testid="geometry-grid" strokeWidth={1} shapeRendering="crispEdges">
      {xs.map((i) => {
        const x = toBox({ x: i * step, y: 0 }).x;
        return <line key={`x${i}`} x1={x} x2={x} y1={0} y2={height} stroke={i % 5 === 0 ? "#bcc6d0" : "#dfe5eb"} />;
      })}
      {ys.map((j) => {
        const y = toBox({ x: 0, y: j * step }).y;
        return <line key={`y${j}`} x1={0} x2={width} y1={y} y2={y} stroke={j % 5 === 0 ? "#bcc6d0" : "#dfe5eb"} />;
      })}
    </g>
  );
}

/** The x and y axes (x = 0 and y = 0), dark and thick, when they're in view: on any background, blank too. */
function Axes({ geometry }: { geometry: GeometryPicture }) {
  const { width, height } = geometry.size;
  const { toBox } = geoFrame(geometry);
  const origin = toBox({ x: 0, y: 0 });
  const across = origin.y >= 0 && origin.y <= height;
  const down = origin.x >= 0 && origin.x <= width;
  if (!across && !down) return null;
  return (
    <g data-testid="geometry-axes" stroke={INK} strokeWidth={2.5} strokeLinecap="butt" pointerEvents="none">
      {across ? <line x1={0} x2={width} y1={origin.y} y2={origin.y} data-axis="x" /> : null}
      {down ? <line x1={origin.x} x2={origin.x} y1={0} y2={height} data-axis="y" /> : null}
    </g>
  );
}

/** Where a line through a and b leaves the box, both ways (a ray: only past b). */
function extended(a: Point, b: Point, kind: "segment" | "ray" | "line", width: number, height: number) {
  if (kind === "segment") return [a, b] as const;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const far = (Math.hypot(width, height) * 2) / Math.max(1e-9, Math.hypot(dx, dy));
  const end = { x: b.x + dx * far, y: b.y + dy * far };
  const start = kind === "line" ? { x: a.x - dx * far, y: a.y - dy * far } : a;
  return [start, end] as const;
}

/** A letter beside a point, with a halo in the page's color so lines under it don't blur it. */
function Letter({ at, size, children }: { at: { x: number; y: number }; size: number; children: ReactNode }) {
  return (
    <text
      x={at.x}
      y={at.y}
      fontSize={size}
      fontWeight={700}
      textAnchor="middle"
      dominantBaseline="central"
      fill={INK}
      stroke="#ffffff"
      strokeWidth={Math.max(3, (4 * size) / DEFAULT_GEOMETRY_TEXT_SIZE)}
      strokeLinejoin="round"
      paintOrder="stroke"
    >
      {children}
    </text>
  );
}

function FigureShape({
  figure,
  byId,
  toBox,
  size,
  picked,
  pressable,
  board,
  hitWidth,
}: {
  figure: Figure;
  byId: ReadonlyMap<string, GeoPoint>;
  toBox: (p: Point) => { x: number; y: number };
  size: { width: number; height: number };
  picked: boolean;
  pressable: boolean;
  board: boolean;
  /** How wide a line can be pressed, in drawing units. */
  hitWidth: number;
}) {
  const { color, filled, dashed } = figure.style;
  const width = picked ? GEOMETRY_LINE_WIDTH + 2 : GEOMETRY_LINE_WIDTH;
  const dash = dashed ? "14 9" : undefined;
  const common = {
    stroke: color,
    strokeWidth: width,
    strokeDasharray: dash,
    // On the board a corner is a plain, sharp corner (no dot on it); in Geometry mode a dot covers it.
    strokeLinejoin: board ? ("miter" as const) : ("round" as const),
    strokeLinecap: "round" as const,
  };
  // Selected: a soft glow under a thicker outline (never color alone).
  const halo = picked ? { stroke: color, strokeOpacity: 0.25, strokeWidth: width + 12, fill: "none" } : null;
  const press = pressable ? { "data-figure": figure.id, style: { cursor: "move" as const } } : {};
  const corners = figurePoints(figure, byId).map(toBox);

  if (figure.type === "polygon") {
    const d = `M${corners.map((p) => `${p.x},${p.y}`).join("L")}Z`;
    return (
      <g data-figure-shape={figure.id}>
        {halo ? <path d={d} {...halo} /> : null}
        <path
          d={d}
          {...common}
          fill={filled ? color : pressable ? "transparent" : "none"}
          fillOpacity={filled ? 0.18 : undefined}
          pointerEvents={pressable ? "all" : "none"}
          {...press}
        />
      </g>
    );
  }
  if (figure.type === "circle") {
    const center = corners[0];
    if (!center) return null;
    const r = figure.radius * (toBox({ x: 1, y: 0 }).x - toBox({ x: 0, y: 0 }).x);
    return (
      <g data-figure-shape={figure.id}>
        {halo ? <circle cx={center.x} cy={center.y} r={r} {...halo} /> : null}
        <circle
          cx={center.x}
          cy={center.y}
          r={r}
          {...common}
          fill={filled ? color : pressable ? "transparent" : "none"}
          fillOpacity={filled ? 0.18 : undefined}
          pointerEvents={pressable ? "all" : "none"}
          {...press}
        />
        {pressable ? (
          // Its edge, pressed within a finger's width: dragging it changes the radius.
          <circle
            data-testid="circle-edge"
            data-target={`radius:${figure.id}`}
            cx={center.x}
            cy={center.y}
            r={r}
            fill="none"
            stroke="transparent"
            strokeWidth={hitWidth}
            pointerEvents="stroke"
            style={{ cursor: "nesw-resize" }}
          />
        ) : null}
      </g>
    );
  }
  if (figure.type === "point") {
    // The dot itself is drawn with every point's; this is its glow when picked, and what's pressed.
    const at = corners[0];
    if (!at) return null;
    return (
      <g data-figure-shape={figure.id}>
        {halo ? <circle cx={at.x} cy={at.y} r={VERTEX_R + 6} fill={color} fillOpacity={0.25} stroke="none" /> : null}
        <circle cx={at.x} cy={at.y} r={14} fill="transparent" pointerEvents={pressable ? "all" : "none"} {...press} />
      </g>
    );
  }
  const [a, b] = corners;
  if (!a || !b) return null;
  const [start, end] = extended(a, b, figure.kind, size.width, size.height);
  return (
    <g data-figure-shape={figure.id}>
      {halo ? <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} {...halo} /> : null}
      <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} {...common} pointerEvents="none" />
      {pressable ? (
        // A line is thin and has no inside: it's pressed anywhere within a finger's width of it.
        <line
          data-testid="line-hit"
          x1={start.x}
          y1={start.y}
          x2={end.x}
          y2={end.y}
          stroke="transparent"
          strokeWidth={hitWidth}
          strokeLinecap="round"
          pointerEvents="stroke"
          {...press}
        />
      ) : null}
    </g>
  );
}

/**
 * What's written on each circle (its `shows`): its radius as a line from its
 * center up and to the right, its diameter as a line across it, each with its
 * length beside it, and its circumference and area below it, in words (A is a point's letter).
 */
function CircleMeasures({
  geometry,
  toBox,
  textSize,
}: {
  geometry: GeometryPicture;
  toBox: (p: Point) => { x: number; y: number };
  textSize: number;
}) {
  const byId = pointsById(geometry);
  const textScale = textSize / DEFAULT_GEOMETRY_TEXT_SIZE;
  const text = (key: string, at: { x: number; y: number }, value: string, testId: string) => (
    <text
      key={key}
      data-testid={testId}
      x={at.x}
      y={at.y}
      fontSize={textSize}
      fontWeight={700}
      textAnchor="middle"
      dominantBaseline="central"
      fill={INK}
      stroke="#ffffff"
      strokeWidth={Math.max(3, 4 * textScale)}
      strokeLinejoin="round"
      paintOrder="stroke"
    >
      {value}
    </text>
  );
  return (
    <>
      {geometry.figures.flatMap((f) => {
        if (f.type !== "circle" || !f.shows?.length) return [];
        const c = byId.get(f.centerId);
        if (!c) return [];
        const at = toBox(c);
        const r = f.radius * (toBox({ x: 1, y: 0 }).x - toBox({ x: 0, y: 0 }).x);
        const line = { stroke: f.style.color, strokeWidth: GEOMETRY_LINE_WIDTH - 1, strokeLinecap: "round" as const };
        const gap = textSize * 0.9;
        const out: ReactNode[] = [];
        if (f.shows.includes("diameter")) {
          out.push(
            <line
              key={`${f.id}-d`}
              data-testid="circle-diameter"
              x1={at.x - r}
              y1={at.y}
              x2={at.x + r}
              y2={at.y}
              {...line}
            />,
          );
          // Below the line, on the left half, clear of the radius (which goes up and right).
          out.push(
            text(
              `${f.id}-dl`,
              { x: at.x - r / 2, y: at.y + gap },
              formatMeasure(2 * f.radius),
              "circle-diameter-label",
            ),
          );
        }
        if (f.shows.includes("radius")) {
          const k = Math.SQRT1_2;
          const end = { x: at.x + r * k, y: at.y - r * k };
          out.push(
            <line key={`${f.id}-r`} data-testid="circle-radius" x1={at.x} y1={at.y} x2={end.x} y2={end.y} {...line} />,
          );
          // Beside its middle, above and to the left of the line.
          out.push(
            text(
              `${f.id}-rl`,
              { x: (at.x + end.x) / 2 - gap * k, y: (at.y + end.y) / 2 - gap * k },
              formatMeasure(f.radius),
              "circle-radius-label",
            ),
          );
        }
        const below = [
          ...(f.shows.includes("circumference")
            ? [["Circumference", 2 * Math.PI * f.radius, "circle-circumference"] as const]
            : []),
          ...(f.shows.includes("area") ? [["Area", Math.PI * f.radius ** 2, "circle-area"] as const] : []),
        ];
        below.forEach(([letter, value, testId], i) =>
          out.push(
            text(
              `${f.id}-${testId}`,
              { x: at.x, y: at.y + r + gap * (1.1 + 1.3 * i) },
              `${letter} = ${formatMeasure(value)}`,
              testId,
            ),
          ),
        );
        return out;
      })}
    </>
  );
}

/** Where each point's letter goes: out from the middle of the shape it's a corner of. */
function letterPlaces(geometry: GeometryPicture, toBox: (p: Point) => { x: number; y: number }, offset: number) {
  const byId = pointsById(geometry);
  const places = new Map<string, { x: number; y: number }>();
  for (const figure of geometry.figures) {
    const corners = figurePoints(figure, byId);
    const boxed = corners.map(toBox);
    const middle =
      figure.type === "polygon"
        ? centroid(boxed)
        : figure.type === "segment" && boxed.length === 2
          ? // Beside a segment: off to one side of it.
            {
              x: (boxed[0]!.x + boxed[1]!.x) / 2 + (boxed[1]!.y - boxed[0]!.y),
              y: (boxed[0]!.y + boxed[1]!.y) / 2 - (boxed[1]!.x - boxed[0]!.x),
            }
          : null;
    corners.forEach((p, i) => {
      if (places.has(p.id)) return;
      const at = boxed[i]!;
      const away = middle ? { x: at.x - middle.x, y: at.y - middle.y } : { x: -1, y: -1 };
      const length = Math.hypot(away.x, away.y) || 1;
      places.set(p.id, { x: at.x + (away.x / length) * offset, y: at.y + (away.y / length) * offset });
    });
  }
  return places;
}

/**
 * A geometry object drawn as SVG: its background, its shapes (bottom first),
 * a dot and a letter at each corner, and while one is being drawn, the polygon
 * so far. The same drawing is used on the board, in copies of it, and enlarged
 * in Geometry mode, where it can be pressed. Its parts are hidden from screen
 * readers: descriptions say what it shows.
 */
export const GeometryView = memo(function GeometryView({
  geometry,
  highlight = [],
  pressable = false,
  draft = null,
  linesPressable = false,
  crossings,
  emptyHint,
  showHidden = false,
  ring = null,
  scale,
  picked: pickedPoints = [],
  measure = [],
  kept = false,
  board = false,
  nested = false,
}: GeometryViewProps) {
  const { width, height } = geometry.size;
  const { toBox } = geoFrame(geometry);
  const byId = pointsById(geometry);
  const picked = new Set(highlight);
  const textSize = geometryTextSize(geometry);
  const textScale = textSize / DEFAULT_GEOMETRY_TEXT_SIZE;
  const letters = letterPlaces(geometry, toBox, LABEL_OFFSET * textScale);
  const colorOf = new Map<string, string>();
  // A corner's letter is written unless every shape it's a corner of has its letters off.
  const lettered = new Set<string>();
  // On the board, only points on their own and circles' centers have dots; corners are plain.
  const dotted = new Set<string>();
  for (const f of geometry.figures)
    for (const p of figurePoints(f, byId)) {
      if (!colorOf.has(p.id)) colorOf.set(p.id, f.style.color);
      if (marksOf(f).letters) lettered.add(p.id);
      if (f.type === "point" || (f.type === "circle" && !f.centerHidden) || (f.type === "segment" && f.pointsShown))
        dotted.add(p.id);
    }
  // A circle's center hidden: no dot on the board; in Geometry mode a hollow one, to grab it by.
  const hollow = new Set(
    geometry.figures.flatMap((f) =>
      f.type === "circle" && f.centerHidden && !dotted.has(f.centerId) ? [f.centerId] : [],
    ),
  );
  // Guides (which only set a constructed line's direction) aren't drawn.
  const used = geometry.geoPoints.filter((p) => colorOf.has(p.id) && !isGuide(p));
  const coords = Boolean(geometry.showCoordinates);
  const layout = marksLayout(geometry, scale);

  return (
    <svg
      aria-hidden="true"
      data-testid="geometry-view"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={nested ? "mc-geometry" : "mc-geometry block h-full w-full overflow-hidden"}
      overflow="hidden"
      style={{ fontFamily: "inherit" }}
    >
      {board && !geometry.backgroundOnBoard ? null : <Background geometry={geometry} />}
      {geometry.axesBold && !(board && !geometry.backgroundOnBoard) ? <Axes geometry={geometry} /> : null}
      {/* On the board the shapes stand on their own; an empty one keeps its box, so it can be found. */}
      {board && geometry.figures.length ? null : (
        <rect
          data-testid="geometry-box-outline"
          x={0.75}
          y={0.75}
          width={width - 1.5}
          height={height - 1.5}
          rx={6}
          fill="none"
          stroke="#ced4da"
          strokeWidth={1.5}
        />
      )}
      {geometry.figures.map((f) => (
        <FigureShape
          key={f.id}
          figure={f}
          byId={byId}
          toBox={toBox}
          size={geometry.size}
          picked={picked.has(f.id)}
          pressable={pressable || (linesPressable && f.type === "segment")}
          board={board}
          hitWidth={LINE_HIT / (scale ?? 1)}
        />
      ))}
      {pressable
        ? geometry.figures.flatMap((f) => {
            if (f.type !== "polygon") return [];
            const corners = figurePoints(f, byId).map(toBox);
            return corners.map((p, i) => {
              const q = corners[(i + 1) % corners.length]!;
              return (
                <rect
                  key={`${f.id}-side-${i}`}
                  data-side-mark=""
                  x={(p.x + q.x) / 2 - 4}
                  y={(p.y + q.y) / 2 - 4}
                  width={8}
                  height={8}
                  rx={1.5}
                  fill="#ffffff"
                  stroke={f.style.color}
                  strokeWidth={2}
                  pointerEvents="none"
                />
              );
            });
          })
        : null}
      <GeometryMarks figures={geometry.figures} layout={layout} showHidden={showHidden} textScale={textScale} />
      <CrossingMarks
        spots={crossings ?? crossingLayout(geometry, scale)}
        showHidden={showHidden}
        textScale={textScale}
      />
      <BisectorHalves figures={geometry.figures} byId={byId} toBox={toBox} textScale={textScale} />
      {kept ? (
        <KeptBadges figures={geometry.figures} byId={byId} toBox={toBox} scale={scale ?? 1} textSize={textSize} />
      ) : null}
      {(board ? used.filter((p) => dotted.has(p.id)) : used).map((p) => {
        const at = toBox(p);
        return (
          <circle
            key={p.id}
            cx={at.x}
            cy={at.y}
            r={VERTEX_R}
            fill={hollow.has(p.id) ? "#ffffff" : colorOf.get(p.id)}
            stroke={hollow.has(p.id) ? colorOf.get(p.id) : "#ffffff"}
            strokeWidth={hollow.has(p.id) ? 2 : 1.5}
            data-hollow={hollow.has(p.id) ? "" : undefined}
          />
        );
      })}
      <CircleMeasures geometry={geometry} toBox={toBox} textSize={textSize} />
      {used
        .filter((p) => lettered.has(p.id) || coords)
        .map((p) => (
          <Letter key={`${p.id}-name`} at={letters.get(p.id) ?? toBox(p)} size={textSize}>
            {lettered.has(p.id) ? p.name : ""}
            {coords ? (
              <tspan data-testid="point-coordinates" fontWeight={600} fontSize={textSize - 3 * textScale}>
                {`${lettered.has(p.id) ? " " : ""}${formatCoords(p)}`}
              </tspan>
            ) : null}
          </Letter>
        ))}
      {geometry.figures.map((f) => {
        // A square on a triangle's side has its area written in it.
        if (f.type !== "polygon" || !marksOf(f).areaShown) return null;
        const corners = figurePoints(f, byId);
        const at = toBox(centroid(corners));
        return (
          <text
            key={`${f.id}-area`}
            data-testid="area-label"
            x={at.x}
            y={at.y}
            fontSize={textSize + 2 * textScale}
            fontWeight={700}
            textAnchor="middle"
            dominantBaseline="central"
            fill={INK}
            stroke="#ffffff"
            strokeWidth={Math.max(3, 4 * textScale)}
            strokeLinejoin="round"
            paintOrder="stroke"
          >
            {formatMeasure(polygonArea(corners))}
          </text>
        );
      })}
      {geometry.figures.map((f) => {
        if (f.type !== "polygon" || !marksOf(f).angleSum) return null;
        const corners = figurePoints(f, byId);
        if (sidesCross(corners)) return null;
        const at = toBox(centroid(corners));
        return (
          <text
            key={`${f.id}-sum`}
            data-testid="angle-sum"
            x={at.x}
            y={at.y}
            fontSize={textSize - 2 * textScale}
            fontWeight={700}
            textAnchor="middle"
            dominantBaseline="central"
            fill={INK}
            stroke="#ffffff"
            strokeWidth={Math.max(3, 4 * textScale)}
            strokeLinejoin="round"
            paintOrder="stroke"
          >
            {`Angle sum ${formatMeasure(angleSum(corners.length))}°`}
          </text>
        );
      })}
      {pickedPoints.length ? (
        <g data-testid="tool-picks" pointerEvents="none" stroke={INK} fill="none" strokeWidth={2.5}>
          {pickedPoints.length > 1 ? (
            <polyline
              points={pickedPoints
                .map(toBox)
                .map((p) => `${p.x},${p.y}`)
                .join(" ")}
              strokeDasharray="8 6"
            />
          ) : null}
          {pickedPoints.map((p, i) => (
            <circle key={i} cx={toBox(p).x} cy={toBox(p).y} r={13} />
          ))}
        </g>
      ) : null}
      <MeasureOverlay points={measure} toBox={toBox} textScale={textScale} />
      {draft ? <Draft draft={draft} toBox={toBox} /> : null}
      {ring ? (
        <circle
          data-testid="snap-ring"
          cx={toBox(ring).x}
          cy={toBox(ring).y}
          r={14}
          fill="none"
          stroke={INK}
          strokeOpacity={0.55}
          strokeWidth={2.5}
          strokeDasharray="4 3"
          pointerEvents="none"
        />
      ) : null}
      {emptyHint && !geometry.figures.length ? (
        <text x={width / 2} y={height / 2} textAnchor="middle" dominantBaseline="central" fontSize={18} fill="#5c6670">
          {emptyHint}
        </text>
      ) : null}
    </svg>
  );
});

/** A polygon being drawn: its sides so far, a dashed side to where the next corner would go, its corners. */
function Draft({ draft, toBox }: { draft: PolygonDraft; toBox: (p: Point) => { x: number; y: number } }) {
  const corners = draft.corners.map(toBox);
  const next = draft.next ? toBox(draft.next) : null;
  const first = corners[0];
  return (
    <g data-testid="polygon-draft" pointerEvents="none">
      {corners.length > 1 ? (
        <polyline
          points={corners.map((p) => `${p.x},${p.y}`).join(" ")}
          fill="none"
          stroke={INK}
          strokeWidth={GEOMETRY_LINE_WIDTH}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ) : null}
      {next && corners.length ? (
        <line
          x1={corners[corners.length - 1]!.x}
          y1={corners[corners.length - 1]!.y}
          x2={draft.closing && first ? first.x : next.x}
          y2={draft.closing && first ? first.y : next.y}
          stroke={INK}
          strokeWidth={GEOMETRY_LINE_WIDTH - 1}
          strokeDasharray="10 8"
          strokeLinecap="round"
        />
      ) : null}
      {first ? (
        // The first corner gets a ring: pressing it (or Enter) closes the shape.
        <circle cx={first.x} cy={first.y} r={draft.closing ? 16 : 12} fill="none" stroke={INK} strokeWidth={2.5} />
      ) : null}
      {corners.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={VERTEX_R} fill={INK} />
      ))}
      {next && draft.cursor ? (
        <g stroke={INK} strokeWidth={2.5}>
          <line x1={next.x - 14} x2={next.x + 14} y1={next.y} y2={next.y} />
          <line x1={next.x} x2={next.x} y1={next.y - 14} y2={next.y + 14} />
          <circle cx={next.x} cy={next.y} r={7} fill="none" />
        </g>
      ) : null}
    </g>
  );
}
