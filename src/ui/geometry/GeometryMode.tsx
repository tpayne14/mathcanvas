import { Shapes, SlidersHorizontal, Square, Volume2 } from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react";
import type { CanvasController } from "../../canvas";
import { FocusFrame } from "../shell/FocusFrame";
import { KeyHint } from "../shell/KeyHint";
import { announce } from "../../a11y/announcer";
import type { WorkspaceActions } from "../../doc/actions";
import { snapping } from "../../doc/geometryActions";
import {
  DEFAULT_GEOMETRY_TEXT_SIZE,
  DEFAULT_GEOMETRY_UNIT,
  GEOMETRY_TEXT_SIZES,
  geometryTextSize,
  newId,
  nextFigureStyle,
} from "../../doc/factories";
import { displayName } from "../../doc/naming";
import type { CrossingMark, Figure, FigureStyle, Geometry, LengthUnit, Point } from "../../doc/types";
import { POLYGON_MAX, POLYGON_MIN } from "../../doc/types";
import {
  addedLabel,
  describeFigure,
  describeGeometry,
  describeSide,
  describeVertex,
  figuresWith,
  groupName,
  movedFigureLabel,
  movedSideLabel,
  movedVertexLabel,
  removedLabel,
  restyledLabel,
  selectedLabel,
  marksLabel,
  handMarkCount,
  circleDisplayLabel,
  segmentDisplayLabel,
  measureName,
  UNIT_WORDS,
  freedLabel,
  handMarkLabel,
  resetLabel,
  scaledLabel,
  wholeLabel,
  sideReadout,
  vertexReadout,
} from "../../math/geoDescribe";
import { ALL_MEASUREMENTS, angleOverride, handArcs, handTicks, marksOf, sideOverride } from "../../math/geoMarks";
import { clampUnit, keptInView } from "../../math/geoView";
import { parseAngle, parseLength, setAngle, setSideLength } from "../../math/geoSolve";
import {
  snapNewCorner,
  snapTranslation,
  snapTranslationToEdges,
  snapVertex,
  type SnapResult,
} from "../../math/geoSnap";
import {
  constraintHolds,
  constraintOf,
  dragKeptCorner,
  keptSideSlide,
  placeCorners,
  setConstraints,
} from "../../math/geoConstraints";
import { buildPreset, presetById, presetDefaults } from "../../math/geoPresets";
import {
  constructAngleBisector,
  constructMidpoint,
  constructPerpendicularBisector,
  constructThrough,
  constructThroughSpot,
  addTriangleExtra,
  extraFigures,
  removeTriangleExtra,
  TRIANGLE_EXTRAS,
  type TriangleExtra,
  measureReading,
  type Built,
  type Construction,
} from "../../math/geoConstruct";
import {
  constraintAfterReset,
  parseScale,
  resetAngles,
  resetSides,
  fitLike,
  scaleCorners,
  snapToWholeSides,
} from "../../math/normalize";
import {
  addCircle,
  addLine,
  addPolygon,
  duplicateFigures,
  isGuide,
  setRadius,
  setCircleDisplay,
  setSegmentDisplay,
  movePoints,
  nextPointNames,
  nudgedValue,
  nudgeOffset,
  pointsOfFigures,
  removeFigures,
  restyleFigures,
  roundTo,
  sameContent,
  setHandMark,
  setLabel,
  setMarks,
  shiftPoints,
  sideEnds,
  type GeoContent,
} from "../../math/geoEdits";
import {
  boxCenter,
  centroid,
  figureName,
  figurePoints,
  formatCoords,
  formatMeasure,
  interiorAngles,
  pointsById,
  sideLengths,
} from "../../math/geoMeasure";
import { clean, geoGridStep, shapeCorners, type ShapeTool } from "../../math/geoShapes";
import { rememberTextSize, useMediaQuery, useSettings } from "../../settings/settings";
import { geometryCommand } from "../../voice/geometryCommands";
import { setModeCommands, type ModeCommands } from "../../voice/voice";
import { Button } from "../base";
import { ModeCorners } from "../shell/ModeCorners";
import { ModeDock, type ModeDockItem, type ModeTool } from "../shell/ModeDock";
import { ModeTop } from "../shell/ModeTop";
import { useDrawerInset } from "../shell/useDrawerInset";
import { SnapPanel } from "./SnapPanel";
import { spotAt, type Spot } from "../floatingMenu";
import { ReadingStrip } from "../ReadingStrip";
import { VoiceButton, VoiceStrip } from "../VoiceControls";
import { DimensionChips } from "./DimensionChips";
import {
  CompareSection,
  CornersSection,
  HandMarksSection,
  MeasuresSection,
  TransformSection,
  ScaleSection,
  type LineChoice,
} from "./FigureTools";
import { compareFigures } from "../../math/geoCompare";
import { transformFigures, type Transform } from "../../math/geoTransform";
import { colorByName, SPOKEN_COLOR_EXAMPLES } from "../../doc/palette";
import { ExactPanel } from "./ExactPanel";
import { FigureMenu } from "./FigureMenu";
import { MoreShapes } from "./MoreShapes";
import { CONSTRUCTIONS } from "../../math/geoConstruct";
import { SHAPE_TOOLS } from "../../math/geoShapes";
import {
  CIRCLE_TOOL,
  CONSTRUCT_ICONS,
  GEOMETRY_TOOLS,
  LINE_TOOL,
  MEASURE_TOOL,
  isConstruction,
  isShapeTool,
  toolInfo,
  type GeometryTool,
} from "./geometryTools";
import { geoFrame } from "./geoFrame";
import { GeometryView, type GeometryPicture, type PolygonDraft } from "./GeometryView";
import { LabelEditor } from "./LabelEditor";
import { crossingLayout, marksLayout, placeCrossings, type CrossingSpot } from "./marksLayout";
import { textSizeOptions } from "./units";
import { placeReadout, type Shape } from "../graphing/dragReadout";
import { takesText } from "../keys";

/** A press that moves less than this (screen pixels) is a tap. */
const TAP_SLOP = 6;
/** How big each grab spot is on screen, in pixels (a comfortable touch target). */
const HANDLE = 44;
/** Room around the enlarged geometry, in pixels. */
const MARGIN = 16;
/** How close (screen pixels) a polygon's corner must be put to a gridline crossing to land on it. */
const CAPTURE = 14;
/** How far (in units) a dragged corner reaches for a place where its sides are whole numbers. */
const WHOLE_REACH = 0.75;
/** How long a reset shape takes to move to its new shape (ms); none with reduced motion. */
const TWEEN_MS = 250;

type View = Pick<Geometry, "center" | "unit">;

/** Eased out: quick at first, settling into place. */
const eased = (progress: number) => 1 - (1 - progress) ** 3;

/** A view part way (`t` from 0 to 1) from one to another: zoomed evenly (by the same factor each step). */
function tweenedView(from: View, to: View, t: number): View {
  if (from.unit === to.unit && from.center.x === to.center.x && from.center.y === to.center.y) return to;
  return {
    unit: from.unit * (to.unit / from.unit) ** t,
    center: {
      x: from.center.x + (to.center.x - from.center.x) * t,
      y: from.center.y + (to.center.y - from.center.y) * t,
    },
  };
}

/** What a press holds: a corner, the middle of a side, or a whole shape. */
type Target =
  | { readonly kind: "vertex"; readonly pointId: string }
  | { readonly kind: "side"; readonly figureId: string; readonly index: number }
  | { readonly kind: "body"; readonly figureId: string }
  /** A circle's edge: dragging it changes the radius. */
  | { readonly kind: "radius"; readonly figureId: string };

const targetKey = (t: Target) =>
  t.kind === "vertex"
    ? `vertex:${t.pointId}`
    : t.kind === "side"
      ? `side:${t.figureId}:${t.index}`
      : `${t.kind}:${t.figureId}`;

function parseTarget(key: string | undefined): Target | null {
  const [kind, id, index] = (key ?? "").split(":");
  if (kind === "vertex" && id) return { kind, pointId: id };
  if (kind === "side" && id && index !== undefined) return { kind, figureId: id, index: Number(index) };
  if ((kind === "body" || kind === "radius") && id) return { kind, figureId: id };
  return null;
}

type Client = { readonly x: number; readonly y: number };

/** Ctrl (or ⌘) and Alt held together: a kept shape's corner is dragged on its own, freeing the shape. */
const freeKeys = (e: { ctrlKey: boolean; metaKey: boolean; altKey: boolean }) => (e.ctrlKey || e.metaKey) && e.altKey;

/** A press under way. */
type Drag =
  | {
      /** A shape from the sidebar (or the canvas with its tool chosen), where it would go now. */
      readonly kind: "new";
      readonly tool: ShapeTool;
      readonly pointerId: number;
      readonly at: Point | null;
      readonly client: Client;
      readonly from: Client;
      readonly moved: boolean;
    }
  | {
      readonly kind: "move";
      readonly pointerId: number;
      readonly target: Target;
      readonly start: Point;
      readonly original: GeoContent;
      readonly current: GeoContent;
      readonly client: Client;
      readonly from: Client;
      readonly moved: boolean;
      /** A whole shape over the sidebar: letting go deletes it. */
      readonly overSidebar: boolean;
      /** Shift held: a tap adds the shape to what's selected, or takes it out. */
      readonly adding: boolean;
      /** Ctrl (or ⌘) is held: nothing snaps. */
      readonly loose: boolean;
      /** Ctrl (or ⌘) and Alt are held: a kept shape's corner moves on its own, freeing the shape. */
      readonly free: boolean;
      /** How a dragged corner landed (snapped to whole sides, a right angle…), for its readout. */
      readonly snap: SnapResult | null;
    }
  | {
      /** A box dragged across an empty part: the shapes wholly inside it are selected. */
      readonly kind: "box";
      readonly pointerId: number;
      readonly client: Client;
      readonly from: Client;
      readonly moved: boolean;
      readonly adding: boolean;
      readonly boxed: readonly string[];
      /** Pressed inside a circle (not on its edge or center): a tap selects it, a drag draws a box. */
      readonly tapSelects?: string;
    };

/** A polygon being drawn corner by corner. `cursor`: the keyboard's crosshair, where the next corner goes. */
interface Poly {
  readonly corners: readonly Point[];
  readonly hover: Point | null;
  readonly cursor: Point | null;
}

/**
 * Something picked with Measure or a construction: a point, a polygon's side,
 * or (for a parallel or perpendicular line) a spot where nothing is, where a
 * new point will go.
 */
type ToolPick =
  | { readonly kind: "point"; readonly pointId: string }
  | { readonly kind: "side"; readonly figureId: string; readonly index: number }
  | { readonly kind: "spot"; readonly at: Point };

/** One grab spot. */
interface Handle {
  readonly target: Target;
  readonly at: Point;
  readonly label: string;
}

export interface GeometryModeProps {
  geometry: Geometry;
  actions: WorkspaceActions;
  /** The board is dark: the shapes are drawn inverted, as on the board. */
  dark: boolean;
  onClose(): void;
  /** The board it's open over: it zooms to this geometry, dims the rest and goes back when closed. */
  canvas: RefObject<CanvasController | null>;
  read: { supported: boolean; speaking: boolean; read(text: string): void; stop(): void };
  history: { canUndo: boolean; canRedo: boolean; undoLabel?: string; redoLabel?: string };
}

/** The grab spots for these shapes: each one's middle, each corner (once), and the middle of each side. */
function handlesOf(content: GeoContent, unit?: LengthUnit): Handle[] {
  const byId = pointsById(content);
  const out: Handle[] = [];
  const seen = new Set<string>();
  for (const figure of content.figures) {
    const corners = figurePoints(figure, byId);
    const name = figureName(figure, byId);
    // A point on its own is its grab spot; a constructed line's spot sits on the point it goes through.
    if (figure.type !== "point")
      out.push({
        target: { kind: "body", figureId: figure.id },
        at: isGuide(corners[1]) ? corners[0]! : centroid(corners),
        label: `${name}, the whole ${figure.type === "segment" ? "line" : "shape"}. ${describeFigure(figure, byId, unit)}`,
      });
    corners.forEach((p, i) => {
      if (isGuide(p)) return;
      if (!seen.has(p.id)) {
        seen.add(p.id);
        out.push({ target: { kind: "vertex", pointId: p.id }, at: p, label: describeVertex(content, p.id) });
      }
      if (figure.type === "circle")
        out.push({
          target: { kind: "radius", figureId: figure.id },
          at: { x: p.x + figure.radius, y: p.y },
          label: `Radius of ${name}, ${formatMeasure(figure.radius)} long. Arrow keys make it longer or shorter.`,
        });
      if (figure.type !== "polygon") return;
      const q = corners[(i + 1) % corners.length]!;
      out.push({
        target: { kind: "side", figureId: figure.id, index: i },
        at: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 },
        label: describeSide(content, figure, i),
      });
    });
  }
  return out;
}

/** A measurement written on a shape, which takes focus and opens its options (LabelEditor). */
interface LabelSpot {
  /** "label:side:<figure>:<index>" or "label:angle:<figure>:<index>" (apart from the side's own grab spot). */
  readonly key: string;
  readonly figure: Figure;
  readonly which: "side" | "angle";
  readonly index: number;
  /** Where it's written, in the geometry's box. */
  readonly at: Point;
  readonly text: string;
  readonly label: string;
  readonly hidden: boolean;
}

/** Every measurement written on the shapes (and each hidden one), a shape's in turn: angle A, side AB, angle B… */
function labelSpotsOf(shown: GeometryPicture, scale: number): LabelSpot[] {
  const layout = marksLayout(shown, scale);
  const byId = pointsById(shown);
  const out: LabelSpot[] = [];
  for (const figure of shown.figures) {
    const marks = layout.get(figure.id);
    if (!marks || figure.type !== "polygon") continue;
    const corners = figurePoints(figure, byId);
    const lengths = sideLengths(corners);
    const angles = interiorAngles(corners);
    corners.forEach((_, i) => {
      for (const which of ["angle", "side"] as const) {
        const mark = which === "angle" ? marks.angles[i] : marks.sides[i];
        if (!mark?.label) continue;
        const name = measureName(shown, figure, which, i);
        const said =
          mark.label.kind === "hidden"
            ? "hidden"
            : mark.label.kind === "custom"
              ? `labeled ${mark.label.text}`
              : mark.label.kind === "unknown"
                ? "unknown, shown as ?"
                : which === "side"
                  ? `${formatMeasure(lengths[i]!)} long`
                  : `${formatMeasure(angles[i]!)} degrees`;
        out.push({
          key: `label:${which}:${figure.id}:${i}`,
          figure,
          which,
          index: i,
          at: mark.labelAt,
          text: mark.label.kind === "hidden" ? "+" : mark.label.text,
          label: `${name.charAt(0).toUpperCase()}${name.slice(1)}, ${said}`,
          hidden: mark.label.kind === "hidden",
        });
      }
    });
  }
  return out;
}

/** The shapes a press on `target` is about: a corner's shapes, or the one shape. */
function figuresOf(content: GeoContent, target: Target): Figure[] {
  if (target.kind === "vertex") return figuresWith(content, target.pointId);
  return content.figures.filter((f) => f.id === target.figureId);
}

/** How a drag snaps: see geoSnap.ts. */
interface DragRules {
  /** Whole-number sides (Integer sides; off while Ctrl is held, as every snap is). */
  readonly whole: boolean;
  /** Whole-number angles (Integer angles). */
  readonly wholeAngles: boolean;
  /** Gridline crossings close to the pointer (Snap to grid). */
  readonly grid: boolean;
  /** Places on other shapes' edges close to the pointer (Snap to edges). */
  readonly edges: boolean;
  readonly step: number;
  /** How close a whole-number place must be to the pointer, in the geometry's units. */
  readonly capture: number;
  /** How close a gridline crossing must be to the pointer, in the geometry's units. */
  readonly gridCapture: number;
  /** An angle this close to 90 degrees becomes 90 (0: never). */
  readonly rightWithin: number;
  /** Ctrl (or ⌘) and Alt held: a kept shape's constraint is ignored (and so dropped). */
  readonly free?: boolean;
}

/**
 * What's in the geometry once `target`, pressed at `start`, is dragged to `at`.
 * A corner goes where geoSnap.ts says (free, to a hundredth of a grid step,
 * unless it snaps); a side or a shape moves by a whole number of hundredths, so
 * its lengths stay exactly as they were, and with whole-number sides so its
 * first corner lands on a gridline crossing.
 */
function dragged(
  original: GeoContent,
  target: Target,
  start: Point,
  at: Point,
  rules: DragRules,
): { content: GeoContent; snap: SnapResult | null } {
  const precision = rules.step / 100;
  if (target.kind === "vertex") {
    const p = original.geoPoints.find((g) => g.id === target.pointId);
    if (!p) return { content: original, snap: null };
    const pointer = { x: p.x + (at.x - start.x), y: p.y + (at.y - start.y) };
    // A corner of a shape kept as a rectangle, a rhombus… moves the others to keep it.
    const kept = rules.free ? null : dragKeptCorner(original, p.id, pointer, { ...rules, precision });
    if (kept) return { content: kept.content, snap: { x: kept.x, y: kept.y, snapped: kept.snapped } };
    const snap = snapVertex(original, p.id, pointer, { ...rules, edgeCapture: rules.gridCapture, precision });
    return { content: movePoints(original, new Map([[p.id, { x: snap.x, y: snap.y }]])), snap };
  }
  const figure = original.figures.find((f) => f.id === target.figureId);
  if (!figure || followsOthers(original, figure)) return { content: original, snap: null };
  if (target.kind === "radius") {
    // The edge goes where it's dragged, from wherever on it it was pressed: the radius is how far that is from
    // the center. Whole with whole sides; with Snap to grid, a whole number of grid steps when close to one.
    if (figure.type !== "circle") return { content: original, snap: null };
    const c = original.geoPoints.find((g) => g.id === figure.centerId);
    if (!c) return { content: original, snap: null };
    const r = Math.max(
      precision,
      figure.radius + Math.hypot(at.x - c.x, at.y - c.y) - Math.hypot(start.x - c.x, start.y - c.y),
    );
    const steps = Math.max(1, Math.round(r / rules.step)) * rules.step;
    const radius = rules.whole
      ? Math.max(1, Math.round(r))
      : rules.grid && Math.abs(steps - r) <= rules.gridCapture
        ? steps
        : roundTo(r, precision);
    return { content: setRadius(original, figure.id, radius), snap: null };
  }
  let ids: readonly string[] =
    target.kind === "side" ? (sideEnds(figure, target.index) ?? []) : pointsOfFigures(original, [figure.id]);
  let raw = { x: at.x - start.x, y: at.y - start.y };
  // A kept shape's side: a rectangle's slides only straight out or in; most kept shapes move whole.
  const slide = target.kind === "side" && !rules.free ? keptSideSlide(original, figure, target.index, raw) : null;
  const straight = slide !== null && (slide.d.x !== raw.x || slide.d.y !== raw.y);
  if (slide) {
    ids = slide.ids;
    raw = slide.d;
  }
  let d = { x: roundTo(raw.x, precision), y: roundTo(raw.y, precision) };
  const first = original.geoPoints.find((g) => g.id === ids[0]);
  if (rules.whole && straight) {
    // Straight out by a whole number, so its whole sides stay whole.
    const l = Math.hypot(raw.x, raw.y);
    const k = l > 1e-12 ? Math.round(l) / l : 0;
    d = { x: clean(raw.x * k), y: clean(raw.y * k) };
  } else if (rules.grid && first) {
    // With Snap to grid, its first corner lands on a gridline crossing when it comes close to one.
    const snapped = snapTranslation(first, raw.x, raw.y, rules.step);
    if (Math.hypot(snapped.x - raw.x, snapped.y - raw.y) <= rules.gridCapture) d = snapped;
  }
  // With Snap to edges, the corner closest to another shape's edge lands on it when the move brings it close.
  if (rules.edges && !straight) {
    const onto = snapTranslationToEdges(original, ids, d.x, d.y, rules.gridCapture);
    if (onto) d = onto;
  }
  return { content: shiftPoints(original, ids, d.x, d.y), snap: null };
}

/**
 * A shape's corners moved so the middle of the box around them is at `at`,
 * then nudged so its first corner is on a gridline crossing (`grid` apart).
 */
function centeredAt(corners: readonly Point[], at: Point, grid: number): Point[] {
  const middle = boxCenter(corners);
  const first = { x: corners[0]!.x + at.x - middle.x, y: corners[0]!.y + at.y - middle.y };
  const dx = at.x - middle.x + Math.round(first.x / grid) * grid - first.x;
  const dy = at.y - middle.y + Math.round(first.y / grid) * grid - first.y;
  return corners.map((p) => ({ x: clean(p.x + dx), y: clean(p.y + dy) }));
}

/**
 * A constructed line or ray, or a constructed point: it follows the points
 * it's made from, so it isn't moved itself (moving it would drag a shape's
 * corner along, or be undone at once).
 */
function followsOthers(content: GeoContent, figure: Figure): boolean {
  const byId = pointsById(content);
  if (figure.type === "segment") return isGuide(byId.get(figure.bId));
  if (figure.type === "point") return Boolean(byId.get(figure.pointId)?.rule);
  return false;
}

/** What a finished drag did, in words (`after` is the geometry as it is now). */
function movedLabel(after: GeoContent, target: Target): string {
  if (target.kind === "vertex") return movedVertexLabel(after, target.pointId);
  const figure = after.figures.find((f) => f.id === target.figureId);
  if (!figure) return "Moved a shape";
  if (target.kind === "radius" && figure.type === "circle")
    return `Made the radius of ${figureName(figure, pointsById(after))} ${formatMeasure(figure.radius)}: circumference ${formatMeasure(2 * Math.PI * figure.radius)}, area ${formatMeasure(Math.PI * figure.radius ** 2)}`;
  return target.kind === "side" ? movedSideLabel(after, figure, target.index) : movedFigureLabel(after, figure);
}

/**
 * Geometry mode: a geometry object enlarged to fill most of the screen, with a
 * sidebar of shapes to drag onto it (or tap, then tap where it goes), and a
 * Polygon tool that draws one corner at a time. Select drags a corner to
 * reshape a shape (only that corner moves), the middle of a side to slide it,
 * and the shape itself to move it; a tap opens its options beside it. Move and
 * zoom is the only tool that moves the view. Every change is saved straight away
 * as its own undo step.
 *
 * Every corner, side and shape also has a grab spot that takes keyboard focus:
 * arrow keys move it a gridline, Enter opens its options, Delete removes the shape.
 */
export function GeometryMode({ geometry, actions, dark, onClose, canvas, read, history }: GeometryModeProps) {
  const titleId = useId();
  const keysId = useId();
  const phone = useMediaQuery("(width < 48rem)");
  const letters = useSettings((s) => s.letterShortcuts);
  const measureNew = useSettings((s) => s.geometryMeasurements);
  const rightWithin = useSettings((s) => (s.snapRightAngles ? 2 : 0));
  /** Ctrl (or ⌘) is held: whole-number sides do the opposite of the setting while it is. */
  const [ctrl, setCtrl] = useState(false);
  const [tool, setTool] = useState<GeometryTool>("select");
  const [drag, setDrag] = useState<Drag | null>(null);
  const [menu, setMenu] = useState<{ ids: readonly string[]; anchor: Spot; byKeyboard: boolean } | null>(null);
  // Exact…, the side panel for what needs typing: takes the right side where Snap and labels opens, one at a time.
  const [exactOpen, setExactOpen] = useState(false);
  const exactButton = useRef<HTMLButtonElement>(null);
  if (!menu && exactOpen) setExactOpen(false);
  const [liveView, setLiveView] = useState<View | null>(null);
  const [poly, setPoly] = useState<Poly | null>(null);
  /** With Line: where its first point was tapped, waiting for the second. */
  const [lineStart, setLineStart] = useState<Point | null>(null);
  const [focusRequest, setFocusRequest] = useState<string | null>(null);
  /** A measurement's options, open beside it. */
  const [labelEdit, setLabelEdit] = useState<{
    key: string;
    figureId: string;
    which: "side" | "angle";
    index: number;
    anchor: Spot;
    byKeyboard: boolean;
  } | null>(null);
  /** The options of an angle or length where lines cross, open beside it. */
  const [crossEdit, setCrossEdit] = useState<{
    spot: CrossingSpot;
    anchor: Spot;
    byKeyboard: boolean;
  } | null>(null);
  const labelKeysId = useId();
  const crossKeysId = useId();
  /** The More shapes flyout, open beside its button. */
  /** Raised by key 8 to open the Constructions flyout. */
  const [constructSignal, setConstructSignal] = useState(0);
  const [more, setMore] = useState<{ anchor: Spot; byKeyboard: boolean } | null>(null);
  /** A ready-made shape's sizes, open beside it just after it's placed. */
  const [chips, setChips] = useState<{
    figureId: string;
    presetId: string;
    byKeyboard: boolean;
    /** Where the shape is on screen. */
    anchor: Spot;
  } | null>(null);
  /**
   * A reset shape drawn moving from where its points were (`progress` from 0
   * to 1), and the view zooming from where it was, if the change zoomed it.
   */
  const [tween, setTween] = useState<{
    from: ReadonlyMap<string, Point>;
    fromView: View;
    progress: number;
  } | null>(null);
  /** Points and sides picked with Measure or a construction, in order. */
  const [picks, setPicks] = useState<readonly ToolPick[]>([]);
  /** The Construct flyout, open beside its button. */
  /** Measure or a construction: points and sides are picked, not moved. */
  const picking = tool === "measure" || isConstruction(tool);
  const stage = useRef<HTMLDivElement>(null);
  const plot = useRef<HTMLDivElement>(null);
  /** The figure's box over the stage: carried along the board's zoom, so it is the only copy seen while it runs. */
  const figure = useRef<HTMLDivElement>(null);
  const sidebar = useRef<HTMLElement | null>(null);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const name = displayName(geometry);
  const savedView: View = { center: geometry.center, unit: geometry.unit };
  const view: View = liveView ?? (tween ? tweenedView(tween.fromView, savedView, eased(tween.progress)) : savedView);
  const content: GeoContent = useMemo(
    () => ({ geoPoints: geometry.geoPoints, figures: geometry.figures }),
    [geometry.geoPoints, geometry.figures],
  );
  const { width: W, height: H } = geometry.size;
  const step = geoGridStep(view.unit);
  const span = { width: W / view.unit, height: H / view.unit };
  const frame = geoFrame({ size: geometry.size, ...view });
  /** The three snapping switches (Ctrl, held, turns them all off for the moment). */
  const snapGrid = snapping(geometry, "grid");
  const snapEdges = snapping(geometry, "edges");
  const snapSides = snapping(geometry, "sides");
  const snapAngles = snapping(geometry, "angles");

  // ------------------------------------------------------------ layout

  // The geometry's board handles (resize, rotate) and ports are hidden while the mode is open.
  useEffect(() => {
    const region = document.getElementById("canvas-region");
    region?.setAttribute("data-object-mode", "");
    return () => region?.removeAttribute("data-object-mode");
  }, []);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => setStageSize({ width: el.offsetWidth, height: el.offsetHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // The stage's size changes (the Snap panel opening takes room from its right side) a moment before the
  // observer above tells the state about it, and the glide below starts a frame or two after that. Until the
  // glide has started, `data-layout-stale` says that the plot is about to move, so what is measured now (by a
  // test, or anything else watching) isn't taken for where it stays. The glide's first step takes it away.
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    if (el.offsetWidth !== stageSize.width || el.offsetHeight !== stageSize.height) {
      el.setAttribute("data-layout-stale", "");
      // The room can change and change back before the observer reports it (Exact… closing as Snap and labels
      // opens): the state is then as it was, nothing is about to move, and the mark goes after a couple of frames.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (el.offsetWidth === stageSize.width && el.offsetHeight === stageSize.height)
            el.removeAttribute("data-layout-stale");
        }),
      );
    }
  });

  // The board zooms to this geometry so it lies exactly under the plot (the stage's size fits it the same way),
  // and goes back to where it was when this closes.
  useEffect(() => {
    const board = document.getElementById("canvas-region")?.getBoundingClientRect();
    const area = stage.current?.getBoundingClientRect();
    if (!board || !area || !stageSize.width) return;
    canvas.current?.zoomToObject(geometry.id, {
      margin: {
        left: area.left - board.left + MARGIN,
        right: board.right - area.right + MARGIN,
        top: area.top - board.top + MARGIN,
        bottom: board.bottom - area.bottom + MARGIN,
      },
    });
  }, [canvas, geometry.id, stageSize.width, stageSize.height]);
  // While the board zooms to this geometry (its own drawing is hidden), the editable figure is carried along:
  // scaled and moved onto where the board's drawing is each frame, until the two meet. The zoom is seen once.
  useEffect(() => {
    let frame = 0;
    let still = 0;
    const follow = () => {
      const el = figure.current;
      const now = canvas.current?.screenBounds(geometry.id);
      if (el && now) {
        el.style.transform = "";
        const final = el.getBoundingClientRect();
        if (final.width > 0) {
          const k = now.width / final.width;
          const dx = now.left - final.left;
          const dy = now.top - final.top;
          const settled = Math.abs(k - 1) < 0.002 && Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5;
          if (settled) el.removeAttribute("data-zooming");
          else {
            el.style.transform = `translate(${dx}px, ${dy}px) scale(${k})`;
            el.setAttribute("data-zooming", "");
          }
          still = settled ? still + 1 : 0;
        }
      }
      if (still < 15) frame = requestAnimationFrame(follow);
    };
    follow();
    // The glide has begun (or there is none): the plot is no longer waiting to move.
    stage.current?.removeAttribute("data-layout-stale");
    return () => cancelAnimationFrame(frame);
  }, [canvas, geometry.id, stageSize.width, stageSize.height]);
  useEffect(
    () => () => {
      canvas.current?.restoreView();
    },
    [canvas],
  );

  // The geometry as it is on the board, scaled up to fit: the same view and shape.
  const scale = Math.max(0.1, Math.min((stageSize.width - 2 * MARGIN) / W, (stageSize.height - 2 * MARGIN) / H));
  /**
   * How far a dragged corner reaches for whole-number sides, in units: whole
   * numbers are a unit apart at any zoom, so three quarters of one (never less
   * than CAPTURE pixels) always finds one, and the corner hops between them.
   */
  const wholeReach = Math.max(WHOLE_REACH, CAPTURE / (view.unit * scale));

  // ------------------------------------------------------------ where things are

  /** Where a place on screen is in the geometry's units, and whether it's inside its box. */
  const toUnits = (clientX: number, clientY: number): { at: Point; inside: boolean } => {
    const box = plot.current?.getBoundingClientRect();
    if (!box?.width || !box.height) return { at: { x: 0, y: 0 }, inside: false };
    const inside = clientX >= box.left && clientX <= box.right && clientY >= box.top && clientY <= box.bottom;
    const local = { x: ((clientX - box.left) / box.width) * W, y: ((clientY - box.top) / box.height) * H };
    return { at: frame.fromBox(local), inside };
  };
  /** Where a point (in the geometry's units) is on screen. */
  const toClient = (p: Point): Client => {
    const box = plot.current?.getBoundingClientRect();
    if (!box?.width) return { x: 0, y: 0 };
    const k = box.width / W;
    const local = frame.toBox(p);
    return { x: box.left + local.x * k, y: box.top + local.y * k };
  };
  /**
   * A polygon's corner where the pointer is: on a gridline crossing within 14
   * pixels of one, or with whole-number sides, a whole number from the corner
   * before (see snapNewCorner).
   */
  const tidy = (at: Point, previous: Point | null, loose: boolean, beforePrevious: Point | null = null) =>
    snapNewCorner(
      previous,
      at,
      {
        whole: snapSides && !loose,
        wholeAngles: snapAngles && !loose,
        grid: snapGrid && !loose,
        edges: snapEdges && !loose,
        capture: CAPTURE / (view.unit * scale),
        step,
        rightWithin: 0,
        precision: step / 100,
      },
      beforePrevious,
      content,
    );
  const overSidebar = (x: number, y: number) => {
    const box = sidebar.current?.getBoundingClientRect();
    return Boolean(box && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom);
  };
  const middle = (): Point => view.center;
  const byId = pointsById(content);

  // ------------------------------------------------------------ changes

  const save = (next: GeoContent, label: string, coalesce?: string, nextView?: View) =>
    actions.setGeometryContent(geometry.id, next, label, coalesce, nextView);

  const place = (shape: ShapeTool, at: Point, focus: boolean) => {
    const corners = shapeCorners(shape, at, span, step);
    // A ready-made shape has its measurements written on it, unless Settings say not to.
    const marks = measureNew === "none" ? undefined : ALL_MEASUREMENTS;
    const added = addPolygon(content, corners, nextFigureStyle(content.figures.length), newId, marks);
    save(added.content, addedLabel(added.figure, added.content, name));
    setTool("select");
    if (focus) setFocusRequest(`body:${added.figure.id}`);
  };

  const remove = (ids: readonly string[]) => {
    const figures = content.figures.filter((f) => ids.includes(f.id));
    if (!figures.length) return;
    save(removeFigures(content, ids), removedLabel(figures, byId));
    setMenu(null);
  };

  // ------------------------------------------------------------ tidying shapes up

  /** Draws shapes moving from where their points were to where they are now, briefly (and the view zooming with them). */
  const animateFrom = (before: GeoContent) => {
    if (document.documentElement.dataset.motion === "reduce") return;
    setTween({ from: new Map(before.geoPoints.map((p) => [p.id, { x: p.x, y: p.y }])), fromView: view, progress: 0 });
  };

  /**
   * Saves a change that makes shapes bigger or smaller (a typed length or
   * angle, Scale, Reset, a dilation…) with the view zoomed by as much, in the
   * same undo step, so they take up as much of it as before: never off the
   * edges, never lost in the middle. "contain": the view only moves (or zooms
   * out) if some of them would be out of it.
   */
  const saveResized = (next: GeoContent, label: string, how: "proportional" | "contain" = "proportional") =>
    save(next, label, undefined, keptInView(content, next, view, geometry.size, how) ?? undefined);

  /** The polygons a tidy-up is for: those selected, or the only shape there is. Null (and said why) for none. */
  const polygonsToTidy = (): Figure[] | null => {
    const chosen = (selected.length ? selected : content.figures.length === 1 ? content.figures : []).filter(
      (f) => f.type === "polygon",
    );
    if (!chosen.length) {
      announce(content.figures.length ? "Select a shape first." : "There are no shapes yet.");
      return null;
    }
    return chosen;
  };

  /**
   * Reset angles (every angle the same) or Reset sides (every side the same)
   * on the shapes, as one undo step, each kept as what it becomes (a rectangle,
   * a rhombus, regular). Gives what was said, or null when nothing could be.
   */
  const reset = (what: "angles" | "sides" | "both", chosen = polygonsToTidy()): string | null => {
    if (!chosen) return null;
    let next = content;
    for (const f of chosen) {
      const corners = figurePoints(f, pointsById(next));
      const out =
        what === "angles"
          ? resetAngles(corners, { whole: snapSides })
          : what === "sides"
            ? resetSides(corners, { whole: snapSides })
            : resetSides(resetAngles(corners), { whole: snapSides });
      next = placeCorners(next, f, out);
      const before = constraintOf(f);
      next = setConstraints(
        next,
        [f.id],
        constraintAfterReset(out) ?? (before && constraintHolds(before, out) ? before : undefined),
      );
    }
    const after = chosen.map((f) => next.figures.find((g) => g.id === f.id) ?? f);
    const label = resetLabel(what, next, after);
    if (sameContent(next, content)) {
      const message = `${groupName(chosen, byId)} ${chosen.length === 1 ? "has" : "have"} equal ${what === "both" ? "angles and sides" : what} already`;
      announce(message);
      return message;
    }
    animateFrom(content);
    saveResized(next, label);
    return label;
  };

  /** Snap to whole sides: each shape moved to the nearest one like it whose sides are all whole numbers. */
  const snapWhole = (chosen = polygonsToTidy()): string | null => {
    if (!chosen) return null;
    let next = content;
    const said: string[] = [];
    for (const f of chosen) {
      const corners = figurePoints(f, pointsById(next));
      const who = figureName(f, byId);
      const result = snapToWholeSides(corners, constraintOf(f));
      if ("error" in result) said.push(`${who}: ${result.error}`);
      else if (result.already)
        said.push(`${who} already has whole-number sides: ${result.sides.map(String).join(", ")}`);
      else {
        next = placeCorners(next, f, result.corners);
        said.push(wholeLabel(who, result.sides, result.note));
      }
    }
    const message = said.join(". ");
    if (sameContent(next, content)) announce(message);
    else {
      animateFrom(content);
      saveResized(next, message);
    }
    return message;
  };

  /** Scale by a typed factor: each shape about its own middle. Gives why it can't, or null when done. */
  const scaleBy = (typed: string, chosen = polygonsToTidy()): string | null => {
    if (!chosen) return "Select a shape first.";
    const read = parseScale(typed);
    if ("error" in read) return read.error;
    let next = content;
    for (const f of chosen) next = placeCorners(next, f, scaleCorners(figurePoints(f, pointsById(next)), read.value));
    animateFrom(content);
    saveResized(next, scaledLabel(next, chosen, read.value));
    return null;
  };

  /** Free this shape: its constraint taken off, so each corner moves on its own. */
  const freeShapes = (chosen = polygonsToTidy()): string | null => {
    if (!chosen) return null;
    const kept = chosen.filter((f) => constraintOf(f));
    if (!kept.length) {
      const message = `${groupName(chosen, byId)} ${chosen.length === 1 ? "isn't" : "aren't"} kept as anything: ${chosen.length === 1 ? "its" : "their"} corners already move on their own`;
      announce(message);
      return message;
    }
    const label = freedLabel(kept, byId);
    save(
      setConstraints(
        content,
        kept.map((f) => f.id),
        undefined,
      ),
      label,
    );
    return label;
  };

  /**
   * A ready-made shape from More shapes, centered in the view (zoomed out to
   * show it if it's bigger than the view, or in if it's the only shape and
   * tiny), with its measurements written and
   * its constraint; a shape with sizes to type opens them beside it.
   */
  const placePreset = (
    id: string,
    byKeyboard: boolean,
    said?: Readonly<Record<string, number>>,
  ): { label: string } | { error: string } => {
    const preset = presetById(id);
    if (!preset) return { error: "That isn't one of the shapes." };
    const values = { ...presetDefaults(preset), ...said };
    const built = buildPreset(id, said && id === "right" ? said : values);
    if ("error" in built) return built;
    const corners = centeredAt(built.corners, middle(), step);
    const marks = measureNew === "none" ? undefined : ALL_MEASUREMENTS;
    const added = addPolygon(content, corners, nextFigureStyle(content.figures.length), newId, marks);
    const next = setConstraints(added.content, [added.figure.id], built.constraint);
    // Bigger than the view: zoomed out (in the same undo step) to show it with room around it.
    const xs = corners.map((p) => p.x);
    const ys = corners.map((p) => p.y);
    const w = Math.max(...xs) - Math.min(...xs);
    const h = Math.max(...ys) - Math.min(...ys);
    const fits = w <= span.width * 0.85 && h <= span.height * 0.85;
    // The only shape, and tiny ("a square with side 0.2"): zoomed in until it takes about as much of the
    // view as a shape from the sidebar, so it's never a speck.
    const tiny = !content.figures.length && w < span.width * 0.15 && h < span.height * 0.15;
    const unit = tiny
      ? clampUnit(Math.min((0.5 * W) / Math.max(w, 1e-9), (0.6 * H) / Math.max(h, 1e-9)))
      : clampUnit(Math.min(view.unit, (0.75 * W) / Math.max(w, 1e-9), (0.75 * H) / Math.max(h, 1e-9)));
    const sizes = preset.fields
      .filter((f) => values[f.key] !== undefined && (said ? said[f.key] !== undefined : f.value))
      .map((f) => `${f.label.toLowerCase()} ${formatMeasure(values[f.key]!)}${f.kind === "angle" ? " degrees" : ""}`);
    const what = `${preset.label.replace("…", "").toLowerCase()}${sizes.length ? `, ${sizes.join(", ")}` : ""}`;
    const label = `${addedLabel(added.figure, next, name)}: ${/^\d/.test(what) ? `right triangle ${what}` : what}`;
    const nextView = fits && !tiny ? undefined : { center: boxCenter(corners), unit };
    save(next, label, undefined, nextView);
    setTool("select");
    setMore(null);
    // Sizes said aloud are made straight away; from More shapes, they open to type.
    if (preset.fields.length && !said) {
      setMenu(null);
      const anchor = spotOf(corners, nextView) ?? spotAt({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
      setChips({ figureId: added.figure.id, presetId: id, byKeyboard, anchor });
    } else if (byKeyboard) setFocusRequest(`body:${added.figure.id}`);
    return { label };
  };

  /** A placed preset's sizes typed: the shape remade at those sizes, where it is. Gives why it can't, or null. */
  const applyChips = (values: Record<string, number | undefined>): string | null => {
    const open = chips;
    const figure = open && content.figures.find((f) => f.id === open.figureId);
    const preset = open && presetById(open.presetId);
    if (!open || !figure || !preset) return "That shape isn't there any more.";
    const built = buildPreset(open.presetId, values);
    if ("error" in built) return built.error;
    const now = figurePoints(figure, byId);
    if (built.corners.length !== now.length) return "That shape has a different number of corners now.";
    let fitted = fitLike(built.corners, now);
    // Its first corner back on a gridline crossing, if it was on one.
    const first = now[0]!;
    if (
      Math.abs(first.x / step - Math.round(first.x / step)) < 1e-6 &&
      Math.abs(first.y / step - Math.round(first.y / step)) < 1e-6
    ) {
      const d = {
        x: Math.round(fitted[0]!.x / step) * step - fitted[0]!.x,
        y: Math.round(fitted[0]!.y / step) * step - fitted[0]!.y,
      };
      fitted = fitted.map((p) => ({ x: p.x + d.x, y: p.y + d.y }));
    }
    const next = setConstraints(placeCorners(content, figure, fitted), [figure.id], built.constraint);
    const sizes = preset.fields
      .filter((f) => values[f.key] !== undefined)
      .map((f) => `${f.label.toLowerCase()} ${formatMeasure(values[f.key]!)}${f.kind === "angle" ? " degrees" : ""}`)
      .join(", ");
    saveResized(next, `Made ${figureName(figure, byId)}${sizes ? `: ${sizes}` : ""}`);
    closeChips();
    return null;
  };

  const closeChips = () => {
    const open = chips;
    setChips(null);
    if (open?.byKeyboard) setFocusRequest(`body:${open.figureId}`);
  };

  const openMore = (byKeyboard: boolean) => {
    if (more) {
      setMore(null);
      return;
    }
    setMenu(null);
    setPoly(null);
    setChips(null);
    const box = sidebar.current?.querySelector<HTMLElement>("[data-flyout=shapes]")?.getBoundingClientRect();
    setMore({
      anchor: box ? { left: box.left, top: box.top, right: box.right, bottom: box.bottom } : spotAt({ x: 0, y: 0 }),
      byKeyboard,
    });
  };

  const closeMore = () => {
    const open = more;
    setMore(null);
    if (open?.byKeyboard) sidebar.current?.querySelector<HTMLElement>("[data-flyout=shapes]")?.focus();
  };

  /**
   * Shapes selected, with their options beside them: beside the whole of them
   * (shapes are big, so beside where one was tapped would be over it).
   */
  const select = (ids: readonly string[], at: Client, byKeyboard: boolean) => {
    if (!ids.length) {
      setMenu(null);
      return;
    }
    const anchor = onScreen(ids) ?? spotAt(at);
    setMenu({ ids, anchor, byKeyboard });
    if (ids.length > 1) {
      const figures = content.figures.filter((f) => ids.includes(f.id));
      announce(`${selectedLabel(figures, byId)}. Delete removes them.`);
    }
  };

  /**
   * Where shapes are on screen: around all their points, with room for their
   * grab spots, as far as they're in view (so the options open beside what can be seen).
   */
  const onScreen = (ids: readonly string[]): Spot | null =>
    spotOf(
      pointsOfFigures(content, ids)
        .map((id) => byId.get(id))
        .filter((p): p is NonNullable<typeof p> => Boolean(p)),
    );
  /** Where points (in the geometry's units) are on screen, with room for grab spots; with `seen`, as that view shows them. */
  const spotOf = (units: readonly Point[], seen?: View): Spot | null => {
    const box = plot.current?.getBoundingClientRect();
    if (!units.length || !box?.width) return null;
    const shown = seen ? geoFrame({ size: geometry.size, ...seen }) : frame;
    const k = box.width / W;
    const points = units.map((p) => {
      const local = shown.toBox(p);
      return { x: box.left + local.x * k, y: box.top + local.y * k };
    });
    const pad = HANDLE / 2;
    const clampX = (x: number) => Math.min(box.right, Math.max(box.left, x));
    const clampY = (y: number) => Math.min(box.bottom, Math.max(box.top, y));
    return {
      left: clampX(Math.min(...points.map((p) => p.x)) - pad),
      right: clampX(Math.max(...points.map((p) => p.x)) + pad),
      top: clampY(Math.min(...points.map((p) => p.y)) - pad),
      bottom: clampY(Math.max(...points.map((p) => p.y)) + pad),
    };
  };
  const selected = menu ? content.figures.filter((f) => menu.ids.includes(f.id)) : [];

  /** The shapes wholly inside a box on screen, from one corner to the other. */
  const inBox = (a: Client, b: Client): string[] => {
    const [left, right] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
    const [top, bottom] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
    return content.figures
      .filter((f) =>
        figurePoints(f, byId).every((p) => {
          const c = toClient(p);
          return c.x >= left && c.x <= right && c.y >= top && c.y <= bottom;
        }),
      )
      .map((f) => f.id);
  };

  // ------------------------------------------------------------ drawing a polygon

  /** Ends the polygon being drawn: kept if it has enough corners. */
  const finishPolygon = (corners: readonly Point[], byKeyboard: boolean) => {
    setPoly(null);
    setTool("select");
    if (corners.length < POLYGON_MIN) {
      announce("A polygon needs at least 3 corners. Stopped drawing it.");
      return;
    }
    // A polygon drawn corner by corner starts with no measurements, unless Settings say all new shapes have them.
    const marks = measureNew === "all" ? ALL_MEASUREMENTS : undefined;
    const added = addPolygon(content, corners, nextFigureStyle(content.figures.length), newId, marks);
    save(added.content, addedLabel(added.figure, added.content, name));
    if (byKeyboard) setFocusRequest(`body:${added.figure.id}`);
  };

  /** A corner added where the pointer or the keyboard's cursor is, or the shape closed if that's the first corner. */
  const addCorner = (now: Poly, at: Point, closing: boolean, byKeyboard: boolean) => {
    if (closing && now.corners.length >= POLYGON_MIN) {
      finishPolygon(now.corners, byKeyboard);
      return;
    }
    const last = now.corners[now.corners.length - 1];
    if (last && Math.hypot(last.x - at.x, last.y - at.y) < 1e-6) return;
    const corners = [...now.corners, at];
    if (corners.length >= POLYGON_MAX) {
      finishPolygon(corners, byKeyboard);
      return;
    }
    setPoly({ ...now, corners });
    const names = nextPointNames(content.geoPoints, corners.length);
    const more =
      corners.length >= POLYGON_MIN
        ? byKeyboard
          ? `Enter on corner ${names[0]} closes the shape.`
          : `Tap corner ${names[0]} again, or press Enter, to close the shape.`
        : "";
    announce(`Corner ${names[corners.length - 1]} at ${formatCoords(at)}. ${corners.length} corners. ${more}`.trim());
  };

  /**
   * Is `at` on the first corner (close enough to close the shape)? From the
   * keyboard, exactly on it; with the pointer, within half a grab spot of it.
   */
  const onFirstCorner = (now: Poly, at: Point, byKeyboard: boolean) => {
    const first = now.corners[0];
    if (!first || now.corners.length < POLYGON_MIN) return false;
    if (byKeyboard) return Math.hypot(first.x - at.x, first.y - at.y) < 1e-6;
    const a = frame.toBox(first);
    const b = frame.toBox(at);
    return Math.hypot(a.x - b.x, a.y - b.y) * scale <= HANDLE / 2;
  };

  const startKeyboardPolygon = () => {
    const c = view.center;
    const cursor = { x: Math.round(c.x / step) * step, y: Math.round(c.y / step) * step };
    setTool("polygon");
    setPoly({ corners: [], hover: null, cursor });
    requestAnimationFrame(() => plot.current?.focus());
    announce(
      `Polygon. The cursor is at ${formatCoords(cursor)}. Arrow keys move it, Enter puts a corner there. Enter on the first corner closes the shape; Backspace takes back the last corner; Escape stops.`,
    );
  };

  // ------------------------------------------------------------ tools

  const chooseTool = (next: GeometryTool, byKeyboard: boolean) => {
    setMenu(null);
    setPoly(null);
    setLineStart(null);
    if (byKeyboard && isShapeTool(next)) {
      // From the keyboard, a shape goes straight in the middle, ready to move with the arrow keys.
      place(next, middle(), true);
      return;
    }
    if (byKeyboard && next === "polygon") {
      startKeyboardPolygon();
      return;
    }
    if (byKeyboard && next === "circle") {
      placeCircle(middle(), true);
      return;
    }
    if (byKeyboard && next === "line") {
      placeMiddleLine();
      return;
    }
    const chosen = tool === next && next !== "select" && next !== "pan" ? "select" : next;
    setTool(chosen);
    setPicks([]);
    if (chosen === "polygon") setPoly({ corners: [], hover: null, cursor: null });
    const info = toolInfo(chosen);
    announce(
      isShapeTool(chosen) || chosen === "circle"
        ? `${info.label}. Tap where it goes.`
        : chosen === "line"
          ? "Line. Tap two points for it to go through. From the keyboard, press Enter for a line across the middle."
          : chosen === "measure" || isConstruction(chosen)
            ? `${info.label}. ${info.hint}. From the keyboard, Tab to a point or the middle of a side and press Enter.`
            : chosen === "polygon"
              ? "Polygon. Tap each corner; tap the first corner again, or press Enter, to close it."
              : chosen === "pan"
                ? "Move and zoom. Drag to move the view, pinch or scroll to zoom."
                : "Select. Drag a corner to reshape a shape, its middle to move it, or the middle of a side to slide it. Tap a shape for its options.",
    );
  };

  /**
   * A circle centered at `at`, its radius a whole number about a sixth of the
   * view across (3 on a new geometry), or a typed `radius`.
   */
  const placeCircle = (at: Point, focus: boolean, radius?: number): string => {
    const r = radius ?? Math.max(step, Math.round(Math.min(span.width, span.height) * 0.3));
    const center = snapGrid || !radius ? { x: roundTo(at.x, step), y: roundTo(at.y, step) } : at;
    const added = addCircle(content, center, r, nextFigureStyle(content.figures.length), newId);
    const label = `${addedLabel(added.figure, added.content, name)}: radius ${formatMeasure(r)}`;
    save(added.content, label);
    setTool("select");
    if (focus) setFocusRequest(`body:${added.figure.id}`);
    return label;
  };

  /** A line through `a` and `b` (the owner's request, 2 December 2026), then back to Select. */
  const placeLine = (a: Point, b: Point, focus: boolean): string => {
    const added = addLine(content, a, b, nextFigureStyle(content.figures.length), newId);
    const [p, q] = added.content.geoPoints.slice(-2);
    const label = `${addedLabel(added.figure, added.content, name)}: through ${p!.name} ${formatCoords(p!)} and ${q!.name} ${formatCoords(q!)}`;
    save(added.content, label);
    setLineStart(null);
    setTool("select");
    if (focus) setFocusRequest(`body:${added.figure.id}`);
    return label;
  };
  /** From the keyboard: a level line across the middle, 4 grid steps between its points, ready to move. */
  const placeMiddleLine = () => {
    const m = { x: roundTo(middle().x, step), y: roundTo(middle().y, step) };
    placeLine({ x: m.x - 2 * step, y: m.y }, { x: m.x + 2 * step, y: m.y }, true);
  };
  /** A tap with Line: its first point, or its second, which makes it. */
  const tapLine = (at: Point, loose: boolean) => {
    const snapped = tidy(at, null, loose);
    const p = { x: snapped.x, y: snapped.y };
    if (!lineStart) {
      setLineStart(p);
      announce(`First point at ${formatCoords(p)}. Now tap another point for the line to go through.`);
      return;
    }
    if (Math.hypot(p.x - lineStart.x, p.y - lineStart.y) < 1e-9) {
      announce("That's where the first point is. Tap somewhere else.");
      return;
    }
    placeLine(lineStart, p, false);
  };

  // ------------------------------------------------------------ measuring and constructing

  /** The points a pick stands for: a point, or a side's two ends. */
  const endsOf = (pick: ToolPick): string[] => {
    if (pick.kind === "spot") return [];
    if (pick.kind === "point") return [pick.pointId];
    const figure = content.figures.find((f) => f.id === pick.figureId);
    // A line (or segment, or ray) picked whole: its two points.
    if (figure?.type === "segment") return [figure.aId, figure.bId];
    return (figure && sideEnds(figure, pick.index)) ?? [];
  };
  const nameOf = (id: string | undefined) => (id ? (byId.get(id)?.name ?? "?") : "?");

  /** Measure: two points read their distance, three the angle at the middle one; a fourth starts again. */
  const measureWith = (all: readonly ToolPick[]) => {
    let ids = all.flatMap(endsOf);
    if (ids.length > 3) ids = endsOf(all[all.length - 1]!);
    setPicks(ids.map((pointId) => ({ kind: "point", pointId })));
    const points = ids.map((id) => byId.get(id)).filter((p): p is NonNullable<typeof p> => Boolean(p));
    announce(
      `${measureReading(points, geometry.lengthUnit)}${points.length === 2 ? " Tap a third point for the angle at the second." : ""}`,
    );
  };

  /** A construction with what's picked so far: made when there's enough, or said what's next. */
  const constructWith = (kind: Construction, all: readonly ToolPick[]) => {
    const make = { style: nextFigureStyle(content.figures.length), newId };
    const last = all[all.length - 1]!;
    const side = [...all].reverse().find((p) => p.kind === "side");
    const points = all.flatMap((p) => (p.kind === "point" ? [p.pointId] : []));
    const wait = (message: string) => {
      setPicks(all);
      announce(message);
    };
    let built: Built;
    if (kind === "midpoint" || kind === "perpendicularBisector") {
      const ends = side ? endsOf(side) : points;
      if (ends.length < 2) return wait(`${nameOf(ends[0])} picked. Tap another point, or a side.`);
      built =
        kind === "midpoint"
          ? constructMidpoint(content, ends[0]!, ends[1]!, make)
          : constructPerpendicularBisector(content, ends[0]!, ends[1]!, make);
    } else if (kind === "angleBisector") {
      if (last.kind !== "point") {
        setPicks([]);
        announce("Tap a corner of a shape, not a side.");
        return;
      }
      const owner = content.figures.find((f) => f.type === "polygon" && f.vertexIds.includes(last.pointId));
      if (owner?.type !== "polygon") {
        setPicks([]);
        announce(`${nameOf(last.pointId)} isn't a corner of a shape. Tap a corner.`);
        return;
      }
      built = constructAngleBisector(content, owner.id, owner.vertexIds.indexOf(last.pointId), make);
    } else {
      // The point it goes through: a spot tapped where nothing is (a new point goes there), or the last point picked.
      const spot = [...all].reverse().find((p) => p.kind === "spot");
      const line = side ? endsOf(side) : points.length >= (spot ? 2 : 3) ? points.slice(0, 2) : null;
      const through = spot ? null : side ? points[points.length - 1] : points[2];
      if (!line || (!through && !spot)) {
        const where = spot ? `A new point at ${formatCoords(spot.at)} picked` : null;
        if (side) {
          const whole = content.figures.find((f) => f.id === side.figureId)?.type === "segment";
          return wait(
            `${whole ? "Line" : "Side"} ${endsOf(side).map(nameOf).join("")} picked. Now tap the point the line goes through, or anywhere for a new point.`,
          );
        }
        if (where)
          return wait(
            points.length === 1
              ? `${where}, and ${nameOf(points[0])}. Tap another point to make the line it's ${kind} to.`
              : `${where}. Now tap a side, or two points, for the line it's ${kind} to.`,
          );
        if (points.length === 2)
          return wait(
            `${nameOf(points[0])}${nameOf(points[1])} makes the line. Now tap the point the new line goes through, or anywhere for a new point.`,
          );
        return wait(`${nameOf(points[0])} picked. Tap a side, or another point to make a line with it.`);
      }
      built = spot
        ? constructThroughSpot(content, kind, spot.at, line[0]!, line[1]!, make)
        : constructThrough(content, kind, through!, line[0]!, line[1]!, make);
    }
    setPicks([]);
    if ("error" in built) {
      announce(built.error);
      return;
    }
    save(built.content, built.label);
    setTool("select");
  };

  /** A point or side pressed (or Enter on its grab spot) with Measure or a construction chosen. */
  const pickTarget = (t: Target) => {
    // A line counts as a side (its two points), so a parallel or perpendicular line can be made to it.
    if (t.kind === "body" && content.figures.find((f) => f.id === t.figureId)?.type === "segment") {
      pick({ kind: "side", figureId: t.figureId, index: 0 });
      return;
    }
    if (t.kind === "body" || t.kind === "radius") return;
    pick(t.kind === "vertex" ? { kind: "point", pointId: t.pointId } : t);
  };
  const pick = (next: ToolPick) => {
    const all = [...picks, next];
    if (tool === "measure") measureWith(all);
    else if (isConstruction(tool)) constructWith(tool, all);
  };

  /**
   * A press where there's no point or side, with Measure or a construction:
   * Measure starts again; a parallel or perpendicular line takes it as the spot
   * a new point will go (on a gridline crossing near it, with Snap to grid).
   */
  const pickNothing = (at: Point, loose: boolean) => {
    if (tool === "measure") {
      if (!picks.length) return;
      setPicks([]);
      announce("Started again: nothing picked.");
      return;
    }
    if (tool !== "parallel" && tool !== "perpendicular") return;
    const snapped = tidy(at, null, loose);
    pick({ kind: "spot", at: { x: snapped.x, y: snapped.y } });
  };

  // ------------------------------------------------------------ pointer

  // Listeners outlive the render that made them: they read state, and call
  // these, through here, so a change never starts from the shapes as they were.
  const dragRules: Omit<DragRules, "free"> = {
    whole: snapSides,
    wholeAngles: snapAngles,
    grid: snapGrid,
    edges: snapEdges,
    step,
    capture: wholeReach,
    gridCapture: CAPTURE / (view.unit * scale),
    rightWithin,
  };
  const latest = useRef({
    tool,
    toUnits,
    content,
    drag,
    poly,
    place,
    remove,
    save,
    select,
    selected,
    inBox,
    view,
    saved: { center: geometry.center, unit: geometry.unit },
    size: geometry.size,
    step,
    tidy,
    addCorner,
    onFirstCorner,
    rules: dragRules,
    picking,
    pick: pickTarget,
    pickNothing,
    placeCircle,
    tapLine,
  });
  useEffect(() => {
    latest.current = {
      tool,
      toUnits,
      content,
      drag,
      poly,
      place,
      remove,
      save,
      select,
      selected,
      inBox,
      view,
      saved: { center: geometry.center, unit: geometry.unit },
      size: geometry.size,
      step,
      tidy,
      addCorner,
      onFirstCorner,
      rules: dragRules,
      picking,
      pick: pickTarget,
      pickNothing,
      placeCircle,
      tapLine,
    };
  });

  /**
   * The drag with the pointer at `client`. `loose`: Ctrl (or ⌘) is held, so
   * nothing snaps; pressed or let go mid-drag, it takes effect there and then.
   */
  const dragTo = (now: Drag, client: Client, loose?: boolean, free?: boolean): Drag => {
    const moved = now.moved || Math.hypot(client.x - now.from.x, client.y - now.from.y) > TAP_SLOP;
    const { at, inside } = latest.current.toUnits(client.x, client.y);
    if (now.kind === "new") return { ...now, client, moved, at: inside ? at : null };
    if (now.kind === "box")
      return { ...now, client, moved, boxed: moved ? latest.current.inBox(now.from, client) : [] };
    const held = loose ?? now.loose;
    const freeing = free ?? now.free;
    const base = latest.current.rules;
    const rules = held
      ? { ...base, whole: false, wholeAngles: false, grid: false, edges: false, rightWithin: 0, free: freeing }
      : { ...base, free: freeing };
    const result = moved ? dragged(now.original, now.target, now.start, at, rules) : null;
    return {
      ...now,
      client,
      moved,
      loose: held,
      free: freeing,
      current: result?.content ?? now.original,
      snap: result?.snap ?? null,
      overSidebar: now.target.kind === "body" && overSidebar(client.x, client.y),
    };
  };

  /** Follows a press until it's let go, wherever the pointer goes. */
  const follow = (pointerId: number) => {
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      const now = latest.current.drag;
      if (now) setDrag(dragTo(now, { x: e.clientX, y: e.clientY }, e.ctrlKey || e.metaKey, freeKeys(e)));
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      const last = latest.current.drag;
      setDrag(null);
      if (!last || e.type === "pointercancel") return;
      const now = dragTo(last, { x: e.clientX, y: e.clientY }, e.ctrlKey || e.metaKey, freeKeys(e));
      const { content: all, place: placeNow, remove: removeNow, save: saveNow, select: selectNow } = latest.current;
      if (now.kind === "new") {
        if (now.at) placeNow(now.tool, now.at, false);
        return;
      }
      const before = now.adding ? latest.current.selected.map((f) => f.id) : [];
      if (now.kind === "box" && !now.moved && now.tapSelects) {
        const id = now.tapSelects;
        if (!now.adding) selectNow([id], now.client, false);
        else selectNow(before.includes(id) ? before.filter((b) => b !== id) : [...before, id], now.client, false);
        return;
      }
      if (now.kind === "box") {
        if (!now.moved) return;
        selectNow([...before, ...now.boxed.filter((id) => !before.includes(id))], now.client, false);
        return;
      }
      if (!now.moved) {
        // A tap: its shape's options, beside it. With Shift, it joins what's selected, or leaves it.
        const ids = figuresOf(all, now.target).map((f) => f.id);
        const id = ids[0];
        if (!id) return;
        if (!now.adding) selectNow([id], now.client, false);
        else if (before.includes(id))
          selectNow(
            before.filter((b) => b !== id),
            now.client,
            false,
          );
        else selectNow([...before, id], now.client, false);
        return;
      }
      if (now.overSidebar && now.target.kind === "body") {
        removeNow([now.target.figureId]);
        return;
      }
      if (!sameContent(now.current, all)) saveNow(now.current, movedLabel(now.current, now.target));
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
  };

  // Move and zoom: one finger or the mouse moves the view, two fingers pinch it.
  // The view changes live, and is saved as one undo step once every finger is up.
  const fingers = useRef(new Map<number, Client>());
  const gesture = useRef<{ view: View; mid: Client; spread: number } | null>(null);
  const startGesture = () => {
    const pts = [...fingers.current.values()];
    const mid = { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
    const spread = pts.length > 1 ? Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y) : 0;
    gesture.current = { view: liveViewRef.current ?? latest.current.view, mid, spread };
  };
  const liveViewRef = useRef<View | null>(null);
  const showView = (next: View | null) => {
    liveViewRef.current = next;
    setLiveView(next);
  };
  const commitView = () => {
    const live = liveViewRef.current;
    showView(null);
    if (!live) return;
    const { center, unit } = latest.current.saved;
    if (Math.abs(live.unit - unit) > 1e-9 || Math.hypot(live.center.x - center.x, live.center.y - center.y) > 1e-9)
      actions.setGeometryView(geometry.id, live);
  };
  /** The view with the unit point under `mid` (on screen) at `nowMid`, zoomed to `unit`. */
  const viewAround = (from: View, mid: Client, nowMid: Client, unit: number): View => {
    const box = plot.current?.getBoundingClientRect();
    const size = latest.current.size;
    if (!box?.width) return from;
    const k = box.width / size.width;
    const local = (c: Client) => ({ x: (c.x - box.left) / k, y: (c.y - box.top) / k });
    const held = geoFrame({ size, ...from }).fromBox(local(mid));
    const there = local(nowMid);
    return {
      unit,
      center: { x: held.x - (there.x - size.width / 2) / unit, y: held.y + (there.y - size.height / 2) / unit },
    };
  };

  const panDown = (e: PointerEvent) => {
    e.preventDefault();
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    startGesture();
    if (fingers.current.size > 1) return;
    const move = (ev: PointerEvent) => {
      if (!fingers.current.has(ev.pointerId)) return;
      fingers.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      const g = gesture.current;
      if (!g) return;
      const pts = [...fingers.current.values()];
      const mid = {
        x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
        y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
      };
      const spread = pts.length > 1 ? Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y) : 0;
      const unit = g.spread > 0 && spread > 0 ? clampUnit((g.view.unit * spread) / g.spread) : g.view.unit;
      showView(viewAround(g.view, g.mid, mid, unit));
    };
    const up = (ev: PointerEvent) => {
      if (!fingers.current.delete(ev.pointerId)) return;
      if (fingers.current.size) {
        startGesture();
        return;
      }
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      gesture.current = null;
      commitView();
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
  };

  // Presses on the geometry, seen before anything in it.
  useEffect(() => {
    const el = plot.current;
    if (!el) return;
    const down = (e: PointerEvent) => {
      const { tool: current, toUnits: where, content: all } = latest.current;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (current === "pan") {
        panDown(e);
        return;
      }
      // A measurement written on a shape is a button of its own: pressing it opens its options.
      if (current === "select" && e.target instanceof Element && e.target.closest("[data-label]")) return;
      // Measure and the constructions pick points and sides; nothing moves.
      if (latest.current.picking) {
        e.preventDefault();
        e.stopPropagation();
        const spot =
          e.target instanceof Element
            ? e.target.closest<HTMLElement | SVGElement>("[data-target], [data-figure]")
            : null;
        // A line pressed anywhere along it is the line (for a parallel or perpendicular line to it).
        const picked =
          parseTarget(spot?.dataset.target) ??
          (spot?.dataset.figure ? ({ kind: "body", figureId: spot.dataset.figure } as const) : null);
        if (picked) latest.current.pick(picked);
        else latest.current.pickNothing(where(e.clientX, e.clientY).at, e.ctrlKey || e.metaKey);
        return;
      }
      if (latest.current.drag) return;
      e.preventDefault();
      e.stopPropagation();
      const adding = e.shiftKey;
      if (!adding) setMenu(null);
      const client = { x: e.clientX, y: e.clientY };
      const { at } = where(client.x, client.y);
      if (current === "circle") {
        latest.current.placeCircle(at, false);
        return;
      }
      if (current === "line") {
        latest.current.tapLine(at, e.ctrlKey || e.metaKey);
        return;
      }
      if (isShapeTool(current)) {
        setDrag({ kind: "new", tool: current, pointerId: e.pointerId, at, client, from: client, moved: false });
        follow(e.pointerId);
        return;
      }
      if (current === "polygon") {
        const now = latest.current.poly ?? { corners: [], hover: null, cursor: null };
        const previous = now.corners[now.corners.length - 1] ?? null;
        const snapped = latest.current.tidy(
          at,
          previous,
          e.ctrlKey || e.metaKey,
          now.corners[now.corners.length - 2] ?? null,
        );
        const corner = { x: snapped.x, y: snapped.y };
        latest.current.addCorner({ ...now, cursor: null }, corner, latest.current.onFirstCorner(now, at, false), false);
        return;
      }
      const spot =
        e.target instanceof Element ? e.target.closest<HTMLElement | SVGElement>("[data-target], [data-figure]") : null;
      const target =
        parseTarget(spot?.dataset.target) ??
        (spot?.dataset.figure ? ({ kind: "body", figureId: spot.dataset.figure } as const) : null);
      // Inside a circle: only its edge (the radius) and its center (where it is) are dragged (the owner's
      // request, 2 December 2026). A tap there still selects it; a drag draws a box, as on the empty grid.
      const inside =
        target?.kind === "body" && all.figures.find((f) => f.id === target.figureId)?.type === "circle"
          ? target.figureId
          : undefined;
      if (!target || inside) {
        setDrag({
          kind: "box",
          pointerId: e.pointerId,
          client,
          from: client,
          moved: false,
          adding,
          boxed: [],
          tapSelects: inside,
        });
        follow(e.pointerId);
        return;
      }
      setDrag({
        kind: "move",
        pointerId: e.pointerId,
        target,
        start: at,
        original: all,
        current: all,
        client,
        from: client,
        moved: false,
        overSidebar: false,
        adding,
        loose: e.ctrlKey || e.metaKey,
        free: freeKeys(e),
        snap: null,
      });
      follow(e.pointerId);
    };
    // Where the next corner of a polygon would go, as the pointer moves over the shapes.
    const hover = (e: PointerEvent) => {
      const now = latest.current.poly;
      if (latest.current.tool !== "polygon" || !now || e.pointerType === "touch") return;
      const { at, inside } = latest.current.toUnits(e.clientX, e.clientY);
      const previous = now.corners[now.corners.length - 1] ?? null;
      const snapped = inside
        ? latest.current.tidy(at, previous, e.ctrlKey || e.metaKey, now.corners[now.corners.length - 2] ?? null)
        : null;
      setPoly({ ...now, hover: snapped ? { x: snapped.x, y: snapped.y } : null, cursor: null });
    };
    // Scrolling zooms with Move and zoom, around the pointer; the view is saved once the wheel stops.
    let wheelTimer = 0;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (latest.current.tool !== "pan") return;
      const from = liveViewRef.current ?? latest.current.view;
      const unit = clampUnit(from.unit * Math.exp(-e.deltaY * 0.0015));
      const at = { x: e.clientX, y: e.clientY };
      showView(viewAround(from, at, at, unit));
      window.clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(commitView, 300);
    };
    // A right-click on a shape opens its options (Reset angles, Reset sides…); Ctrl + click is a
    // right-click on a Mac, so never the browser's menu over the shapes.
    const contextMenu = (e: MouseEvent) => {
      const spot =
        e.target instanceof Element ? e.target.closest<HTMLElement | SVGElement>("[data-target], [data-figure]") : null;
      const target =
        parseTarget(spot?.dataset.target) ??
        (spot?.dataset.figure ? ({ kind: "body", figureId: spot.dataset.figure } as const) : null);
      if (!target) {
        if (e.ctrlKey) e.preventDefault();
        return;
      }
      e.preventDefault();
      if (latest.current.tool !== "select" || latest.current.drag) return;
      const ids = figuresOf(latest.current.content, target).map((f) => f.id);
      if (ids[0]) latest.current.select([ids[0]], { x: e.clientX, y: e.clientY }, false);
    };
    el.addEventListener("pointerdown", down, true);
    el.addEventListener("pointermove", hover);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("contextmenu", contextMenu);
    return () => {
      window.clearTimeout(wheelTimer);
      el.removeEventListener("pointerdown", down, true);
      el.removeEventListener("pointermove", hover);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("contextmenu", contextMenu);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reads the latest state through `latest`
  }, []);

  /** A press on a sidebar item: a tap chooses it; a drag brings a shape out onto the geometry. */
  const sidebarPress = useRef<{ tool: GeometryTool; pointerId: number; dragged: boolean } | null>(null);
  const onToolPointerDown = (e: React.PointerEvent, item: GeometryTool) => {
    if (!isShapeTool(item) || (e.pointerType === "mouse" && e.button !== 0)) return;
    const from = { x: e.clientX, y: e.clientY };
    const pointerId = e.pointerId;
    sidebarPress.current = { tool: item, pointerId, dragged: false };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId || sidebarPress.current?.dragged) return;
      if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) <= TAP_SLOP) return;
      sidebarPress.current = { tool: item, pointerId, dragged: true };
      window.removeEventListener("pointermove", move, true);
      setMenu(null);
      setPoly(null);
      const client = { x: ev.clientX, y: ev.clientY };
      const { at, inside } = latest.current.toUnits(client.x, client.y);
      setDrag({ kind: "new", tool: item, pointerId, at: inside ? at : null, client, from, moved: true });
      follow(pointerId);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
  };

  // ------------------------------------------------------------ keyboard

  const ARROWS: Record<string, [-1 | 0 | 1, -1 | 0 | 1]> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, 1],
    ArrowDown: [0, -1],
  };

  const onHandleKey = (e: ReactKeyboardEvent, handle: Handle) => {
    const arrow = ARROWS[e.key];
    const target = handle.target;
    if (arrow) {
      e.preventDefault();
      const count = e.shiftKey ? 5 : 1;
      let next: GeoContent;
      if (target.kind === "radius") {
        const circle = content.figures.find((f) => f.id === target.figureId);
        if (circle?.type !== "circle") return;
        // Right or up: longer; left or down: shorter, to the next gridline (the next whole number, with whole sides).
        const way = arrow[0] + arrow[1] > 0 ? 1 : -1;
        const by = snapSides ? Math.max(1, Math.round(step)) : step;
        const r = Math.max(by, nudgedValue(circle.radius, way, by, count));
        next = setRadius(content, circle.id, r);
        save(next, movedLabel(next, target), `geo:${geometry.id}:${targetKey(target)}`);
        return;
      }
      if (target.kind === "vertex") {
        const p = byId.get(target.pointId);
        if (!p) return;
        const d = nudgeOffset(p, arrow[0], arrow[1], step, count);
        let to = { x: p.x + d.x, y: p.y + d.y };
        // A kept shape's corner moves the others to keep it (Ctrl + Alt frees it).
        const loose = e.ctrlKey || e.metaKey;
        const kept = freeKeys(e)
          ? null
          : dragKeptCorner(content, p.id, to, {
              whole: snapSides && !loose,
              capture: step / 2,
              precision: step / 100,
            });
        if (kept) {
          save(kept.content, movedLabel(kept.content, target), `geo:${geometry.id}:${targetKey(target)}`);
          return;
        }
        // With Integer sides or angles (not while Ctrl is held), a place within half a gridline that makes
        // its sides or its angle whole wins.
        if ((snapSides || snapAngles) && !loose) {
          const snap = snapVertex(content, p.id, to, {
            whole: snapSides,
            wholeAngles: snapAngles,
            capture: step / 2,
            step,
            rightWithin: 0,
            precision: step / 100,
          });
          to = { x: snap.x, y: snap.y };
        }
        next = movePoints(content, new Map([[p.id, to]]));
      } else {
        const figure = content.figures.find((f) => f.id === target.figureId);
        if (!figure) return;
        if (followsOthers(content, figure)) {
          announce(`${figureName(figure, byId)} follows the points it's made from: move those instead.`);
          return;
        }
        let ids: readonly string[] =
          target.kind === "side" ? (sideEnds(figure, target.index) ?? []) : pointsOfFigures(content, [figure.id]);
        // The first corner goes to the next gridline; the rest move with it.
        const first = byId.get(ids[0] ?? "");
        if (!first) return;
        let d = nudgeOffset(first, arrow[0], arrow[1], step, count);
        // A kept shape's side: a rectangle's slides only straight out or in; most kept shapes move whole.
        const slide = target.kind === "side" && !freeKeys(e) ? keptSideSlide(content, figure, target.index, d) : null;
        if (slide) {
          ids = slide.ids;
          d = { x: clean(slide.d.x), y: clean(slide.d.y) };
        }
        next = shiftPoints(content, ids, d.x, d.y);
      }
      save(next, movedLabel(next, target), `geo:${geometry.id}:${targetKey(target)}`);
      return;
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      e.stopPropagation();
      remove(
        figuresOf(content, target)
          .map((f) => f.id)
          .slice(0, 1),
      );
      requestAnimationFrame(() => sidebar.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus());
    }
  };

  /**
   * Arrow keys and Enter on the geometry itself: the keyboard's polygon, moving
   * the view, or a shape in the middle. True when the key was used.
   */
  const onPlotKey = (e: KeyboardEvent): boolean => {
    const arrow = ARROWS[e.key];
    if (tool === "polygon" && poly) {
      const cursor = poly.cursor ?? {
        x: Math.round(view.center.x / step) * step,
        y: Math.round(view.center.y / step) * step,
      };
      if (arrow) {
        e.preventDefault();
        const count = e.shiftKey ? 5 : 1;
        const next = {
          x: nudgedValue(cursor.x, arrow[0], step, count),
          y: nudgedValue(cursor.y, arrow[1], step, count),
        };
        setPoly({ ...poly, cursor: next, hover: null });
        const closing = onFirstCorner(poly, next, true);
        announce(`${formatCoords(next)}${closing ? `, on corner ${nextPointNames(content.geoPoints, 1)[0]}` : ""}`);
        return true;
      }
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (!poly.cursor) {
          // Enter with a polygon drawn by pointer closes it.
          if (poly.corners.length >= POLYGON_MIN) finishPolygon(poly.corners, true);
          else setPoly({ ...poly, cursor });
          return true;
        }
        addCorner(poly, cursor, onFirstCorner(poly, cursor, true), true);
        return true;
      }
    }
    if (tool === "pan" && (arrow || e.key === "+" || e.key === "=" || e.key === "-")) {
      e.preventDefault();
      const from = view;
      const next: View = arrow
        ? {
            unit: from.unit,
            center: {
              x: from.center.x + (arrow[0] * span.width) / 10,
              y: from.center.y + (arrow[1] * span.height) / 10,
            },
          }
        : { center: from.center, unit: clampUnit(from.unit * (e.key === "-" ? 1 / 1.25 : 1.25)) };
      actions.setGeometryView(geometry.id, next, undefined, `geo-view:${geometry.id}`);
      return true;
    }
    if (e.key === "Enter" && tool === "circle") {
      e.preventDefault();
      placeCircle(middle(), true);
      return true;
    }
    if (e.key === "Enter" && tool === "line") {
      e.preventDefault();
      placeMiddleLine();
      return true;
    }
    if (e.key === "Enter" && isShapeTool(tool)) {
      e.preventDefault();
      place(tool, middle(), true);
      return true;
    }
    return false;
  };

  const closeLabelEdit = () => {
    const open = labelEdit;
    setLabelEdit(null);
    if (open?.byKeyboard) setFocusRequest(open.key);
  };

  const closeCrossEdit = () => {
    const open = crossEdit;
    setCrossEdit(null);
    if (open?.byKeyboard) setFocusRequest(`cross:${open.spot.key}`);
  };

  /** What an angle or length where lines cross shows (null: only its +), said as one undo step. */
  const markCrossing = (spot: CrossingSpot, mark: CrossingMark | null, label: string) => {
    actions.setCrossingMark(geometry.id, spot.key, mark, label);
  };

  /** A measurement's options, beside it. */
  const openLabel = (spot: LabelSpot, el: HTMLElement, byKeyboard: boolean) => {
    setMenu(null);
    setCrossEdit(null);
    const box = el.getBoundingClientRect();
    setLabelEdit({
      key: spot.key,
      figureId: spot.figure.id,
      which: spot.which,
      index: spot.index,
      anchor: { left: box.left, top: box.top, right: box.right, bottom: box.bottom },
      byKeyboard,
    });
  };

  /** One measurement hidden (a puzzle), text written in its place, or (null) back to its value. */
  const relabel = (
    figureId: string,
    which: "side" | "angle",
    index: number,
    override: Parameters<typeof setLabel>[4],
  ) => {
    const figure = content.figures.find((f) => f.id === figureId);
    if (!figure) return;
    const what = measureName(content, figure, which, index);
    const said = !override
      ? `Showed ${what}`
      : "hidden" in override
        ? `Hid ${what}`
        : `Wrote ${override.text} for ${what}`;
    save(setLabel(content, figureId, which, index, override), said);
  };

  /** The angle bisectors among these shapes (rays whose direction halves a corner's angle). */
  const bisectorsIn = (figures: readonly Figure[]) =>
    figures.filter((f) => f.type === "segment" && byId.get(f.bId)?.rule?.kind === "bisector");

  /** An angle bisector's two halves marked (each with its arc and degrees), or taken off. */
  const showHalves = (figures: readonly Figure[], on: boolean): string | null => {
    const chosen = bisectorsIn(figures);
    if (!chosen.length) return null;
    const ids = new Set(chosen.map((f) => f.id));
    const next = {
      ...content,
      figures: content.figures.map((f) => {
        if (!ids.has(f.id) || f.type !== "segment") return f;
        const { halves: _old, ...rest } = f;
        return on ? { ...rest, halves: true } : rest;
      }),
    };
    const label = `${on ? "Showed" : "Took off"} the two halves of the angle split by ${groupName(chosen, byId)}`;
    if (!sameContent(next, content)) save(next, label);
    return label;
  };

  /** One angle's arcs (or one side's tick marks) chosen by hand: how many (0: none), or null: automatic. */
  const markByHand = (
    figureId: string,
    which: "side" | "angle",
    index: number,
    count: number | null,
  ): string | null => {
    const figure = content.figures.find((f) => f.id === figureId);
    if (!figure) return null;
    const label = handMarkLabel(content, figure, which, index, count);
    const next = setHandMark(content, figureId, which, index, count);
    if (sameContent(next, content)) return label;
    save(next, label);
    return label;
  };

  /**
   * The side lengths (or angles) of what's selected, or of every shape if
   * nothing is, written on them or taken off, as one undo step.
   */
  const toggleMarks = (kind: "lengths" | "angles") => {
    const targets = (selected.length ? selected : content.figures).filter((f) => f.type === "polygon");
    if (!targets.length) {
      announce("There are no shapes yet");
      return;
    }
    const on = targets.every((f) => marksOf(f)[kind] !== "none");
    const change = { [kind]: on ? "none" : "all" } as const;
    save(
      setMarks(
        content,
        targets.map((f) => f.id),
        change,
      ),
      marksLabel(targets, byId, change),
    );
  };

  const closeMenu = () => {
    const open = menu;
    setMenu(null);
    if (open?.byKeyboard && open.ids[0]) setFocusRequest(`body:${open.ids[0]}`);
  };

  // Tool keys, Enter and Backspace for a polygon, Delete for what's selected, Ctrl + A,
  // and Escape: stops a polygon or a drag, closes the options, puts the tool back to Select, then leaves.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target instanceof HTMLElement ? e.target : null;
      const typing = Boolean(target?.closest("input, textarea, select, math-field, [contenteditable=true]"));
      // Escape in one of the shape bar's open menus, or in its Exact… panel, closes just that.
      if (
        e.key === "Escape" &&
        target?.closest('[data-testid="figure-menu"] [role="menu"], [data-testid="figure-exact-panel"]')
      )
        return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (latest.current.drag) setDrag(null);
        else if (poly && (poly.corners.length || poly.cursor)) {
          setPoly(null);
          setTool("select");
          announce("Stopped drawing the polygon");
        } else if (lineStart) {
          setLineStart(null);
          announce("Took back the line's first point");
        } else if (labelEdit) closeLabelEdit();
        else if (crossEdit) closeCrossEdit();
        else if (chips) closeChips();
        else if (more) closeMore();
        else if (picks.length) {
          setPicks([]);
          announce("Started again: nothing picked.");
        } else if (menu) closeMenu();
        else if (latest.current.tool !== "select") chooseTool("select", false);
        else onClose();
        return;
      }
      if (target === plot.current && !e.ctrlKey && !e.metaKey && !e.altKey && onPlotKey(e)) {
        e.stopPropagation();
        return;
      }
      // A polygon drawn with the pointer: Enter closes it, Backspace takes back its last corner.
      if (poly && !typing) {
        if (e.key === "Backspace" && poly.corners.length) {
          e.preventDefault();
          e.stopPropagation();
          setPoly({ ...poly, corners: poly.corners.slice(0, -1) });
          announce(`Took back the last corner. ${poly.corners.length - 1} corners.`);
          return;
        }
        if (e.key === "Enter" && !poly.cursor && target !== plot.current && poly.corners.length >= POLYGON_MIN) {
          e.preventDefault();
          finishPolygon(poly.corners, false);
          return;
        }
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selected.length && !typing && !latest.current.drag) {
        e.preventDefault();
        e.stopPropagation();
        const byKeyboard = menu?.byKeyboard;
        remove(selected.map((f) => f.id));
        requestAnimationFrame(() =>
          (byKeyboard ? sidebar.current?.querySelector<HTMLElement>("[aria-pressed=true]") : plot.current)?.focus(),
        );
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "a" && !typing) {
        e.preventDefault();
        e.stopPropagation();
        const everything = latest.current.content.figures.map((f) => f.id);
        if (!everything.length) {
          announce("There are no shapes yet");
          return;
        }
        setTool("select");
        setPoly(null);
        const box = plot.current?.getBoundingClientRect();
        select(everything, box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: 0, y: 0 }, true);
        return;
      }
      // Letter keys work wherever the focus is (a shape's options, a list of choices…), except where
      // something is being typed: tapping a shape focuses its options, and S or M must still work then.
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || takesText(target) || !letters) return;
      if (e.key.toLowerCase() === "l" || e.key.toLowerCase() === "a") {
        e.preventDefault();
        e.stopPropagation();
        toggleMarks(e.key.toLowerCase() === "l" ? "lengths" : "angles");
        return;
      }
      // R: Reset angles, E: Reset sides (equal sides), W: Snap to whole sides, 6: More shapes.
      const tidyKey = { r: () => reset("angles"), e: () => reset("sides"), w: () => snapWhole() }[e.key.toLowerCase()];
      if (tidyKey) {
        e.preventDefault();
        e.stopPropagation();
        tidyKey();
        return;
      }
      if (e.key === "6" || e.key === "8") {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "6") openMore(true);
        else setConstructSignal((n) => n + 1);
        return;
      }
      if (e.key.toLowerCase() === "c") {
        e.preventDefault();
        e.stopPropagation();
        actions.setShowCoordinates(geometry.id, !geometry.showCoordinates);
        return;
      }
      const item = [...GEOMETRY_TOOLS, CIRCLE_TOOL, LINE_TOOL, MEASURE_TOOL].find((t) => t.key === e.key.toUpperCase());
      if (!item) return;
      e.preventDefault();
      e.stopPropagation();
      chooseTool(item.tool, false);
      plot.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  });

  // Ctrl (or ⌘) held turns snapping off: the switches say so, and a drag under way changes there and then.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Control" && e.key !== "Meta" && e.key !== "Alt") return;
      const held = e.ctrlKey || e.metaKey;
      setCtrl(held);
      const now = latest.current.drag;
      if (now?.kind === "move" && (now.loose !== held || now.free !== freeKeys(e)))
        setDrag(dragTo(now, now.client, held, freeKeys(e)));
    };
    const onBlur = () => setCtrl(false);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
      window.removeEventListener("blur", onBlur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reads the latest state through `latest`
  }, []);

  // A reset shape moves to its new shape over a moment, eased (never with reduced motion: see animateFrom).
  const tweenFrom = tween?.from;
  useEffect(() => {
    if (!tweenFrom) return;
    let start: number | null = null;
    let frame = 0;
    const tick = (now: number) => {
      start ??= now;
      const progress = Math.min(1, (now - start) / TWEEN_MS);
      if (progress >= 1) {
        setTween(null);
        return;
      }
      setTween((old) => (old && old.from === tweenFrom ? { ...old, progress } : old));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [tweenFrom]);

  // Starts on Select, and gives focus back where it was when it closes.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    sidebar.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus();
    announce(
      `Geometry mode for ${name}. Drag a shape from the sidebar onto the grid, or tap one and then tap where it goes. Press Escape when you're done.`,
    );
    return () => {
      if (before?.isConnected) before.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it opens
  }, []);

  // A shape placed from the keyboard is focused, ready for the arrow keys.
  useLayoutEffect(() => {
    if (!focusRequest) return;
    const key = CSS.escape(focusRequest);
    const spot = plot.current?.querySelector<HTMLElement>(`[data-handle][data-target="${key}"], [data-label="${key}"]`);
    if (spot) {
      spot.focus();
      setFocusRequest(null);
    }
  }, [focusRequest, geometry]);

  // What the selected shapes can be turned about and flipped across.
  const visiblePoints = content.geoPoints.filter((p) => !isGuide(p));
  const selectionMiddle = (() => {
    const pts = pointsOfFigures(
      content,
      selected.map((f) => f.id),
    )
      .map((id) => byId.get(id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p) && !isGuide(p));
    return pts.length ? boxCenter(pts) : view.center;
  })();
  const lineChoices: LineChoice[] = [
    {
      key: "vertical",
      name: "a line up and down through its middle",
      a: selectionMiddle,
      b: { x: selectionMiddle.x, y: selectionMiddle.y + 1 },
    },
    {
      key: "horizontal",
      name: "a line across through its middle",
      a: selectionMiddle,
      b: { x: selectionMiddle.x + 1, y: selectionMiddle.y },
    },
    { key: "x-axis", name: "the x-axis", a: { x: 0, y: 0 }, b: { x: 1, y: 0 } },
    { key: "y-axis", name: "the y-axis", a: { x: 0, y: 0 }, b: { x: 0, y: 1 } },
    ...content.figures.flatMap((f): LineChoice[] => {
      const corners = figurePoints(f, byId);
      if (f.type === "segment" && corners.length === 2)
        return [{ key: f.id, name: figureName(f, byId), a: corners[0]!, b: corners[1]!, ids: [f.aId, f.bId] }];
      if (f.type !== "polygon") return [];
      return corners.map((p, i) => {
        const q = corners[(i + 1) % corners.length]!;
        return {
          key: `${f.id}:${i}`,
          name: `side ${p.name}${q.name} of ${figureName(f, byId)}`,
          a: p,
          b: q,
          ids: [p.id, q.id] as const,
        };
      });
    }),
  ];
  /** Shapes turned, flipped or slid: copies of them, selected afterwards, or the shapes themselves. */
  const transform = (t: Transform, copy: boolean, chosen: readonly Figure[] = selected) => {
    if (!chosen.length) return null;
    const out = transformFigures(
      content,
      chosen.map((f) => f.id),
      t,
      copy,
      newId,
    );
    if (!copy) animateFrom(content);
    // A dilation changes their size, so the view zooms with it; a copy turned, flipped or slid is kept in view.
    saveResized(out.content, out.label, t.kind === "dilate" ? "proportional" : "contain");
    if (copy && menu) setMenu({ ...menu, ids: out.ids });
    return out.label;
  };
  /** One of a triangle's extras (a center, its medians…) drawn on it, or taken off if it has it. */
  const toggleExtra = (figure: Figure, extra: TriangleExtra): string => {
    const off = removeTriangleExtra(content, figure.id, extra);
    if (off) {
      save(off.content, off.label);
      return off.label;
    }
    const built = addTriangleExtra(content, figure.id, extra, {
      style: nextFigureStyle(content.figures.length),
      newId,
    });
    if ("error" in built) {
      announce(built.error);
      return built.error;
    }
    save(built.content, built.label);
    return built.label;
  };

  /** Exact…, the side panel, is open for what is selected. */
  const exactShown = exactOpen && Boolean(menu) && selected.length > 0;
  /** What Exact… holds, in order; the parts that don't fit what is selected are left out. */
  const exactSections = (
    <>
      {selected.some((f) => f.type === "polygon" || f.type === "circle") ? (
        <MeasuresSection
          onRadius={(figureId, r) => {
            const next = setRadius(content, figureId, r);
            saveResized(next, movedLabel(next, { kind: "radius", figureId }));
          }}
          selected={selected}
          byId={byId}
          unit={geometry.lengthUnit}
        />
      ) : null}
      {selected.every((f) => f.type === "polygon") ? (
        <ScaleSection onScale={(typed) => scaleBy(typed, selected)} />
      ) : null}
      {/* A point on its own isn't turned, flipped or slid: it's moved, or follows what it's made from. */}
      {selected.some((f) => f.type !== "point") ? (
        <TransformSection
          points={visiblePoints}
          lines={lineChoices}
          middle={selectionMiddle}
          onTransform={(t, copy) => void transform(t, copy)}
        />
      ) : null}
      {selected.length === 1 ? (
        <CornersSection
          figure={selected[0]!}
          byId={byId}
          describe={(id) => describeVertex(content, id)}
          onMove={(pointId, to) => actions.moveGeoPoint(geometry.id, pointId, to)}
        />
      ) : null}
      {selected.length === 1 && selected[0]!.type === "polygon" ? (
        <HandMarksSection
          figure={selected[0]!}
          byId={byId}
          onChange={(which, index, count) => void markByHand(selected[0]!.id, which, index, count)}
        />
      ) : null}
      {selected.length === 2 ? (
        <CompareSection sentence={compareFigures(selected[0]!, selected[1]!, byId).sentence} />
      ) : null}
    </>
  );

  // ------------------------------------------------------------ reading and voice

  const readText = () =>
    selected.length
      ? selected.map((f) => describeFigure(f, byId)).join(". ")
      : `${name}. ${describeGeometry(geometry)}.`;

  const voice = useRef<ModeCommands>(() => null);
  const runVoice: ModeCommands = (alternatives) => {
    const resolved = geometryCommand(alternatives);
    if (!resolved) return null;
    const { heard } = resolved;
    if (resolved.kind === "error") return { ok: false, message: resolved.message, heard };
    const said = (message: string) => ({ ok: true as const, message, announce: false, heard });
    const command = resolved.command;
    switch (command.kind) {
      case "done":
        onClose();
        return { ...said(`Closed Geometry mode for ${name}`), announce: true };
      case "undo":
        return actions.undo() ? said("Undid the last change") : { ok: false, message: "Nothing to undo", heard };
      case "redo":
        return actions.redo() ? said("Redid the last change") : { ok: false, message: "Nothing to redo", heard };
      case "read":
        if (!read.supported) return { ok: false, message: "This browser can't read aloud.", heard };
        read.read(readText());
        return said("Reading the shapes");
      case "stop":
        read.stop();
        return said("Stopped");
      case "tool":
        if (command.tool === "polygon") {
          startKeyboardPolygon();
          return said("Polygon tool");
        }
        chooseTool(command.tool, false);
        return said(
          command.tool === "pan" ? "Move and zoom tool" : command.tool === "measure" ? "Measure tool" : "Select tool",
        );
      case "shape": {
        const corners = shapeCorners(command.shape, middle(), span, step);
        const marks = measureNew === "none" ? undefined : ALL_MEASUREMENTS;
        const added = addPolygon(content, corners, nextFigureStyle(content.figures.length), newId, marks);
        const label = addedLabel(added.figure, added.content, name);
        save(added.content, label);
        return said(label);
      }
      case "sideLength":
      case "angle": {
        // The side by its two corners' letters (either way round), or the corner by its letter.
        const which = command.kind === "sideLength" ? "side" : "angle";
        let found: { figure: Figure; index: number } | null = null;
        for (const f of content.figures) {
          if (f.type !== "polygon") continue;
          const names = figurePoints(f, byId).map((p) => p.name);
          const index = names.findIndex((n, i) => {
            if (command.kind === "angle") return n === command.corner;
            const next = names[(i + 1) % names.length]!;
            return `${n}${next}` === command.side || `${next}${n}` === command.side;
          });
          if (index >= 0) {
            found = { figure: f, index };
            break;
          }
        }
        if (!found) {
          const message =
            command.kind === "angle"
              ? `There's no corner ${command.corner}. Say an angle by its corner's letter, like “set angle B to 90 degrees”.`
              : `There's no side ${command.side}. Say a side by its two corners, like “make side AB 5”.`;
          return { ok: false, message, heard };
        }
        const solved =
          command.kind === "angle"
            ? setAngle(content, found.figure.id, found.index, command.value)
            : setSideLength(content, found.figure.id, found.index, command.value);
        if ("error" in solved) return { ok: false, message: solved.error, heard };
        const what = measureName(content, found.figure, which, found.index);
        const label = `Made ${what} ${formatMeasure(command.value)}${which === "side" ? " long" : " degrees"}`;
        saveResized(solved.content, label);
        return said(label);
      }
      case "marks": {
        const targets = (selected.length ? selected : content.figures).filter((f) => f.type === "polygon");
        if (!targets.length) return { ok: false, message: "There are no shapes yet.", heard };
        const change = { [command.what]: command.on ? "all" : "none" } as const;
        save(
          setMarks(
            content,
            targets.map((f) => f.id),
            change,
          ),
          marksLabel(targets, byId, change),
        );
        return said(marksLabel(targets, byId, change));
      }
      case "preset": {
        const placed = placePreset(command.id, false, command.values);
        return "error" in placed ? { ok: false, message: placed.error, heard } : said(placed.label);
      }
      case "reset": {
        const message = reset(command.what);
        return message
          ? said(message)
          : { ok: false, message: "Select a shape first, then say “reset the angles”.", heard };
      }
      case "wholeSnap": {
        const message = snapWhole();
        return message ? said(message) : { ok: false, message: "Select a shape first.", heard };
      }
      case "free": {
        const message = freeShapes();
        return message ? said(message) : { ok: false, message: "Select a shape first.", heard };
      }
      case "scale": {
        const problem = scaleBy(String(command.factor));
        return problem ? { ok: false, message: problem, heard } : said(`Scaled by ${formatMeasure(command.factor)}`);
      }
      case "more":
        openMore(false);
        return said("More shapes");
      case "construct":
      case "through":
      case "measure": {
        // Points by their letters.
        const letters = command.kind === "through" ? [command.through, ...command.line] : command.points;
        const ids: string[] = [];
        for (const letter of letters) {
          const p = content.geoPoints.find((g) => g.name === letter && !isGuide(g));
          if (!p) return { ok: false, message: `There's no point ${letter}.`, heard };
          ids.push(p.id);
        }
        if (command.kind === "measure") {
          const points = ids.map((id) => byId.get(id)!);
          return said(measureReading(points, geometry.lengthUnit));
        }
        const make = { style: nextFigureStyle(content.figures.length), newId };
        let built: Built;
        if (command.kind === "through")
          built = constructThrough(content, command.what, ids[0]!, ids[1]!, ids[2]!, make);
        else if (command.what === "angleBisector") {
          const owner = content.figures.find((f) => f.type === "polygon" && f.vertexIds.includes(ids[0]!));
          if (owner?.type !== "polygon")
            return { ok: false, message: `${letters[0]} isn't a corner of a shape.`, heard };
          built = constructAngleBisector(content, owner.id, owner.vertexIds.indexOf(ids[0]!), make);
        } else if (ids.length < 2) return { ok: false, message: "Say two points, like “the midpoint of AB”.", heard };
        else
          built =
            command.what === "midpoint"
              ? constructMidpoint(content, ids[0]!, ids[1]!, make)
              : constructPerpendicularBisector(content, ids[0]!, ids[1]!, make);
        if ("error" in built) return { ok: false, message: built.error, heard };
        save(built.content, built.label);
        return said(built.label);
      }
      case "rotate":
      case "reflect":
      case "translate": {
        const chosen = polygonsToTidy() ?? [];
        const targets = selected.length ? selected : chosen;
        if (!targets.length) return { ok: false, message: "Select a shape first.", heard };
        const ids = targets.map((f) => f.id);
        const pts = pointsOfFigures(content, ids)
          .map((id) => byId.get(id)!)
          .filter((p) => !isGuide(p));
        const mid = boxCenter(pts);
        let t: Transform;
        if (command.kind === "rotate")
          t = { kind: "rotate", degrees: command.degrees, about: mid, aboutName: "its middle" };
        else if (command.kind === "translate") t = { kind: "translate", dx: command.dx, dy: command.dy };
        else if (typeof command.across === "string") {
          const line = lineChoices.find((l) => l.key === command.across)!;
          const fixed =
            command.across === "vertical"
              ? { a: mid, b: { x: mid.x, y: mid.y + 1 } }
              : command.across === "horizontal"
                ? { a: mid, b: { x: mid.x + 1, y: mid.y } }
                : { a: line.a, b: line.b };
          t = { kind: "reflect", ...fixed, acrossName: line.name };
        } else {
          const [a, b] = command.across.side;
          const found = lineChoices.find((l) => {
            const names = l.ids?.map((id) => byId.get(id)?.name);
            return names !== undefined && ((names[0] === a && names[1] === b) || (names[0] === b && names[1] === a));
          });
          if (!found) return { ok: false, message: `There's no side or line ${a}${b}.`, heard };
          t = { kind: "reflect", a: found.a, b: found.b, acrossName: found.name };
        }
        const label = transform(t, true, targets);
        return label ? said(label) : { ok: false, message: "Select a shape first.", heard };
      }
      case "circle":
        return said(placeCircle(middle(), false, command.radius));
      case "radius": {
        const circles = (selected.length ? selected : content.figures).filter((f) => f.type === "circle");
        if (circles.length !== 1)
          return { ok: false, message: circles.length ? "Select one circle first." : "There's no circle.", heard };
        const next = setRadius(content, circles[0]!.id, command.value);
        const label = movedLabel(next, { kind: "radius", figureId: circles[0]!.id });
        saveResized(next, label);
        return said(label);
      }
      case "extra": {
        const triangles = (selected.length ? selected : content.figures).filter(
          (f) => f.type === "polygon" && f.vertexIds.length === 3,
        );
        if (triangles.length !== 1)
          return {
            ok: false,
            message: triangles.length ? "Select one triangle first." : "There's no triangle to draw that on.",
            heard,
          };
        const has = extraFigures(content, triangles[0]!.id, command.extra).length > 0;
        if (has === command.on)
          return said(
            `${figureName(triangles[0]!, byId)} ${command.on ? "already has" : "hasn't got"} its ${command.extra}`,
          );
        return said(toggleExtra(triangles[0]!, command.extra));
      }
      case "dilate": {
        const targets = selected.length ? selected : (polygonsToTidy() ?? []);
        if (!targets.length) return { ok: false, message: "Select a shape first.", heard };
        if (command.factor <= 0 || command.factor > 100)
          return { ok: false, message: "Dilate by something between 0 and 100.", heard };
        const point = command.from ? content.geoPoints.find((g) => g.name === command.from && !isGuide(g)) : undefined;
        if (command.from && !point) return { ok: false, message: `There's no point ${command.from}.`, heard };
        const pts = pointsOfFigures(
          content,
          targets.map((f) => f.id),
        )
          .map((id) => byId.get(id)!)
          .filter((p) => !isGuide(p));
        const label = transform(
          {
            kind: "dilate",
            factor: command.factor,
            center: point ?? boxCenter(pts),
            centerName: point ? `point ${point.name}` : "its middle",
          },
          true,
          targets,
        );
        return label ? said(label) : { ok: false, message: "Select a shape first.", heard };
      }
      case "compare": {
        const pair = selected.length === 2 ? selected : content.figures.length === 2 ? content.figures : [];
        if (pair.length !== 2)
          return { ok: false, message: "Select two shapes to compare (Shift and tap the second).", heard };
        return said(`${compareFigures(pair[0]!, pair[1]!, byId).sentence}.`);
      }
      case "color": {
        const color = colorByName(command.name);
        if (!color)
          return {
            ok: false,
            message: `I don't know the color “${command.name}”. Try ${SPOKEN_COLOR_EXAMPLES}.`,
            heard,
          };
        // The selected shapes, or all of them when none is selected (the same as the Color choices).
        const targets = selected.length ? selected : content.figures;
        if (!targets.length) return { ok: false, message: "There's no shape to color yet.", heard };
        if (targets.every((f) => f.style.color.toLowerCase() === color.value.toLowerCase()))
          return said(`Already ${color.name}`);
        const change = { color: color.value };
        const ids = targets.map((f) => f.id);
        save(restyleFigures(content, ids, change), restyledLabel(targets, byId, change));
        return said(restyledLabel(targets, byId, change));
      }
      case "coordinates":
        if (!actions.setShowCoordinates(geometry.id, command.on))
          return said(`Coordinates are already ${command.on ? "shown" : "hidden"}`);
        return said(command.on ? "Showed the coordinates" : "Hid the coordinates");
      case "units":
        if (!actions.setLengthUnit(geometry.id, command.unit))
          return said(
            command.unit ? `Lengths are already in ${UNIT_WORDS[command.unit]}` : "There are no units already",
          );
        return said(command.unit ? `Lengths in ${UNIT_WORDS[command.unit]}` : "No units");
      case "wholeSides":
        if (!actions.setSnapping(geometry.id, "sides", command.on))
          return said(`Integer sides is already ${command.on ? "on" : "off"}`);
        return said(`Integer sides ${command.on ? "on" : "off"}`);
      case "halves": {
        const from = selected.length ? selected : content.figures;
        const chosen = bisectorsIn(from);
        if (!chosen.length)
          return {
            ok: false,
            message: "There's no angle bisector to split. Say “bisect angle B” to make one.",
            heard,
          };
        if (chosen.length > 1 && !selected.length)
          return { ok: false, message: "Select the bisector first: there's more than one.", heard };
        return said(showHalves(chosen, command.on) ?? "");
      }
      case "snapping": {
        const name = { grid: "Snap to grid", sides: "Integer sides", angles: "Integer angles" }[command.which];
        if (!actions.setSnapping(geometry.id, command.which, command.on))
          return said(`${name} is already ${command.on ? "on" : "off"}`);
        return said(`${name} ${command.on ? "on" : "off"}`);
      }
      case "textSize": {
        const now = geometryTextSize(geometry);
        const sizes = GEOMETRY_TEXT_SIZES.map((c) => c.value as number);
        const size =
          command.size === "bigger"
            ? sizes.find((v) => v > now)
            : command.size === "smaller"
              ? [...sizes].reverse().find((v) => v < now)
              : command.size;
        const label = (v: number) => GEOMETRY_TEXT_SIZES.find((c) => c.value === v)?.label ?? String(v);
        if (size === undefined)
          return {
            ok: false,
            message: `The text is already as ${command.size === "bigger" ? "big" : "small"} as it goes.`,
            heard,
          };
        if (!actions.setGeometryTextSize(geometry.id, size)) return said(`The text size is already ${label(size)}`);
        rememberTextSize("geometry", size);
        return said(`Text size: ${label(size)}`);
      }
      case "handMark": {
        // The angle by its corner's letter, or the side by its two corners' letters (either way round).
        for (const f of content.figures) {
          if (f.type !== "polygon") continue;
          const names = figurePoints(f, byId).map((p) => p.name);
          const index = names.findIndex((n, i) => {
            if (command.which === "angle") return n === command.name;
            const next = names[(i + 1) % names.length]!;
            return `${n}${next}` === command.name || `${next}${n}` === command.name;
          });
          if (index >= 0) return said(markByHand(f.id, command.which, index, command.count) ?? "");
        }
        return {
          ok: false,
          message:
            command.which === "angle"
              ? `There's no corner ${command.name}. Say an angle by its corner's letter, like “mark angle B with 2 arcs”.`
              : `There's no side ${command.name}. Say a side by its two corners, like “put 1 tick on side AB”.`,
          heard,
        };
      }
    }
  };
  useEffect(() => {
    voice.current = runVoice;
  });
  useEffect(() => {
    setModeCommands((alternatives) => voice.current(alternatives));
    return () => setModeCommands(null);
  }, []);

  // ------------------------------------------------------------ drawing

  const newcomer =
    drag?.kind === "new" && drag.at
      ? (() => {
          let n = 0;
          return addPolygon(
            content,
            shapeCorners(drag.tool, drag.at, span, step),
            nextFigureStyle(content.figures.length),
            () => `new-shape-${n++}`,
          );
        })()
      : null;
  const draft: GeoContent =
    drag?.kind === "move" && drag.moved
      ? drag.current
      : newcomer
        ? newcomer.content
        : tween
          ? (() => {
              const t = eased(tween.progress);
              return {
                ...content,
                geoPoints: content.geoPoints.map((p) => {
                  const from = tween.from.get(p.id);
                  return from ? { ...p, x: from.x + (p.x - from.x) * t, y: from.y + (p.y - from.y) * t } : p;
                }),
              };
            })()
          : content;
  /** How much bigger than usual the letters and measurements are written. */
  const textScale = geometryTextSize(geometry) / DEFAULT_GEOMETRY_TEXT_SIZE;
  /**
   * A measurement's button, in drawing units: 28 pixels tall (over WCAG's 24) at the usual text size,
   * taller with bigger text, and as wide as what's written.
   */
  const sizeOf = (b: { width: number; height: number }) => ({ w: b.width, h: b.height });
  const labelBox = (text: string) => {
    const height = (28 / scale) * Math.max(1, textScale);
    return { height, width: Math.max(height, text.length * 10 * textScale + 12) };
  };
  /**
   * Each shape's own grab spot (for the keyboard: the shape takes the pointer
   * anywhere inside it) goes at its middle, or if a measurement or another grab
   * spot is there, the first place toward a corner or a side that's clear.
   */
  const clearBodies = (list: Handle[], labels: readonly Pick<LabelSpot, "at" | "text">[]): Handle[] => {
    const size = HANDLE / scale;
    const boxes = [
      ...labels.map((l) => {
        const { width: w, height: h } = labelBox(l.text);
        return { x: l.at.x, y: l.at.y, w, h };
      }),
      ...list.filter((h) => h.target.kind !== "body").map((h) => ({ ...frame.toBox(h.at), w: size, h: size })),
    ];
    const clear = (p: { x: number; y: number }) =>
      boxes.every((b) => Math.abs(p.x - b.x) * 2 >= b.w + size || Math.abs(p.y - b.y) * 2 >= b.h + size);
    return list.map((h) => {
      if (h.target.kind !== "body") return h;
      const t = h.target;
      const figure = draft.figures.find((f) => f.id === t.figureId);
      const corners = figure ? figurePoints(figure, pointsById(draft)) : [];
      const middle = frame.toBox(h.at);
      if (clear(middle) || !corners.length) return h;
      const toward = corners.flatMap((p, i) => {
        const q = corners[(i + 1) % corners.length]!;
        return [frame.toBox(p), frame.toBox({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 })];
      });
      // Crowded everywhere: take the place with the most room left (so a measurement never covers most of it).
      const room = (p: { x: number; y: number }) =>
        Math.min(...boxes.map((b) => Math.max(Math.abs(p.x - b.x) * 2 - b.w, Math.abs(p.y - b.y) * 2 - b.h)), Infinity);
      let best = middle;
      let bestRoom = room(middle);
      for (const share of [0.25, 0.4, 0.55, 0.7, 0.85])
        for (const goal of toward) {
          const spot = { x: middle.x + (goal.x - middle.x) * share, y: middle.y + (goal.y - middle.y) * share };
          if (clear(spot)) return { ...h, at: frame.fromBox(spot) };
          const r = room(spot);
          if (r > bestRoom) {
            best = spot;
            bestRoom = r;
          }
        }
      return best === middle ? h : { ...h, at: frame.fromBox(best) };
    });
  };
  const shown: GeometryPicture = { ...geometry, ...draft, ...view };
  const labelSpots = tool === "select" ? labelSpotsOf(shown, scale) : [];
  // Where lines cross: a button on each angle and length (a grey + until it's shown).
  const crossLaid = tool === "select" ? crossingLayout(shown, scale) : [];
  const allHandles = handlesOf(draft, geometry.lengthUnit);
  // A + is a button at least 44 pixels tall (its drawn size stays 28). Buttons are kept 8 pixels apart by their
  // drawn sizes, so no button's hit area covers another's middle.
  const crossSize = (c: CrossingSpot) => {
    const box = labelBox(c.label.kind === "hidden" ? "+" : c.label.text);
    return { w: Math.max(box.width, HANDLE / scale), h: Math.max(box.height, HANDLE / scale) };
  };
  // A + that would crowd another button (a corner, a measurement, another +) is nudged away from what it
  // marks until it's clear; the keyboard-only grab spots (bodies) never take the pointer, so they move aside.
  const crossSpots =
    tool === "select"
      ? placeCrossings(
          crossLaid,
          [
            ...allHandles
              .filter((h) => h.target.kind !== "body")
              .map((h) => ({ ...frame.toBox(h.at), w: HANDLE / scale, h: HANDLE / scale })),
            ...labelSpots.map((l) => ({ x: l.at.x, y: l.at.y, ...sizeOf(labelBox(l.text)) })),
          ],
          (c) => sizeOf(labelBox(c.label.kind === "hidden" ? "+" : c.label.text)),
          8 / scale,
          16 / scale,
        )
      : [];
  const handles =
    tool === "select" || tool === "pan"
      ? clearBodies(allHandles, [
          ...labelSpots,
          ...crossSpots.map((c) => ({ at: c.labelAt, text: c.label.kind === "hidden" ? "+" : c.label.text })),
        ])
      : picking
        ? allHandles.filter((h) => {
            const t = h.target;
            // A line's own grab spot too, with Parallel or Perpendicular line: Enter on it picks the line.
            if (t.kind === "body")
              return (
                (tool === "parallel" || tool === "perpendicular") &&
                draft.figures.find((f) => f.id === t.figureId)?.type === "segment"
              );
            return t.kind !== "radius";
          })
        : [];
  const editing = labelEdit ? content.figures.find((f) => f.id === labelEdit.figureId) : undefined;
  const highlight =
    drag?.kind === "move"
      ? figuresOf(draft, drag.target).map((f) => f.id)
      : drag?.kind === "new" && newcomer
        ? [newcomer.figure.id]
        : drag?.kind === "box"
          ? [...(drag.adding ? selected.map((f) => f.id) : []), ...drag.boxed]
          : selected.map((f) => f.id);
  const polygonDraft: PolygonDraft | null =
    tool === "polygon" && poly
      ? {
          corners: poly.corners,
          next: poly.cursor ?? poly.hover,
          closing: Boolean(
            (poly.cursor ?? poly.hover) && onFirstCorner(poly, (poly.cursor ?? poly.hover)!, Boolean(poly.cursor)),
          ),
          cursor: Boolean(poly.cursor),
        }
      : null;
  const pickedPoints: Point[] = picks.flatMap((p) =>
    p.kind === "spot"
      ? [p.at]
      : endsOf(p)
          .map((id) => pointsById(draft).get(id))
          .filter((q): q is NonNullable<typeof q> => Boolean(q)),
  );
  /** Whole-number sides now: the setting, flipped while Ctrl (or ⌘) is held. */
  /** Ctrl (or ⌘) is held: nothing snaps for now. */
  const loose = drag?.kind === "move" ? drag.loose : ctrl;
  /** What's written beside what's dragged: a corner's sides and angle, a side's neighbors, a shape's name. */
  const bubble = (() => {
    if (drag?.kind !== "move" || !drag.moved || drag.overSidebar) return null;
    const t = drag.target;
    if (t.kind === "vertex") return vertexReadout(drag.current, t.pointId, drag.snap?.rightAt);
    const figure = drag.current.figures.find((f) => f.id === t.figureId);
    if (!figure) return null;
    if (t.kind === "radius" && figure.type === "circle") return `r = ${formatMeasure(figure.radius)}`;
    return t.kind === "side"
      ? sideReadout(drag.current, figure, t.index)
      : figureName(figure, pointsById(drag.current));
  })();
  /** A ring around a dragged corner that snapped, so it's clear where it lands. */
  const ring =
    drag?.kind === "move" && drag.moved && drag.target.kind === "vertex" && drag.snap && drag.snap.snapped !== "none"
      ? { x: drag.snap.x, y: drag.snap.y }
      : null;
  const removing = drag?.kind === "move" && drag.moved && drag.overSidebar;
  const holdingShape = drag?.kind === "move" && drag.moved && drag.target.kind === "body";
  const shapeLabel = (t: GeometryTool) => GEOMETRY_TOOLS.find((i) => i.tool === t)!.label.toLowerCase();
  const hint = removing
    ? "Let go to delete it."
    : drag?.kind === "move" && drag.moved
      ? drag.loose
        ? "Snapping is off while Ctrl is held: it goes just where you let go."
        : drag.target.kind === "body"
          ? "Drop it on the tools below to delete it."
          : "Only this corner or side moves; the rest of the shape stays put."
      : tool === "circle"
        ? "Tap where the circle's center goes. Then drag its edge to change its radius."
        : tool === "line"
          ? lineStart
            ? "Now tap another point for the line to go through."
            : "Tap a point for the line to go through, then another. Drag its points to turn it."
          : tool === "measure"
            ? pickedPoints.length >= 2
              ? pickedPoints.length === 2
                ? "Tap a third point for the angle at the second, or anywhere else to start again."
                : "Tap another point, or anywhere else, to start again."
              : pickedPoints.length
                ? "Tap another point."
                : `${MEASURE_TOOL.hint}.`
            : isConstruction(tool)
              ? `${toolInfo(tool).label}: ${toolInfo(tool).hint}.${pickedPoints.length ? ` Picked ${pickedPoints.map((p) => ("name" in p ? p.name : "a new point")).join(", ")}.` : ""}`
              : tool === "pan"
                ? "Drag to move the view. Pinch or scroll to zoom. Arrow keys move it too, and + and − zoom."
                : tool === "polygon" && poly?.cursor
                  ? "Arrow keys move the cursor; Enter puts a corner there. Enter on the first corner closes the shape; Backspace takes back the last corner."
                  : tool === "polygon"
                    ? poly?.corners.length
                      ? poly.corners.length >= POLYGON_MIN
                        ? "Tap the next corner, or tap the first corner (or press Enter) to close the shape. Backspace takes back the last corner."
                        : "Tap the next corner. Backspace takes back the last one."
                      : "Tap where the first corner goes."
                    : isShapeTool(tool)
                      ? `Tap where the ${shapeLabel(tool)} goes, or drag it from the tools below.`
                      : "Drag a shape from the tools below. Drag a corner to reshape a shape, its middle to move it, or a side's middle to slide it; tap a shape for its options.";

  // The readout goes beside what's held, never over it or under the pointer (see dragReadout.ts).
  const readout = useRef<HTMLDivElement>(null);
  const readoutSide = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    const el = readout.current;
    const area = stage.current?.getBoundingClientRect();
    if (!el || drag?.kind !== "move" || !area) {
      readoutSide.current = undefined;
      return;
    }
    const pts = pointsById(drag.current);
    const t = drag.target;
    const figure = t.kind === "vertex" ? undefined : drag.current.figures.find((f) => f.id === t.figureId);
    const corners = figure ? figurePoints(figure, pts) : [];
    const anchorPoint =
      t.kind === "vertex"
        ? pts.get(t.pointId)
        : t.kind === "side"
          ? (() => {
              const [a, b] = (figure && sideEnds(figure, t.index)) ?? [];
              const pa = a ? pts.get(a) : undefined;
              const pb = b ? pts.get(b) : undefined;
              return pa && pb ? { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 } : undefined;
            })()
          : centroid(corners);
    if (!anchorPoint) return;
    const anchor = toClient(anchorPoint);
    // Clear of the corner held and the sides that meet it, and of the pointer.
    const shapes: Shape[] = [
      { kind: "circle", at: anchor, r: HANDLE / 2 },
      { kind: "circle", at: drag.client, r: 22 },
    ];
    if (t.kind === "vertex") {
      const owner = drag.current.figures.find((f) => f.type === "polygon" && f.vertexIds.includes(t.pointId));
      if (owner?.type === "polygon") {
        const n = owner.vertexIds.length;
        const i = owner.vertexIds.indexOf(t.pointId);
        for (const k of [i - 1, i + 1]) {
          const other = pts.get(owner.vertexIds[(k + n) % n]!);
          if (other) shapes.push({ kind: "segment", a: anchor, b: toClient(other), r: 4 });
        }
      }
    }
    const place = placeReadout({
      size: { width: el.offsetWidth, height: el.offsetHeight },
      anchor,
      shapes,
      bounds: { left: area.left + 4, top: area.top + 4, right: area.right - 4, bottom: area.bottom - 4 },
      side: readoutSide.current,
    });
    readoutSide.current = place.side;
    el.style.left = `${place.left}px`;
    el.style.top = `${place.top}px`;
  });

  // ------------------------------------------------------------ the mode's own controls

  // An open List or Details drawer covers the board's edge: the mode keeps clear of it.
  const drawerInset = useDrawerInset();
  const [panelOpen, setPanelOpen] = useState(false);
  const panelButton = useRef<HTMLButtonElement | null>(null);
  /** Lengths or angles are on for every polygon (the selected ones, or all). */
  const marksOn = (kind: "lengths" | "angles") => {
    const targets = (selected.length ? selected : content.figures).filter((f) => f.type === "polygon");
    return targets.length > 0 && targets.every((f) => marksOf(f)[kind] !== "none");
  };
  /** Letters on points: shown on every figure that has them, hidden on every one, or a mix. */
  const lettersState = (() => {
    const flags = content.figures.flatMap((f) =>
      f.type === "polygon"
        ? [marksOf(f).letters]
        : f.type === "segment"
          ? [Boolean(f.lettersShown)]
          : f.type === "circle"
            ? [!f.letterHidden]
            : [],
    );
    return flags.length && flags.every(Boolean) ? "show" : flags.length && !flags.some(Boolean) ? "hide" : "";
  })() as "show" | "hide" | "";
  const setLettersEverywhere = (on: boolean) => {
    const ids = (type: Figure["type"]) => content.figures.filter((f) => f.type === type).map((f) => f.id);
    let next = content;
    if (ids("polygon").length) next = setMarks(next, ids("polygon"), { letters: on });
    if (ids("segment").length) next = setSegmentDisplay(next, ids("segment"), { lettersShown: on });
    if (ids("circle").length) next = setCircleDisplay(next, ids("circle"), { letterHidden: !on });
    if (next === content) {
      announce("There are no shapes yet");
      return;
    }
    save(next, `${on ? "Showed" : "Hid"} the letters on every shape`);
  };
  const zoomView = (factor: number) =>
    actions.setGeometryView(
      geometry.id,
      { center: view.center, unit: clampUnit(view.unit * factor) },
      undefined,
      `geo-view:${geometry.id}`,
    );

  /* eslint-disable react-hooks/refs -- the dock's handlers read the refs only when pressed, never while rendering */
  // The dock: Select and Move | Shapes (a flyout), Polygon, Circle, Line | Constructions (a flyout), Measure.
  const toolButtonProps = (t: GeometryTool, label: string, hint: string, drags: boolean) => ({
    "data-geometry-tool": t,
    title: `${label}${hint ? `: ${hint}` : ""}`,
    ...(drags
      ? {
          onPointerDown: (e: React.PointerEvent) => onToolPointerDown(e, t),
          onContextMenu: (e: React.MouseEvent) => {
            if (e.ctrlKey) e.preventDefault();
          },
        }
      : {}),
  });
  const dockTool = (info: {
    tool: GeometryTool;
    label: string;
    hint: string;
    icon: React.ReactNode;
    key: string;
  }): ModeTool => ({
    id: info.tool,
    label: info.label,
    icon: info.icon,
    key: letters ? info.key : undefined,
    buttonProps: toolButtonProps(
      info.tool,
      info.label,
      info.hint,
      info.tool !== "circle" && info.tool !== "line" && info.tool !== "measure",
    ),
    onPress: ({ detail }) => {
      if (sidebarPress.current?.dragged) {
        sidebarPress.current = null;
        return;
      }
      sidebarPress.current = null;
      chooseTool(info.tool, detail === 0);
    },
  });
  const byTool = (t: GeometryTool) => GEOMETRY_TOOLS.find((i) => i.tool === t)!;
  const shapeMembers: ModeTool[] = [
    ...SHAPE_TOOLS.map((t) => dockTool(byTool(t))),
    {
      id: "more-shapes",
      label: "More shapes…",
      icon: <Shapes size={26} aria-hidden="true" />,
      key: letters ? "6" : undefined,
      onPress: ({ detail }) => openMore(detail === 0),
      buttonProps: {
        "data-testid": "more-shapes-button",
        title: "More shapes: right triangles, squares, rectangles, rhombuses, kites, regular polygons…",
      },
    },
  ];
  const dockGroups: ModeDockItem[][] = [
    [dockTool(byTool("select")), dockTool(byTool("pan"))],
    [
      {
        flyout: "Shapes",
        members: shapeMembers,
        buttonProps: (chosen) => ({
          ...toolButtonProps(chosen.id as GeometryTool, chosen.label, "", true),
          "data-flyout": "shapes",
        }),
        skipPress: () => {
          if (!sidebarPress.current?.dragged) return false;
          sidebarPress.current = null;
          return true;
        },
      },
      dockTool(byTool("polygon")),
      dockTool(CIRCLE_TOOL),
      dockTool(LINE_TOOL),
    ],
    [
      {
        flyout: "Constructions",
        members: CONSTRUCTIONS.map((c) => ({
          id: c.id,
          label: c.label,
          icon: CONSTRUCT_ICONS[c.id],
          buttonProps: { title: `${c.label}: ${c.hint}` },
          onPress: ({ detail }) => {
            chooseTool(c.id, false);
            // From the keyboard, on to the first point to pick, unless Tab got somewhere first.
            if (detail === 0)
              requestAnimationFrame(() => plot.current?.querySelector<HTMLElement>("[data-handle]")?.focus());
          },
        })),
        buttonProps: { "data-testid": "construct-button" },
        menuTestId: "construct-menu",
        openSignal: constructSignal,
      },
      dockTool(MEASURE_TOOL),
    ],
  ];

  /* eslint-enable react-hooks/refs */

  const chipsFigure = chips ? content.figures.find((f) => f.id === chips.figureId) : undefined;
  const chipsPreset = chips ? presetById(chips.presetId) : undefined;
  const chipsAnchor = chipsFigure ? chips?.anchor : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="geometry-mode"
      data-keeps-editing=""
      className="absolute inset-y-0 start-0 z-(--mc-z-dialog) flex flex-col text-fg"
      style={{ right: drawerInset }}
    >
      {/* The editable figure here is the one to see: the board's own drawing of it (which is still zooming into
          place under this) is hidden, in every theme, so a copy never shows moving behind it. */}
      <style>{`.mc-board [data-object-id="${CSS.escape(geometry.id)}"] { visibility: hidden !important; }`}</style>
      {/* The rest of the board, dimmed; a press on it finishes. The zoom below puts this geometry under the plot. */}
      <FocusFrame id={geometry.id} canvas={canvas} onDone={onClose} catchPresses={false} />
      <ModeTop
        titleId={titleId}
        heading={
          <>
            Geometry: {name}
            <span> (Escape also goes back)</span>
          </>
        }
        name={name}
        onDone={onClose}
        doneProps={{ "data-geometry-done": "" }}
        phone={phone}
        hint={
          <KeyHint
            hint={[{ text: hint }]}
            className="min-h-[calc(3lh+0.25rem)] text-center md:min-h-[calc(2lh+0.25rem)]"
            testId="geometry-hint"
          />
        }
        actionsLabel="Describe, voice and labels"
        actions={
          <>
            <VoiceButton compact />
            {read.supported ? (
              read.speaking ? (
                <Button
                  iconOnly
                  variant="quiet"
                  icon={<Square size={18} />}
                  aria-label="Stop"
                  tooltip="Stop reading"
                  onClick={read.stop}
                />
              ) : (
                <Button
                  iconOnly
                  variant="quiet"
                  icon={<Volume2 size={20} />}
                  aria-label={selected.length ? "Read shape" : "Read shapes"}
                  tooltip="Describe the figure aloud"
                  onClick={() => read.read(readText())}
                />
              )
            ) : null}
            <Button
              ref={panelButton}
              iconOnly
              variant="quiet"
              icon={<SlidersHorizontal size={20} />}
              aria-label="Snap and labels"
              tooltip="Snap and labels"
              aria-expanded={panelOpen}
              aria-pressed={panelOpen}
              data-testid="snap-labels-button"
              className="aria-pressed:border-accent"
              onClick={() => {
                if (!panelOpen) setExactOpen(false);
                setPanelOpen((o) => !o);
              }}
            />
          </>
        }
      />
      <div className="flex flex-col gap-1 empty:hidden">
        <ReadingStrip />
      </div>

      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <div
          className="relative flex min-h-0 min-w-0 flex-1 flex-col"
          onPointerDown={(e) => {
            // A press on the dimmed board, around the plot, finishes (the plot and panels stop their own).
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <VoiceStrip className="absolute inset-x-0 bottom-0 z-10 pb-2" />
          {panelOpen ? (
            <div
              className={`pointer-events-none absolute z-[3] ${phone ? "inset-x-3 top-0" : "end-3 top-0 w-[300px]"}`}
            >
              <SnapPanel
                snapping={{ grid: snapGrid, edges: snapEdges, sides: snapSides, angles: snapAngles }}
                suspended={loose}
                onSnap={(which, on) => actions.setSnapping(geometry.id, which, on)}
                letters={lettersState}
                onLetters={setLettersEverywhere}
                lengths={marksOn("lengths")}
                onLengths={() => toggleMarks("lengths")}
                angles={marksOn("angles")}
                onAngles={() => toggleMarks("angles")}
                coordinates={Boolean(geometry.showCoordinates)}
                onCoordinates={() => actions.setShowCoordinates(geometry.id, !geometry.showCoordinates)}
                axes={Boolean(geometry.axesBold)}
                onAxes={() => actions.setAxesBold(geometry.id, !geometry.axesBold)}
                textSize={String(geometryTextSize(geometry))}
                textSizes={textSizeOptions(geometryTextSize(geometry))}
                onTextSize={(size) => {
                  rememberTextSize("geometry", size);
                  actions.setGeometryTextSize(geometry.id, size);
                }}
                keys={letters}
                onClose={() => setPanelOpen(false)}
                returnFocus={panelButton}
              />
            </div>
          ) : null}
          {exactShown ? (
            <div
              className={`pointer-events-none absolute bottom-[calc(var(--mc-size-target-key)+1.75rem)] top-0 z-[3] flex flex-col ${phone ? "inset-x-3" : "end-3 w-[300px]"}`}
            >
              <ExactPanel
                name={groupName(selected, byId).replace(/^./, (c) => c.toUpperCase())}
                onClose={() => setExactOpen(false)}
                returnFocus={exactButton}
              >
                {exactSections}
              </ExactPanel>
            </div>
          ) : null}
          <div
            ref={stage}
            // The Snap and labels panel takes the stage's right side while it is open, so it never covers the plot.
            style={{ marginRight: (panelOpen || exactShown) && !phone ? 312 : 0 }}
            className="relative min-h-0 min-w-0 flex-1 overflow-hidden"
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) onClose();
            }}
          >
            <div
              ref={figure}
              data-zooming=""
              className="pointer-events-auto absolute"
              style={{
                transformOrigin: "0 0",
                width: W * scale,
                height: H * scale,
                left: Math.max(MARGIN, (stageSize.width - W * scale) / 2),
                top: Math.max(MARGIN, (stageSize.height - H * scale) / 2),
              }}
            >
              <div
                ref={plot}
                tabIndex={-1}
                role="group"
                data-testid="geometry-plot"
                aria-label={`${name}. ${
                  isShapeTool(tool)
                    ? "Press Enter to place one in the middle."
                    : tool === "polygon"
                      ? "Arrow keys move the cursor; Enter puts a corner there."
                      : tool === "pan"
                        ? "Arrow keys move the view; plus and minus zoom."
                        : ""
                }`}
                className={`relative rounded-md bg-white shadow-md outline-none ${dark ? "mc-embed-dark" : ""} ${
                  tool === "pan" ? "cursor-grab" : tool === "select" ? "" : "cursor-crosshair"
                }`}
                style={{
                  width: W,
                  height: H,
                  transform: `scale(${scale})`,
                  transformOrigin: "0 0",
                  touchAction: "none",
                  color: "#1e1e1e",
                  ["--mc-handle-ring" as string]: `${3 / scale}px`,
                }}
              >
                <GeometryView
                  geometry={shown}
                  highlight={highlight}
                  pressable={tool === "select"}
                  linesPressable={tool === "parallel" || tool === "perpendicular"}
                  crossings={tool === "select" ? crossSpots : undefined}
                  draft={
                    polygonDraft ??
                    (tool === "line" && lineStart
                      ? { corners: [lineStart], next: null, closing: false, cursor: false }
                      : null)
                  }
                  ring={ring}
                  scale={scale}
                  picked={tool === "measure" ? undefined : pickedPoints}
                  measure={tool === "measure" ? pickedPoints : undefined}
                  kept
                  showHidden
                />
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{ pointerEvents: "none" }}
                  data-testid="geometry-handles"
                >
                  {handles.map((h) => {
                    const local = frame.toBox(h.at);
                    const size = HANDLE / scale;
                    const key = targetKey(h.target);
                    return (
                      <button
                        key={key}
                        type="button"
                        data-handle=""
                        data-target={key}
                        aria-label={h.label}
                        aria-describedby={keysId}
                        className="mc-graphing-handle absolute flex items-center justify-center rounded-full"
                        style={{
                          left: local.x - size / 2,
                          top: local.y - size / 2,
                          width: size,
                          height: size,
                          // A shape is pressed anywhere inside it (its drawing takes the pointer), so its
                          // middle's grab spot is for the keyboard only and never covers a measurement.
                          pointerEvents: (tool === "select" || picking) && h.target.kind !== "body" ? "auto" : "none",
                          cursor: tool === "select" ? "grab" : undefined,
                          touchAction: "none",
                          // A corner is grabbed before a measurement written over it (Tab reaches both).
                          zIndex: h.target.kind === "vertex" ? 2 : undefined,
                        }}
                        onKeyDown={(e) => onHandleKey(e, h)}
                        onClick={(e) => {
                          // A tap was handled as it was pressed; Enter or Space opens the options here.
                          if (e.detail !== 0) return;
                          if (picking) {
                            pickTarget(h.target);
                            return;
                          }
                          const ids = figuresOf(content, h.target).map((f) => f.id);
                          if (!ids[0]) return;
                          const box = e.currentTarget.getBoundingClientRect();
                          setMenu({
                            ids: [ids[0]],
                            anchor: onScreen([ids[0]]) ?? {
                              left: box.left,
                              top: box.top,
                              right: box.right,
                              bottom: box.bottom,
                            },
                            byKeyboard: true,
                          });
                        }}
                      />
                    );
                  })}
                  {labelSpots.map((l) => {
                    const { width, height } = labelBox(l.text);
                    return (
                      <button
                        key={l.key}
                        type="button"
                        data-label={l.key}
                        aria-label={l.label}
                        aria-describedby={labelKeysId}
                        className="mc-graphing-handle absolute rounded-md"
                        style={{
                          left: l.at.x - width / 2,
                          top: l.at.y - height / 2,
                          width,
                          height,
                          pointerEvents: "auto",
                          cursor: "pointer",
                          zIndex: 1,
                        }}
                        onKeyDown={(e) => {
                          // Delete hides it (a puzzle); it stays, as a faint "+", to bring back.
                          if ((e.key === "Delete" || e.key === "Backspace") && !l.hidden) {
                            e.preventDefault();
                            e.stopPropagation();
                            relabel(l.figure.id, l.which, l.index, { hidden: true });
                          }
                        }}
                        onClick={(e) => openLabel(l, e.currentTarget, e.detail === 0)}
                      />
                    );
                  })}
                  {crossSpots.map((c) => {
                    const hidden = c.label.kind === "hidden";
                    const { w: width, h: height } = crossSize(c);
                    const name = `${c.name.charAt(0).toUpperCase()}${c.name.slice(1)}`;
                    const said = hidden
                      ? "not shown"
                      : c.label.kind === "custom"
                        ? `labeled ${c.label.text}`
                        : c.which === "angle"
                          ? `${c.value.replace("°", "")} degrees`
                          : `${c.value} long`;
                    return (
                      <button
                        key={c.key}
                        type="button"
                        data-label={`cross:${c.key}`}
                        data-testid="crossing-spot"
                        aria-label={`${name}, ${said}`}
                        aria-describedby={crossKeysId}
                        className="mc-graphing-handle absolute rounded-md"
                        style={{
                          left: c.labelAt.x - width / 2,
                          top: c.labelAt.y - height / 2,
                          width,
                          height,
                          pointerEvents: "auto",
                          cursor: "pointer",
                          zIndex: 1,
                        }}
                        onKeyDown={(e) => {
                          // Delete takes it off again: back to its +.
                          if ((e.key === "Delete" || e.key === "Backspace") && !hidden) {
                            e.preventDefault();
                            e.stopPropagation();
                            const mark = geometry.crossingMarks?.[c.key];
                            markCrossing(c, mark?.marks === undefined ? null : { marks: mark.marks }, `Hid ${c.name}`);
                          }
                        }}
                        onClick={(e) => {
                          setMenu(null);
                          setLabelEdit(null);
                          const box = e.currentTarget.getBoundingClientRect();
                          setCrossEdit({
                            spot: c,
                            anchor: { left: box.left, top: box.top, right: box.right, bottom: box.bottom },
                            byKeyboard: e.detail === 0,
                          });
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
            {bubble ? (
              <div
                ref={readout}
                aria-hidden="true"
                data-testid="geometry-readout"
                className="mc-drag-readout pointer-events-none fixed z-[35] px-1 text-xl font-bold whitespace-nowrap"
              >
                {bubble}
              </div>
            ) : null}
            {drag?.kind === "box" && drag.moved ? (
              <div
                aria-hidden="true"
                data-testid="geometry-box"
                className="pointer-events-none fixed z-[35] rounded-sm border-2 border-dashed border-accent bg-accent/10"
                style={{
                  left: Math.min(drag.from.x, drag.client.x),
                  top: Math.min(drag.from.y, drag.client.y),
                  width: Math.abs(drag.client.x - drag.from.x),
                  height: Math.abs(drag.client.y - drag.from.y),
                }}
              />
            ) : null}
          </div>
        </div>
        {/* The dock sits under the plot, centered; the corners' buttons are at its sides (above it on a phone). */}
        <div className={`relative z-[1] flex justify-center px-3 ${phone ? "pb-[4.5rem]" : "pb-3"}`}>
          <ModeDock
            label="Geometry tools"
            testId="geometry-sidebar"
            groups={dockGroups}
            active={tool}
            onSelect={(id, byKeyboard) => chooseTool(id as GeometryTool, byKeyboard)}
            navRef={sidebar}
            className={holdingShape ? "outline-4 -outline-offset-4 outline-danger outline-dashed" : ""}
          />
        </div>
        <ModeCorners
          zoom={{
            canvasReady: true,
            percent: view.unit / DEFAULT_GEOMETRY_UNIT,
            onZoomIn: () => zoomView(1.25),
            onZoomOut: () => zoomView(1 / 1.25),
            onResetZoom: () =>
              actions.setGeometryView(
                geometry.id,
                { center: { x: 0, y: 0 }, unit: DEFAULT_GEOMETRY_UNIT },
                undefined,
                `geo-view:${geometry.id}`,
              ),
          }}
          history={{
            canUndo: history.canUndo,
            canRedo: history.canRedo,
            undoLabel: history.undoLabel,
            redoLabel: history.redoLabel,
            onUndo: () => actions.undo(),
            onRedo: () => actions.redo(),
          }}
        />
      </div>
      <p id={crossKeysId} className="sr-only">
        Enter opens it: show its value, write something else in its place, or choose its arcs or tick marks. Delete
        takes it off again.
      </p>
      <p id={labelKeysId} className="sr-only">
        Enter opens it: type a length or an angle and the shape changes to fit, hide it, or write something else in its
        place. Delete hides it.
      </p>
      <p id={keysId} className="sr-only">
        Arrow keys move it one gridline, Shift with an arrow key 5 gridlines. Moving a corner reshapes the shape; moving
        a side slides it. Enter opens the shape's options. Delete removes the shape. Control A selects every shape. R
        resets its angles, E its sides, and W snaps it to whole-number sides.
      </p>
      {labelEdit && editing ? (
        <LabelEditor
          key={labelEdit.key}
          title={(() => {
            const n = measureName(content, editing, labelEdit.which, labelEdit.index);
            return n.charAt(0).toUpperCase() + n.slice(1);
          })()}
          which={labelEdit.which}
          value={(() => {
            const corners = figurePoints(editing, byId);
            return formatMeasure(
              labelEdit.which === "side"
                ? (sideLengths(corners)[labelEdit.index] ?? 0)
                : (interiorAngles(corners)[labelEdit.index] ?? 0),
            );
          })()}
          override={
            labelEdit.which === "side"
              ? sideOverride(marksOf(editing), labelEdit.index)
              : angleOverride(marksOf(editing), labelEdit.index)
          }
          anchor={labelEdit.anchor}
          onSolve={(typed, keepCenter) => {
            const read = labelEdit.which === "side" ? parseLength(typed) : parseAngle(typed);
            if ("error" in read) return read.error;
            const solved =
              labelEdit.which === "side"
                ? setSideLength(content, editing.id, labelEdit.index, read.value, keepCenter)
                : setAngle(content, editing.id, labelEdit.index, read.value);
            if ("error" in solved) return solved.error;
            const what = measureName(content, editing, labelEdit.which, labelEdit.index);
            const amount =
              labelEdit.which === "side" ? `${formatMeasure(read.value)} long` : `${formatMeasure(read.value)} degrees`;
            saveResized(solved.content, `Made ${what} ${amount}`);
            closeLabelEdit();
            return null;
          }}
          onHide={() => {
            relabel(editing.id, labelEdit.which, labelEdit.index, { hidden: true });
            closeLabelEdit();
          }}
          onShow={() => {
            relabel(editing.id, labelEdit.which, labelEdit.index, null);
            closeLabelEdit();
          }}
          onWrite={(text) => {
            relabel(editing.id, labelEdit.which, labelEdit.index, { text });
            closeLabelEdit();
          }}
          handMark={
            labelEdit.which === "side"
              ? handTicks(marksOf(editing), labelEdit.index)
              : handArcs(marksOf(editing), labelEdit.index)
          }
          onHandMark={(count) => void markByHand(editing.id, labelEdit.which, labelEdit.index, count)}
          onClose={closeLabelEdit}
        />
      ) : null}
      {crossEdit
        ? (() => {
            // The same angle or length as it is now (the shapes may have moved under it), or closed if it's gone.
            const spot = crossSpots.find((c) => c.key === crossEdit.spot.key) ?? crossEdit.spot;
            const mark = geometry.crossingMarks?.[spot.key];
            const keep = mark?.marks === undefined ? {} : { marks: mark.marks };
            const title = `${spot.name.charAt(0).toUpperCase()}${spot.name.slice(1)}`;
            return (
              <LabelEditor
                key={spot.key}
                title={title}
                which={spot.which === "angle" ? "angle" : "side"}
                value={spot.value}
                override={mark?.text ? { text: mark.text } : mark?.value ? undefined : { hidden: true }}
                anchor={crossEdit.anchor}
                onHide={() => {
                  markCrossing(spot, mark?.marks === undefined ? null : keep, `Hid ${spot.name}`);
                  closeCrossEdit();
                }}
                onShow={() => {
                  markCrossing(spot, { value: true, ...keep }, `Showed ${spot.name}`);
                  closeCrossEdit();
                }}
                onWrite={(text) => {
                  markCrossing(spot, { text, ...keep }, `Wrote ${text} for ${spot.name}`);
                  closeCrossEdit();
                }}
                handMark={mark?.marks}
                onHandMark={(count) => {
                  const { marks: _old, ...rest } = mark ?? {};
                  const noun = spot.which === "angle" ? "arcs" : "tick marks";
                  markCrossing(
                    spot,
                    count === null ? rest : { ...rest, marks: count },
                    count === null
                      ? `Gave ${spot.name} its usual marks`
                      : count === 0
                        ? `Took the ${noun} off ${spot.name}`
                        : `Marked ${spot.name} with ${handMarkCount(spot.which === "angle" ? "angle" : "side", count)}`,
                  );
                }}
                onClose={closeCrossEdit}
              />
            );
          })()
        : null}
      {more ? (
        <MoreShapes
          anchor={more.anchor}
          onPick={(id, byKeyboard) => void placePreset(id, byKeyboard || more.byKeyboard)}
          onClose={closeMore}
        />
      ) : null}
      {chips && chipsFigure && chipsPreset && chipsAnchor ? (
        <DimensionChips
          key={chips.figureId}
          preset={chipsPreset}
          name={figureName(chipsFigure, byId)}
          anchor={chipsAnchor}
          onApply={applyChips}
          onClose={closeChips}
        />
      ) : null}
      {menu && selected.length ? (
        <FigureMenu
          selected={selected}
          byId={byId}
          anchor={menu.anchor}
          onChange={(change: Partial<FigureStyle>) =>
            save(
              restyleFigures(
                content,
                selected.map((f) => f.id),
                change,
              ),
              restyledLabel(selected, byId, change),
            )
          }
          onMarks={(change) =>
            save(
              setMarks(
                content,
                selected.map((f) => f.id),
                change,
              ),
              marksLabel(selected, byId, change),
            )
          }
          onCircle={(change) =>
            save(
              setCircleDisplay(
                content,
                selected.map((f) => f.id),
                change,
              ),
              circleDisplayLabel(selected, byId, change, selected[0]?.type === "circle" ? selected[0].shows : []),
            )
          }
          onSegment={(change) =>
            save(
              setSegmentDisplay(
                content,
                selected.map((f) => f.id),
                change,
              ),
              segmentDisplayLabel(selected, byId, change),
            )
          }
          onReset={(what) => reset(what, selected)}
          onSnapWhole={() => snapWhole(selected)}
          onFree={() => freeShapes(selected)}
          unit={geometry.lengthUnit}
          onUnit={(unit) => actions.setLengthUnit(geometry.id, unit)}
          bisectors={
            bisectorsIn(selected).length
              ? { all: bisectorsIn(selected).every((f) => f.type === "segment" && Boolean(f.halves)) }
              : null
          }
          onHalves={(on) => void showHalves(selected, on)}
          triangleHas={
            selected.length === 1 && selected[0]!.type === "polygon" && selected[0]!.vertexIds.length === 3
              ? new Set(
                  TRIANGLE_EXTRAS.filter((x) => extraFigures(content, selected[0]!.id, x.id).length).map((x) => x.id),
                )
              : null
          }
          onTriangleExtra={(extra) => void toggleExtra(selected[0]!, extra)}
          exactOpen={exactShown}
          onExact={() => {
            setExactOpen(!exactShown);
            setPanelOpen(false);
          }}
          exactRef={exactButton}
          onDuplicate={() => {
            const copied = duplicateFigures(
              content,
              selected.map((f) => f.id),
              { x: step, y: -step },
              newId,
            );
            const copies = copied.content.figures.filter((f) => copied.ids.includes(f.id));
            save(
              copied.content,
              `Duplicated ${groupName(selected, byId)} as ${groupName(copies, pointsById(copied.content))}`,
            );
            setMenu(null);
            if (menu.byKeyboard && copied.ids[0]) setFocusRequest(`body:${copied.ids[0]}`);
          }}
          onDelete={() => {
            const byKeyboard = menu.byKeyboard;
            remove(selected.map((f) => f.id));
            if (byKeyboard)
              requestAnimationFrame(() => sidebar.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus());
          }}
          onClose={closeMenu}
        />
      ) : null}
    </div>
  );
}
