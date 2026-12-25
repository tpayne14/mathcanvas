/**
 * The document model. This, not the canvas, is the source of truth
 * (SPEC.md section 3, principle 1). Every view (canvas, outline, audio) renders from
 * these plain, serializable objects, and every change goes through a Command.
 */

import type { StickerKind } from "./stickers";

export type ObjectId = string;

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface ObjectStyle {
  /** Outline / text color as a hex string. */
  readonly stroke: string;
  /** Fill color as a hex string, or null for no fill. */
  readonly fill: string | null;
  readonly strokeWidth: number;
}

interface ObjectBase {
  readonly id: ObjectId;
  /**
   * Where the object sits on the board, in canvas units.
   * Text and box shapes: the top-left corner.
   * Lines, arrows and freehand drawings: the first point.
   */
  readonly position: Point;
  /** Clockwise rotation in degrees. */
  readonly rotation: number;
  /** Accessible name chosen by the student or teacher. Empty means "name it from its content". */
  readonly label: string;
  readonly style: ObjectStyle;
  /**
   * The frame this object is in, if any. Kept on each object (not as a list on
   * the frame) because that's how Excalidraw keeps it: dragging something into
   * or out of a frame changes only that thing, so it's one plain update here
   * too. Missing: in no frame. A frame is never in a frame.
   */
  readonly frameId?: ObjectId;
  /**
   * A web or email address the object links to (text, shapes, drawings and
   * pictures only; see links.ts). Missing: none, though text with a web
   * address written in it links there anyway.
   */
  readonly link?: string;
  /**
   * Locked (the owner's request, 30 November 2026, as Excalidraw's lock): the pointer goes through it and it
   * can't be moved, resized, turned, erased or deleted until it's unlocked (the right-click menu, Ctrl +
   * Shift + L). Keyboard users still reach it, to unlock it. Missing: not locked.
   */
  readonly locked?: true;
  /**
   * On its page's locked background layer (Phase 2, step D2, roadmap 2.13): drawn under everything else on the
   * page, and out of reach of a student: the pointer goes through it, and Tab, scanning, the reading order, the
   * outline, Select all and the voice commands that find objects skip it. A teacher changes it only with
   * "Edit the background" on. Missing: an ordinary object.
   */
  readonly onBackground?: true;
  /**
   * Added in Student mode (Track E, step E3): a print-friendly worksheet leaves it out, so a teacher prints blank
   * copies of what they built. Missing: the teacher's (every board saved before this, and what Teacher mode adds).
   */
  readonly byStudent?: true;
  /**
   * Set by a teacher on an assignment's board: students can move and change this, though the teacher put it there
   * (teacherLock.ts). Missing: the teacher's stays put. Never on a question box.
   */
  readonly studentsMayChange?: true;
  /**
   * The page this object is on (Phase 2, Track D; see `pagesOf`). Missing: on the default page, which is the
   * only page of a board saved before pages. One that names no page (another device deleted it) is shown on the
   * first page. Set when the object is added, to the page being looked at.
   */
  readonly page?: ObjectId;
}

export interface TextBlock extends ObjectBase {
  readonly type: "text";
  readonly text: string;
  readonly fontSize: number;
  /**
   * The width its lines wrap at, in board units: a text box dragged out with the Text tool, or one whose side
   * was dragged, as in Excalidraw. Missing: as wide as its longest line (a click with the Text tool).
   */
  readonly width?: number;
  /** Its whole text bold, in italics or underlined (Ctrl + B, I, U). Missing: not. */
  readonly bold?: boolean;
  readonly italic?: boolean;
  readonly underline?: boolean;
}

/** The colors of a sticky note, by id (their hex values and spoken names are in palette.ts). */
export const NOTE_COLORS = ["yellow", "pink", "blue", "green", "orange", "purple"] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

/** A new sticky note's size, and the least one can be made, in board units. */
export const NOTE_DEFAULT_SIZE = 200;
export const NOTE_MIN_SIZE = 96;

/**
 * A sticky note (Phase 2, P9; the owner's request, 16 December 2026): a colored card with text on it, placed
 * anywhere on the board. `size` is its least size: its text wraps inside it and the card grows downward as more
 * is written (see `localBox`). The ink is `style.stroke`; the card's color is `color`.
 */
export interface Note extends ObjectBase {
  readonly type: "note";
  readonly text: string;
  readonly fontSize: number;
  readonly size: Size;
  readonly color: NoteColor;
}

/** A glossary card's width when made, and the least and most it can be, in board units. */
export const GLOSSARY_CARD_DEFAULT_WIDTH = 360;
export const GLOSSARY_CARD_MIN_WIDTH = 240;
export const GLOSSARY_CARD_MAX_WIDTH = 900;
export const GLOSSARY_CARD_DEFAULT_FONT_SIZE = 20;
export const GLOSSARY_CARD_MIN_FONT_SIZE = 14;

/**
 * A glossary card (Phase 2, P14; the owner's request, 16 December 2026): a glossary word shown as a clean card with
 * its meaning, an example and its picture. It keeps the word's id (the glossary's `word`), not a copy of the text,
 * so it follows the glossary; a word the glossary no longer has shows "This word isn't in the glossary any more".
 * Its height follows its content. Text options as a text box has them: `fontSize`, the ink in `style.stroke`, and
 * bold, italic and underline for the writing (the heading is always bold).
 */
export interface GlossaryCard extends ObjectBase {
  readonly type: "glossaryCard";
  /** The glossary entry, by its `word` ("slope", "like terms"). */
  readonly term: string;
  readonly width: number;
  readonly fontSize: number;
  readonly bold?: boolean;
  readonly italic?: boolean;
  readonly underline?: boolean;
}

export const BOX_KINDS = ["rectangle", "ellipse", "diamond"] as const;
export const LINE_KINDS = ["line", "arrow"] as const;
export type BoxKind = (typeof BOX_KINDS)[number];
export type LineKind = (typeof LINE_KINDS)[number];
export type ShapeKind = BoxKind | LineKind;

export interface Shape extends ObjectBase {
  readonly type: "shape";
  readonly kind: ShapeKind;
  /** Box shapes: the box. Lines and arrows: the bounding box of `points`. */
  readonly size: Size;
  /** Lines and arrows only: vertices relative to `position`, first point is (0, 0). Empty for boxes. */
  readonly points: readonly Point[];
  /** Text written inside the shape (or on the arrow). Empty for none. */
  readonly text: string;
  /** The size of that text, in board units (the context bar's A+ and A−). Missing: the standard label size (20). */
  readonly fontSize?: number;
  /**
   * Lines and arrows only: the object their first point is joined to, kept on its edge when it moves, is
   * resized or goes (the owner's decision of 27 November 2026; src/doc/bindings.ts). Missing: not joined.
   */
  readonly from?: ObjectId;
  /** Lines and arrows only: the object their last point is joined to. */
  readonly to?: ObjectId;
  /**
   * Lines and arrows only: which attachment point of `from` (and of `to`) the end is on, as fractions of the
   * object's box from its top left: a corner or the middle of a side (src/doc/bindings.ts). Missing on a
   * joined end: one joined before attachment points, kept just outside the object's edge.
   */
  readonly fromAnchor?: Point;
  readonly toAnchor?: Point;
}

export interface Freehand extends ObjectBase {
  readonly type: "freehand";
  /** Bounding box of `points`. */
  readonly size: Size;
  /** Pen path relative to `position`, first point is (0, 0). */
  readonly points: readonly Point[];
  /**
   * Drawn with the Highlighter (the owner's request, 1 December 2026): wide and see-through, so what's
   * under it shows. Missing: a pen stroke.
   */
  readonly highlighter?: true;
}

export interface Equation extends ObjectBase {
  readonly type: "equation";
  /** The equation as LaTeX. MathJSON is derived from it when needed. */
  readonly latex: string;
  readonly fontSize: number;
  /** The steps written solving it step by step, shown under it. Missing: none yet. */
  readonly solving?: Solving;
  /**
   * The graph this equation is linked to (Phase 2, step G1): the graph that follows it. Set and cleared only by
   * the `linkGraph` and `unlinkGraph` commands; missing: not linked. Dropped on load if the graph isn't there.
   */
  readonly graphLink?: ObjectId;
}

/** One function of a system: its own id (stable as others are added and removed) and its LaTeX. */
export interface SystemFunction {
  readonly id: string;
  readonly latex: string;
}

/** The most functions a system holds, and the fewest (it always has one). */
export const SYSTEM_FUNCTIONS_MAX = 12;

/**
 * A system (Phase 2, P6): several functions (its `rows`) on the board, stacked under a left brace. Linked to a graph (by a
 * `links` entry, like an equation) it puts all its functions on that graph. Each function is a LaTeX string with a
 * stable id, so a graph's linked function for it keeps its color as others are added or taken away.
 */
export interface System extends ObjectBase {
  readonly type: "system";
  readonly rows: readonly SystemFunction[];
  readonly fontSize: number;
  /**
   * The steps written solving it step by step (by substitution or elimination), shown under it as an equation's are.
   * Missing: none yet.
   */
  readonly solving?: Solving;
  /**
   * The graph this system is linked to by the older way (a system converted from the cases-equation it replaced
   * keeps the graph its equation was linked to). New links are stored `links`; this is read like an equation's.
   */
  readonly graphLink?: ObjectId;
}

/** One step written while solving an equation: the whole equation as it stands after it, as LaTeX. */
export interface SolveStep {
  readonly id: string;
  readonly latex: string;
}

/**
 * An equation solved step by step. Each step is kept as the student wrote it;
 * whether it's right, and what it did, is worked out from the step before when
 * it's shown, so nothing about a step can go stale.
 */
export interface Solving {
  /** The letter being solved for. */
  readonly variable: string;
  readonly steps: readonly SolveStep[];
  /** How many hints were asked for while solving this (roadmap 2.20, Track K step K1). Missing: none. */
  readonly hintsUsed?: number;
}

/** The most hints counted; a board with more than this is damaged. */
export const MAX_HINTS_USED = 999;

/** One curve on a graph, e.g. "y=2x+1" or "f(x)=mx+b", as LaTeX. */
export interface GraphFunction {
  readonly id: string;
  readonly latex: string;
  readonly color: string;
  /**
   * Drawn as a dashed line (the owner's decision, 8 December 2026). Missing: solid. A strict inequality's edge is
   * dashed whatever this says.
   */
  readonly dash?: boolean;
}

/** A named point the student placed on a graph. */
export interface GraphPoint {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  /** An open circle (the point itself not included) rather than a filled dot. Missing: closed. */
  readonly open?: boolean;
  /** Its color. Missing: dark ink, as points were before they had colors. */
  readonly color?: string;
  /** Its name isn't written beside it on the graph (points placed by dragging). Missing: it is. */
  readonly hideName?: boolean;
}

/** A line placed on a graph through two points: across the whole graph, or a segment between them. */
export interface GraphLine {
  readonly id: string;
  /** "line" runs across the whole graph, with arrows where it leaves; "segment" stops at its two points. */
  readonly kind: "line" | "segment";
  readonly a: Point;
  readonly b: Point;
  /** Dashed (like the edge of a < or > inequality) rather than solid. */
  readonly dashed: boolean;
  readonly color: string;
  /**
   * A segment's first or second point is an open circle (that point not
   * included) rather than a filled dot. Missing: closed. A whole line's points
   * are always closed.
   */
  readonly aOpen?: boolean;
  readonly bOpen?: boolean;
}

/**
 * A shaded region on a graph: the part between the graph's whole lines that
 * holds the point `at`. It fits itself to whatever region holds `at` as the
 * lines move.
 */
export interface GraphRegion {
  readonly id: string;
  readonly at: Point;
  readonly color: string;
}

/** Something placed on a number line: a dot, a stretch between two numbers, or a ray off to one side. */
export type NumberLinePiece =
  | {
      readonly id: string;
      readonly kind: "point";
      readonly at: number;
      readonly open: boolean;
      readonly color: string;
    }
  | {
      readonly id: string;
      readonly kind: "segment";
      /** The smaller end. */
      readonly from: number;
      readonly to: number;
      readonly fromOpen: boolean;
      readonly toOpen: boolean;
      readonly color: string;
    }
  | {
      readonly id: string;
      readonly kind: "ray";
      readonly at: number;
      readonly open: boolean;
      readonly toward: "left" | "right";
      readonly color: string;
    };

/** A letter other than x in a function (like m in y = mx + b), shown as a slider. */
export interface GraphParameter {
  readonly name: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

/** The part of the coordinate plane the graph shows. */
export interface Viewport {
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
}

/**
 * How a graph is drawn: on the coordinate plane, or as a number line for
 * inequalities in one variable (x > 3, −2 ≤ x < 5), one line per function.
 */
export type GraphDisplay = "plane" | "numberLine";

/** The sides of a graph a function's label can sit on ("Show equations"). */
export type GraphLabelSide = "top" | "right" | "bottom" | "left";

/** Where a function's label sits: a side and how far along it, from 0 (top or left end) to 1. */
export interface GraphLabelPlace {
  readonly side: GraphLabelSide;
  readonly t: number;
}

export interface Graph extends ObjectBase {
  readonly type: "graph";
  /** Size of the graph box on the board (top-left at `position`). */
  readonly size: Size;
  readonly functions: readonly GraphFunction[];
  readonly plotPoints: readonly GraphPoint[];
  /** Lines and segments placed on the coordinate plane. Missing: none. */
  readonly plotLines?: readonly GraphLine[];
  /** Regions shaded on the coordinate plane. Missing: none. */
  readonly shadedRegions?: readonly GraphRegion[];
  /** What's placed on a number line, on a row of its own under any typed inequalities. Missing: none. */
  readonly numberLinePieces?: readonly NumberLinePiece[];
  readonly parameters: readonly GraphParameter[];
  /** A number line shows x from xMin to xMax (keeping the y range for the plane). */
  readonly viewport: Viewport;
  /**
   * Missing: the coordinate plane, not yet chosen. A graph with no functions
   * yet becomes a number line if its first one is an inequality in one variable.
   */
  readonly display?: GraphDisplay;
  /** How thick its curves and number lines are drawn, in board units. Missing: the default. */
  readonly lineWidth?: number;
  /** How big its numbers are, in board units. Missing: the default. */
  readonly textSize?: number;
  /** Where each function's label sits when the graph shows its equations, by function id. Missing: the default column on the right. */
  readonly labelPlaces?: Readonly<Record<string, GraphLabelPlace>>;
}

/** What's drawn behind a geometry object's shapes: nothing, a dot at each whole unit, or unit gridlines. */
export type GeoBackground = "blank" | "dots" | "grid";

/**
 * A corner (vertex) or center in a geometry object, in its own units with y
 * going up, as on a coordinate plane. Figures refer to points by id, so two
 * figures can share a corner and move together (a triangle glued to a square).
 */
export interface GeoPoint {
  readonly id: string;
  /** Its letter (A, B, C…, then A1, B1…), shown beside it and used in descriptions. */
  readonly name: string;
  readonly x: number;
  readonly y: number;
  /**
   * How it's worked out from other points (a construction), so it moves with
   * them; `x` and `y` are where that puts it. Missing: it's free.
   */
  readonly rule?: PointRule;
}

/**
 * How a constructed point follows other points (by id). A midpoint is a point
 * of its own, drawn and named; the others are guides: they set the direction of
 * a constructed line or ray, and aren't drawn, named or dragged.
 */
export type PointRule =
  | { readonly kind: "midpoint"; readonly a: string; readonly b: string }
  /** On the line through `through` square to AB (a, b). */
  | { readonly kind: "perpendicular"; readonly through: string; readonly a: string; readonly b: string }
  /** On the line through `through` parallel to AB (a, b). */
  | { readonly kind: "parallel"; readonly through: string; readonly a: string; readonly b: string }
  /**
   * On the ray from `vertex` halving the angle a-vertex-c; `reflex`: the angle
   * halved is the one more than 180 degrees (inside a concave corner).
   */
  | {
      readonly kind: "bisector";
      readonly vertex: string;
      readonly a: string;
      readonly c: string;
      readonly reflex?: boolean;
    }
  /** A center of triangle abc: where its medians, perpendicular bisectors, angle bisectors or altitudes meet. */
  | {
      readonly kind: "center";
      readonly which: TriangleCenter;
      readonly a: string;
      readonly b: string;
      readonly c: string;
    }
  /** The foot of the altitude from `from` to the line through a and b: the nearest point on it. */
  | { readonly kind: "foot"; readonly from: string; readonly a: string; readonly b: string }
  /**
   * A corner of the square drawn on side ab: the one beside a (or b), set out
   * from the side to its left (`turn` 1) or right (−1).
   */
  | { readonly kind: "square"; readonly a: string; readonly b: string; readonly at: "a" | "b"; readonly turn: 1 | -1 };

export const TRIANGLE_CENTERS = ["centroid", "circumcenter", "incenter", "orthocenter"] as const;
export type TriangleCenter = (typeof TRIANGLE_CENTERS)[number];

/** How a figure is drawn. Colors are always named in descriptions, never the only cue. */
export interface FigureStyle {
  readonly color: string;
  /** Filled with a see-through tint of its color. */
  readonly filled: boolean;
  readonly dashed: boolean;
}

/** Which of a polygon's side lengths (or angles) are written on it: none, all, or only those labeled with text (the unknowns). */
export type LabelsShown = "none" | "all" | "unknown";

/**
 * One measurement's own setting, overriding its polygon's: hidden (a puzzle:
 * "side AB, hidden"), or replaced by text like "x", "?" or "2x+1" (then it no
 * longer follows the shape).
 */
export type LabelOverride = { readonly hidden: true } | { readonly text: string };

/**
 * What's marked on a polygon. Missing (on a polygon from before marks): none
 * of its measurements written, equal marks and letters on.
 */
export interface FigureMarks {
  /** Side lengths written on its sides, centered and set outward. */
  readonly lengths: LabelsShown;
  /** Angles: an arc (a square at 90 degrees) and the degrees inside each corner. */
  readonly angles: LabelsShown;
  /** Each side's own setting, by its index (side 0 runs from corner 0 to corner 1). */
  readonly sideLabels?: Readonly<Record<string, LabelOverride>>;
  /** Each angle's own setting, by its corner's index. */
  readonly angleLabels?: Readonly<Record<string, LabelOverride>>;
  /**
   * How many arcs each angle is marked with, chosen by hand (0: none), by its
   * corner's index; shown whether or not the angles are written. Missing for a
   * corner: as its polygon's angles say (an arc while they're shown, a square at
   * 90 degrees, matching arcs on equal angles).
   */
  readonly angleArcs?: Readonly<Record<string, number>>;
  /**
   * How many tick marks each side has, chosen by hand (0: none), by its index.
   * Missing for a side: ticks only if it's one of a group of equal sides (with equal marks on).
   */
  readonly sideTicks?: Readonly<Record<string, number>>;
  /** Equal sides get matching tick marks, and (where angles are shown) equal angles matching arcs. */
  readonly equalMarks: boolean;
  /** Its corners' letters (A, B, C…) are written beside them. */
  readonly letters: boolean;
  /** What its angles add up to is written in its middle ("Angles add up to 360°"). Missing: not. */
  readonly angleSum?: boolean;
  /** Its area is written in its middle (a square on a triangle's side). Missing: not. */
  readonly areaShown?: boolean;
}

/** The most corners a polygon can have, and the fewest. */
export const POLYGON_MIN = 3;
export const POLYGON_MAX = 12;

/**
 * What a polygon is kept as while its corners are dragged or its measurements
 * typed (docs/geometry-spec.md, section 4.5): a rectangle stays a rectangle.
 */
export const CONSTRAINT_KINDS = [
  "parallelogram",
  "rhombus",
  "rectangle",
  "square",
  "kite",
  "isosceles",
  "equilateral",
  "regular",
  "right",
] as const;
export type ConstraintKind = (typeof CONSTRAINT_KINDS)[number];

export interface FigureConstraint {
  readonly kind: ConstraintKind;
  /**
   * The corner (by index) it's about: an isosceles triangle's corner between
   * its equal sides, a kite's corner between its two shorter equal sides (on
   * its line of symmetry), a right triangle's right angle. Missing for the rest.
   */
  readonly at?: number;
}

/** A shape in a geometry object, made of its points. */
export type Figure =
  | {
      readonly id: string;
      readonly type: "polygon";
      /** Its corners in order, POLYGON_MIN to POLYGON_MAX of them, each a different point. */
      readonly vertexIds: readonly string[];
      readonly style: FigureStyle;
      readonly marks?: FigureMarks;
      /** What it's kept as when it's reshaped. Missing: nothing, each corner moves on its own. */
      readonly constraint?: FigureConstraint;
    }
  | {
      readonly id: string;
      readonly type: "circle";
      readonly centerId: string;
      /** In the geometry's units. */
      readonly radius: number;
      readonly style: FigureStyle;
      /**
       * What's written on it (the owner's request, 2 December 2026): its radius (a line from its center, with its
       * length), its diameter (a line across, with its length), its circumference, its area. Missing: none.
       */
      readonly shows?: readonly CircleMeasure[];
      /** Its center's dot isn't drawn on the board. Missing: it is. */
      readonly centerHidden?: boolean;
      /** Its center's letter isn't written. Missing: it is. */
      readonly letterHidden?: boolean;
    }
  | {
      readonly id: string;
      /** A point on its own: a midpoint constructed, say. */
      readonly type: "point";
      readonly pointId: string;
      readonly style: FigureStyle;
    }
  | {
      readonly id: string;
      /** A segment stops at both points, a ray goes on past `bId`, a line goes on both ways. */
      readonly type: "segment";
      readonly kind: "segment" | "ray" | "line";
      readonly aId: string;
      readonly bId: string;
      readonly style: FigureStyle;
      /** An angle bisector's two halves are marked, each with its arc and degrees. Missing: not. */
      readonly halves?: boolean;
      /** The letters of its two points are written. Missing: hidden (a line is drawn bare, as on a worksheet). */
      readonly lettersShown?: boolean;
      /** Its two points are drawn as dots on the board. Missing: hidden. (In Geometry mode they're always drawn, to grab it by.) */
      readonly pointsShown?: boolean;
    };

/**
 * A geometry object: polygons, circles and segments to build, measure, label
 * and reshape, on a blank, dotted or gridded background. Its own units are
 * square (a unit is as wide as it is tall), so shapes keep their true angles.
 */
export interface Geometry extends ObjectBase {
  readonly type: "geometry";
  /** Its box on the board (top-left at `position`), in board units. */
  readonly size: Size;
  /** Board units per unit of its own: how far it's zoomed in. */
  readonly unit: number;
  /** The point (in its own units) at the middle of its box: where its view is. */
  readonly center: Point;
  readonly background: GeoBackground;
  /**
   * Every corner and center its figures use. (Not `points`, which shapes and
   * drawings use for plain positions, so a patch can't mix the two up.)
   */
  readonly geoPoints: readonly GeoPoint[];
  /** Its shapes, bottom first. */
  readonly figures: readonly Figure[];
  /**
   * Dragged corners snap to whole-number side lengths (the Integer sides
   * switch); holding Ctrl (⌘) while dragging turns every snap off. Missing: off.
   */
  readonly wholeSides?: boolean;
  /** Dragged corners snap so their angle is a whole number of degrees (Integer angles). Missing: off. */
  readonly wholeAngles?: boolean;
  /** Corners snap to gridline crossings close to them (Snap to grid). Missing: on; only `false` is kept. */
  readonly gridSnap?: boolean;
  /** Corners and new points snap to other shapes' edges close to them (Snap to edges). Missing: on; only `false` is kept. */
  readonly edgeSnap?: boolean;
  /** The unit its lengths are in ("cm"), for perimeters, areas and descriptions. Missing: none. */
  readonly lengthUnit?: LengthUnit;
  /** Each point's coordinates are written beside it. Missing: not. */
  readonly showCoordinates?: boolean;
  /** The x and y axes (x = 0 and y = 0) are drawn dark and thick, on any background. Missing: not. */
  readonly axesBold?: boolean;
  /**
   * Its background (grid or dots) is drawn on the board too, not only in Geometry mode (the owner's request,
   * 30 November 2026). Missing: only in Geometry mode.
   */
  readonly backgroundOnBoard?: boolean;
  /** How big its letters and measurements are written, in board units. Missing: the default. */
  readonly textSize?: number;
  /**
   * What's shown where lines cross (math/geoCrossings.ts): each angle or length cut off, by its key. Missing for
   * one: nothing but a grey + in Geometry mode.
   */
  readonly crossingMarks?: Readonly<Record<string, CrossingMark>>;
}

/** What one angle (or length) where lines cross shows. */
export interface CrossingMark {
  /** Its value is written: its degrees, or its length. */
  readonly value?: true;
  /** Text written in its place ("x", "2x+1"), instead of its value. */
  readonly text?: string;
  /** How many arcs (or tick marks), chosen by hand (0: none). Missing: an arc while it's shown, no ticks. */
  readonly marks?: number;
}

/** What a circle can have written on it, in this order. */
export const CIRCLE_MEASURES = ["radius", "diameter", "circumference", "area"] as const;
export type CircleMeasure = (typeof CIRCLE_MEASURES)[number];

/** The most arcs (or ticks) one angle (or side) can be marked with by hand. */
export const MAX_HAND_MARKS = 3;

/** Units a geometry's lengths can be in. */
export const LENGTH_UNITS = ["mm", "cm", "m", "km", "in", "ft", "yd", "mi"] as const;
export type LengthUnit = (typeof LENGTH_UNITS)[number];

/** A picture pasted or dropped on the board (or added from a file). */
export interface Picture extends ObjectBase {
  readonly type: "image";
  /** Its box on the board (top-left at `position`). */
  readonly size: Size;
  /** The picture itself, as a data: URL (PNG, JPEG, GIF, WebP or SVG). */
  readonly src: string;
  /** What it shows, for screen readers and read-aloud (its "alt text"). Empty until someone writes it. */
  readonly alt: string;
}

/**
 * A frame: a named box that holds other objects together (Excalidraw's "Wrap
 * selection in frame"). What's in it is marked by their `frameId`. Moving it
 * moves them; deleting it leaves them on the board, as Excalidraw does.
 * Its `label` is the name written above it on the board.
 */
export interface Frame extends ObjectBase {
  readonly type: "frame";
  /** Its box on the board (top-left at `position`). */
  readonly size: Size;
}

/**
 * A table of values (the owner's request, 30 November 2026; the start of roadmap 2.9): rows and columns
 * of cells, the first row its headings. Columns share its width and rows its height equally.
 */
export interface Table extends ObjectBase {
  readonly type: "table";
  /** Its box on the board (top-left at `position`). */
  readonly size: Size;
  /** Each row's cells, top first, every row as long as the others; the first row holds the headings. */
  readonly cells: readonly (readonly string[])[];
  /** How big its writing is, in board units. */
  readonly fontSize: number;
  /**
   * The graph this table is linked to (Phase 2, step G1): its rows are plotted there. Set and cleared only by
   * the `linkGraph` and `unlinkGraph` commands; missing: not linked. Dropped on load if the graph isn't there.
   */
  readonly graphLink?: ObjectId;
  /**
   * Its y column is worked out from the linked graph's function (Phase 2, step G3): each x typed gets its y, and
   * it changes with the function. True only with a `graphLink`; missing: y is typed.
   */
  readonly fillY?: true;
  /**
   * Which way the variables run (the owner's item 57). Missing: the usual layout, each variable a column headed at
   * the top, its values going down. `"across"`: each variable a row headed at the left, its values going across.
   * `cells` is stored the same either way (first row the headings, each column one variable), so links, ports,
   * plotting and fill keep working; only how the table is drawn, edited and read changes. `size` is the box as shown.
   */
  readonly layout?: "across";
}

/** How many rows and columns a table can have. */
export const TABLE_MAX_ROWS = 50;
export const TABLE_MAX_COLUMNS = 12;

/** The three kinds of algebra tile: a unit square (1), a long bar (x) and a big square (x squared). */
export const TILE_KINDS = ["one", "x", "xx"] as const;
export type TileKind = (typeof TILE_KINDS)[number];
/** How many of each kind and sign are on the mat: whole numbers from 0 to TILES_MAX. */
export interface TileCounts {
  readonly one: number;
  readonly negOne: number;
  readonly x: number;
  readonly negX: number;
  readonly xx: number;
  readonly negXx: number;
}
/** The most of one kind and sign on a set of tiles (past that the set would fill the board). */
export const TILES_MAX = 20;
export const NO_TILES: TileCounts = { one: 0, negOne: 0, x: 0, negX: 0, xx: 0, negXx: 0 };

/** A tile's sign. */
export type TileSign = "positive" | "negative";

/**
 * One tile on a mat (roadmap 2.26, Track O): its kind and sign, its top left corner in tile units from the mat's
 * top left, and whether it lies turned a quarter (an x tile up and down instead of across).
 */
export interface TilePiece {
  readonly kind: TileKind;
  readonly sign: TileSign;
  readonly x: number;
  readonly y: number;
  readonly turned: boolean;
}
/** The most tiles a mat holds in all (past that it would be unreadable); more that arrive from elsewhere are dropped on load. */
export const TILE_PIECES_MAX = 240;
/** How a mat is used: a plain work area, an equation (two zones split by an = line) or an area-model frame. */
export const TILE_LAYOUTS = ["plain", "equation", "area"] as const;
export type TileLayout = (typeof TILE_LAYOUTS)[number];

/**
 * A mat of algebra tiles (roadmap 2.26, Track O): a work area that moves and resizes on the board, with tiles
 * each in a place of their own. The expression is what is on the mat; the counts are worked out from the pieces
 * (`tileCountsOf` in src/doc/tilePieces.ts). `pieces` maps a tile's id to the tile, and is stored one key for each
 * tile (src/doc/ydoc.ts), so two people moving different tiles at once both keep their move. `unit` is the side of
 * the 1 tile in board units; `size` is the mat's area, in board units.
 */
export interface Tiles extends ObjectBase {
  readonly type: "tiles";
  readonly pieces: Readonly<Record<string, TilePiece>>;
  readonly matLayout: TileLayout;
  /** The one letter the tiles stand for (x unless it was linked to an equation in another letter). */
  readonly variable?: string;
  readonly unit: number;
  readonly size: Size;
  /** An equation mat: where its = line is, in tile units from the mat's left. A tile whose middle is left of it is on the left side. */
  readonly equalsX?: number;
  /** An area frame: where the inside begins, in tile units from the mat's top left (the factors lie along the top and left edges). */
  readonly frameAt?: { readonly x: number; readonly y: number };
  /**
   * An equation mat kept equal to an equation: the equation (LaTeX) the two sides must stay equivalent to, which
   * moves on each time they do. When they stop being equivalent the mat shows ≠.
   */
  readonly balancedFrom?: string;
  /** Before Track O: the equation this mat was made from or written to. It is now a link (`connections.ts`); this is only read from old boards. */
  readonly equation?: ObjectId;
}

/** What a student has put in the X-box's four boxes (a missing one is empty). */
export interface XBoxEntries {
  /** The top box: the product of the number in front of x² and the number on its own. */
  readonly top?: number;
  /** The bottom box: the number in front of x. */
  readonly bottom?: number;
  /** The left and right boxes: two numbers that multiply to the top and add to the bottom. */
  readonly left?: number;
  readonly right?: number;
}
/** The biggest number a box holds. */
export const XBOX_MAX = 9999;

/**
 * A guided X-box for factoring a x² + b x + c (roadmap 2.10, Track B step B3): the four boxes are filled in by the
 * student, each checked against the quadratic (src/doc/xbox.ts, with the solver confirming the factored form).
 * `unit` is the size of one box side in board units.
 */
export interface XBox extends ObjectBase {
  readonly type: "xbox";
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly entries: XBoxEntries;
  readonly unit: number;
  /** The equation it was made from or written to (a soft link: if that equation is gone it just isn't linked). */
  readonly equation?: ObjectId;
}

/** One finished line of a calculator: what was typed and its result as shown ("1.5e12"). */
export interface CalculatorLine {
  readonly expr: string;
  readonly result: string;
}

/**
 * A scientific calculator (roadmap 2.15, Track F): a short history of lines and the line being typed, worked out by
 * src/math/calculate.ts. `unit` is the height of one line of its display in board units.
 */
export interface Calculator extends ObjectBase {
  readonly type: "calculator";
  readonly angle: "degrees" | "radians";
  readonly lines: readonly CalculatorLine[];
  readonly input: string;
  readonly unit: number;
}

/** The three kinds of box a grid math cell is: math (LaTeX), a sign (+ − = × ÷ and the like) or a short word. */
export const GRID_CELL_KINDS = ["math", "sign", "text"] as const;
export type GridCellKind = (typeof GRID_CELL_KINDS)[number];

/** The signs that have a box to themselves (grid math, decision 1). Stored as these characters. */
export const GRID_SIGNS = ["+", "\u2212", "=", "\u00d7", "\u00f7", "<", ">", "\u2264", "\u2265", "\u2260"] as const;

/** Limits that keep a grid math block a sensible size (and a file from elsewhere from making a huge one). */
export const GRID_MATH_MAX_ROWS = 60;
export const GRID_MATH_MAX_CELLS = 40;
export const GRID_MATH_MAX_SPAN = 8;
export const GRID_MATH_MAX_CONTENT = 400;

/** One box of grid math, or the run of boxes (`span`, at least 1) a term too wide for one box takes. */
export interface GridCell {
  /** Stable, so a cell keeps its identity as boxes before it are added or taken away. */
  readonly id: string;
  readonly kind: GridCellKind;
  /** LaTeX for math, the sign for a sign, the words for text. Empty: a box with nothing in it yet. */
  readonly content: string;
  /** How many boxes wide, 1 to GRID_MATH_MAX_SPAN. */
  readonly span: number;
}

/**
 * One row of boxes. `key` is a fractional index (as an object's `z` is): rows sort by it, so two people adding a row
 * at once both keep theirs and neither disturbs the other's. A row's height is worked out from its tallest box.
 */
export interface GridRow {
  readonly id: string;
  readonly key: string;
  readonly cells: readonly GridCell[];
}

/**
 * Grid math (Track P, roadmap 2.27; the owner's wish from ModMath): math written one term and one sign to a box of the
 * board's grid, so it is easier to read and stays lined up. `position` is a corner of the box grid (a multiple of
 * `box`); `box` is the width and height of one box in board units, fixed when the block is made from the text size
 * then in use, so it looks the same to everyone sharing the board. Its size is worked out from its rows (see
 * src/doc/gridMath.ts), so it is never stored.
 */
export interface GridMath extends ObjectBase {
  readonly type: "gridMath";
  readonly box: Size;
  /** Named `gridRows`, not `rows`, because a system already has `rows` and the two would clash in `ObjectPatch`. */
  readonly gridRows: readonly GridRow[];
}

/** A new question box's size, and the least one can be made, in board units. */
export const QUESTION_DEFAULT_SIZE: Size = { width: 440, height: 380 };
export const QUESTION_MIN_SIZE: Size = { width: 240, height: 160 };

/**
 * A question box (Phase 3, C1): a frame for one question of a class assignment, holding its place, size and page and
 * the question's id, and nothing else. No words, choices, settings, answers or key are ever in the board: the numbers
 * differ between students, and a key must never reach one. What shows in it comes from outside (questionSlot.ts).
 * It is never turned, and its name is the app's own ("Question 2").
 */
export interface QuestionBox extends ObjectBase {
  readonly type: "question";
  readonly questionId: string;
  readonly size: Size;
}

/**
 * A sticker (Phase 3, Q4c): one of a few fixed things a teacher says about a piece of work (stickers.ts). It holds
 * which, and its frame: no words of its own, and it is never turned.
 */
export interface Sticker extends ObjectBase {
  readonly type: "sticker";
  /** Named `sticker`, not `kind`, because a shape already has `kind` and the two would clash in `ObjectPatch`. */
  readonly sticker: StickerKind;
  readonly size: Size;
}

export type DocObject =
  | TextBlock
  | Note
  | GlossaryCard
  | Shape
  | Freehand
  | Equation
  | System
  | Graph
  | Geometry
  | Picture
  | Frame
  | Table
  | Tiles
  | XBox
  | Calculator
  | GridMath
  | QuestionBox
  | Sticker;
export type ObjectType = DocObject["type"];

/** One page of a board (roadmap 2.12): a lesson is a set of them. */
export interface Page {
  readonly id: ObjectId;
  /** What it's called ("Warm-up"). Empty means "name it from its place": Page 2. */
  readonly name: string;
}

/** The only page of a board with no `pages`, and where an object with no `page` is. */
export const DEFAULT_PAGE_ID = "page-1";
/** The longest a page's name is. */
export const PAGE_NAME_MAX = 80;
/** The most pages a board has (past that a board is too much to switch between by listening). */
export const PAGES_MAX = 100;

/**
 * One end of a link (Track N, roadmap 2.22): an object, and for a graph's function its id, or for a table's
 * column its number (0 is the first, the x column; the first row holds the headings).
 */
export interface Port {
  readonly object: ObjectId;
  /** A graph's function: the id in its `functions`. */
  readonly function?: string;
  /** A table's column, counted from 0. */
  readonly column?: number;
}

/**
 * A link joins two ports, one of only three kinds (see `connections.ts`): an equation to a graph, a graph's function
 * to a table column (which it fills), a table column to a graph (which plots its rows). Set and cleared only by the
 * `connect` and `disconnect` commands.
 */
export interface Link {
  readonly from: Port;
  readonly to: Port;
}

/** How many links a board can have. */
export const LINKS_MAX = 500;

export interface WorkspaceDocument {
  readonly schemaVersion: 1;
  readonly objects: Readonly<Record<ObjectId, DocObject>>;
  /** Stacking order, bottom first. Also the reading order in the outline. */
  readonly order: readonly ObjectId[];
  /**
   * The pages, in order. Missing: one page, the default (a board saved before pages, or with one unnamed page);
   * a board with one page is always saved without the list (see `withPages`).
   */
  readonly pages?: readonly Page[];
  /**
   * The links (Track N), keyed by `linkKey`, so two devices making the same link make one. Missing: none. A link
   * whose either end is gone is dropped (`dropBrokenLinks`).
   */
  readonly links?: Readonly<Record<string, Link>>;
}

const DEFAULT_PAGES: readonly Page[] = [{ id: DEFAULT_PAGE_ID, name: "" }];

/** The board's pages, always at least one: a board with no `pages` has the default page. */
export function pagesOf(doc: Pick<WorkspaceDocument, "pages">): readonly Page[] {
  return doc.pages && doc.pages.length > 0 ? doc.pages : DEFAULT_PAGES;
}

/** The document with these pages: none stored when they are just the default page (the form old boards have). */
export function withPages(doc: WorkspaceDocument, pages: readonly Page[]): WorkspaceDocument {
  const { pages: _was, ...rest } = doc;
  const plain = pages.length === 0 || (pages.length === 1 && pages[0]!.id === DEFAULT_PAGE_ID && pages[0]!.name === "");
  return plain ? rest : { ...rest, pages };
}

/** The page an object is shown on: its own if the board has it, else the first. */
export function pageOf(doc: Pick<WorkspaceDocument, "pages">, obj: Pick<DocObject, "page">): ObjectId {
  const pages = pagesOf(doc);
  const wanted = obj.page ?? DEFAULT_PAGE_ID;
  return pages.some((p) => p.id === wanted) ? wanted : pages[0]!.id;
}

/** What a page is called aloud: its name, or "Page 2" (its place) when it has none. */
export function pageName(doc: Pick<WorkspaceDocument, "pages">, id: ObjectId): string {
  const pages = pagesOf(doc);
  const at = pages.findIndex((p) => p.id === id);
  if (at < 0) return "Page";
  const name = pages[at]!.name.trim();
  return name || `Page ${at + 1}`;
}

type Editable<T> = Partial<Omit<T, "id" | "type">>;

/**
 * Fields a command may change on an object. `id` and `type` never change.
 * `frameId: null` takes an object out of its frame, and `link: null` its link away.
 */
export type ObjectPatch = Omit<
  Editable<TextBlock> &
    Editable<Note> &
    Editable<GlossaryCard> &
    Editable<Shape> &
    Editable<Freehand> &
    Editable<Equation> &
    Editable<System> &
    Editable<Graph> &
    Editable<Geometry> &
    Editable<Picture> &
    Editable<Frame> &
    Editable<Table> &
    Editable<Tiles> &
    Editable<XBox> &
    Editable<Calculator> &
    Editable<GridMath> &
    Editable<QuestionBox>,
  "frameId" | "link" | "locked" | "onBackground"
> & {
  readonly frameId?: ObjectId | null;
  readonly link?: string | null;
  readonly locked?: true | null;
  readonly onBackground?: true | null;
};

export function isBoxKind(kind: ShapeKind): kind is BoxKind {
  return (BOX_KINDS as readonly string[]).includes(kind);
}

export function isLineKind(kind: ShapeKind): kind is LineKind {
  return (LINE_KINDS as readonly string[]).includes(kind);
}

/** A table or equation without its graph link (and a table's fill, which only means something with one). */
export function withoutGraphLink(obj: DocObject): DocObject {
  if (obj.type !== "table" && obj.type !== "equation" && obj.type !== "system") return obj;
  const { graphLink: _link, ...rest } = obj as DocObject & { graphLink?: ObjectId; fillY?: true };
  const { fillY: _fill, ...bare } = rest as typeof rest & { fillY?: true };
  return bare as DocObject;
}

export function emptyDocument(): WorkspaceDocument {
  return { schemaVersion: 1, objects: {}, order: [] };
}

/**
 * The object with this id, if the document has one. Objects are kept in a plain record, so `objects[id]`
 * would find what every object inherits for ids like "valueOf" or "constructor"; ids can be any string
 * (a file from elsewhere, another device), so they're only ever looked up as the record's own entries.
 */
export function objectOf(doc: Pick<WorkspaceDocument, "objects">, id: ObjectId): DocObject | undefined {
  return Object.hasOwn(doc.objects, id) ? doc.objects[id] : undefined;
}

/**
 * Puts an object into a record by its id, as an own entry even for "__proto__" (which plain assignment
 * would take as the record's prototype).
 */
export function setObject(objects: Record<ObjectId, DocObject>, id: ObjectId, object: DocObject): void {
  Object.defineProperty(objects, id, { value: object, enumerable: true, writable: true, configurable: true });
}
