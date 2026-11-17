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
}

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

export type DocObject = TextBlock | Shape | Freehand | Equation | Graph | Picture;
export type ObjectType = DocObject["type"];

export interface WorkspaceDocument {
  readonly schemaVersion: 1;
  readonly objects: Readonly<Record<ObjectId, DocObject>>;
  /** Stacking order, bottom first. Also the reading order in the outline. */
  readonly order: readonly ObjectId[];
}

type Editable<T> = Partial<Omit<T, "id" | "type">>;

/** Fields a command may change on an object. `id` and `type` never change. */
export type ObjectPatch = Editable<TextBlock> &
  Editable<Shape> &
  Editable<Freehand> &
  Editable<Equation> &
  Editable<Graph> &
  Editable<Picture>;

export function isBoxKind(kind: ShapeKind): kind is BoxKind {
  return (BOX_KINDS as readonly string[]).includes(kind);
}

export function isLineKind(kind: ShapeKind): kind is LineKind {
  return (LINE_KINDS as readonly string[]).includes(kind);
}

export function emptyDocument(): WorkspaceDocument {
  return { schemaVersion: 1, objects: {}, order: [] };
}
