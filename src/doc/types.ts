/**
 * The document model. This, not the canvas, is the source of truth
 * (SPEC.md section 3, principle 1). Every view (canvas, outline, audio) renders from
 * these plain, serializable objects, and every change goes through a Command.
 */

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
}

export interface TextBlock extends ObjectBase {
  readonly type: "text";
  readonly text: string;
  readonly fontSize: number;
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
}

export interface Freehand extends ObjectBase {
  readonly type: "freehand";
  /** Bounding box of `points`. */
  readonly size: Size;
  /** Pen path relative to `position`, first point is (0, 0). */
  readonly points: readonly Point[];
}

export interface Equation extends ObjectBase {
  readonly type: "equation";
  /** The equation as LaTeX. MathJSON is derived from it when needed. */
  readonly latex: string;
  readonly fontSize: number;
  /** The steps written solving it step by step, shown under it. Missing: none yet. */
  readonly solving?: Solving;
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
}

/** One curve on a graph, e.g. "y=2x+1" or "f(x)=mx+b", as LaTeX. */
export interface GraphFunction {
  readonly id: string;
  readonly latex: string;
  readonly color: string;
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
}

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

export type DocObject = TextBlock | Shape | Freehand | Equation | Graph | Picture | Frame;
export type ObjectType = DocObject["type"];

export interface WorkspaceDocument {
  readonly schemaVersion: 1;
  readonly objects: Readonly<Record<ObjectId, DocObject>>;
  /** Stacking order, bottom first. Also the reading order in the outline. */
  readonly order: readonly ObjectId[];
}

type Editable<T> = Partial<Omit<T, "id" | "type">>;

/**
 * Fields a command may change on an object. `id` and `type` never change.
 * `frameId: null` takes an object out of its frame, and `link: null` its link away.
 */
export type ObjectPatch = Omit<
  Editable<TextBlock> &
    Editable<Shape> &
    Editable<Freehand> &
    Editable<Equation> &
    Editable<Graph> &
    Editable<Picture> &
    Editable<Frame>,
  "frameId" | "link"
> & { readonly frameId?: ObjectId | null; readonly link?: string | null };

export function isBoxKind(kind: ShapeKind): kind is BoxKind {
  return (BOX_KINDS as readonly string[]).includes(kind);
}

export function isLineKind(kind: ShapeKind): kind is LineKind {
  return (LINE_KINDS as readonly string[]).includes(kind);
}

export function emptyDocument(): WorkspaceDocument {
  return { schemaVersion: 1, objects: {}, order: [] };
}
