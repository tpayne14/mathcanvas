import { STICKER_SIZE, type StickerKind } from "./stickers";
import { nanoid } from "nanoid";
import { parametersFor, parameterValues } from "../math/graph";
import { numberLineRange, showsNumberLine } from "../math/numberLine";
import { sizeOfPoints } from "./geometry";
import { DEFAULT_TILE_UNIT } from "./tiles";
import { defaultMatSize, migrateTiles } from "./tilePieces";
import { DEFAULT_CALCULATOR_UNIT } from "./calculator";
import { DEFAULT_XBOX_UNIT } from "./xbox";
import { STROKE_COLORS } from "./palette";
import {
  isLineKind,
  type Equation,
  type Frame,
  type Freehand,
  type FigureStyle,
  type Geometry,
  type GeoBackground,
  type Graph,
  type GraphDisplay,
  type GraphFunction,
  type ObjectStyle,
  type Picture,
  type Point,
  type Note,
  type GlossaryCard,
  GLOSSARY_CARD_DEFAULT_FONT_SIZE,
  GLOSSARY_CARD_DEFAULT_WIDTH,
  type NoteColor,
  type Sticker,
  NOTE_DEFAULT_SIZE,
  type Shape,
  type ShapeKind,
  type Size,
  type System,
  type SystemFunction,
  type Table,
  type TileCounts,
  type TileLayout,
  type Tiles,
  type XBox,
  type Calculator,
  type CalculatorLine,
  type XBoxEntries,
  NO_TILES,
  type TextBlock,
  type Viewport,
  QUESTION_DEFAULT_SIZE,
  type QuestionBox,
} from "./types";

export const DEFAULT_STYLE: ObjectStyle = {
  stroke: STROKE_COLORS[0]!.value,
  fill: null,
  strokeWidth: 1.5,
};

export const DEFAULT_FONT_SIZE = 28;
/** A sticky note's writing is smaller than a text box's: a note holds a few lines. */
export const DEFAULT_NOTE_FONT_SIZE = 22;
export const DEFAULT_BOX_SIZE: Size = { width: 160, height: 100 };
export const DEFAULT_LINE_LENGTH = 160;

export function newId(): string {
  return nanoid(12);
}

export function createText(init: {
  text: string;
  position: Point;
  fontSize?: number;
  label?: string;
  id?: string;
}): TextBlock {
  return {
    id: init.id ?? newId(),
    type: "text",
    position: init.position,
    rotation: 0,
    label: init.label ?? "",
    style: DEFAULT_STYLE,
    text: init.text,
    fontSize: init.fontSize ?? DEFAULT_FONT_SIZE,
  };
}

export function createNote(init: {
  text?: string;
  position: Point;
  color?: NoteColor;
  fontSize?: number;
  size?: Size;
  label?: string;
  id?: string;
}): Note {
  return {
    id: init.id ?? newId(),
    type: "note",
    position: init.position,
    rotation: 0,
    label: init.label ?? "",
    style: DEFAULT_STYLE,
    text: init.text ?? "",
    fontSize: init.fontSize ?? DEFAULT_NOTE_FONT_SIZE,
    size: init.size ?? { width: NOTE_DEFAULT_SIZE, height: NOTE_DEFAULT_SIZE },
    color: init.color ?? "yellow",
  };
}

export function createGlossaryCard(init: {
  term: string;
  position: Point;
  width?: number;
  fontSize?: number;
  label?: string;
  id?: string;
}): GlossaryCard {
  return {
    id: init.id ?? newId(),
    type: "glossaryCard",
    position: init.position,
    rotation: 0,
    label: init.label ?? "",
    style: DEFAULT_STYLE,
    term: init.term,
    width: init.width ?? GLOSSARY_CARD_DEFAULT_WIDTH,
    fontSize: init.fontSize ?? GLOSSARY_CARD_DEFAULT_FONT_SIZE,
  };
}

export function createShape(init: {
  kind: ShapeKind;
  position: Point;
  size?: Size;
  points?: readonly Point[];
  text?: string;
  label?: string;
  style?: Partial<ObjectStyle>;
  id?: string;
}): Shape {
  const style = { ...DEFAULT_STYLE, ...init.style };
  if (isLineKind(init.kind)) {
    const points = init.points ?? [
      { x: 0, y: 0 },
      { x: init.size?.width ?? DEFAULT_LINE_LENGTH, y: init.size?.height ?? 0 },
    ];
    return {
      id: init.id ?? newId(),
      type: "shape",
      kind: init.kind,
      position: init.position,
      rotation: 0,
      label: init.label ?? "",
      style: { ...style, fill: null },
      size: sizeOfPoints(points),
      points,
      text: init.text ?? "",
    };
  }
  return {
    id: init.id ?? newId(),
    type: "shape",
    kind: init.kind,
    position: init.position,
    rotation: 0,
    label: init.label ?? "",
    style,
    size: init.size ?? DEFAULT_BOX_SIZE,
    points: [],
    text: init.text ?? "",
  };
}

export function createFreehand(init: {
  position: Point;
  points: readonly Point[];
  label?: string;
  id?: string;
  /** Drawn with the Highlighter. */
  highlighter?: boolean;
}): Freehand {
  return {
    id: init.id ?? newId(),
    type: "freehand",
    position: init.position,
    rotation: 0,
    label: init.label ?? "",
    style: DEFAULT_STYLE,
    size: sizeOfPoints(init.points),
    points: init.points,
    ...(init.highlighter ? { highlighter: true as const } : {}),
  };
}

export const DEFAULT_EQUATION_FONT_SIZE = 32;
export const DEFAULT_GRAPH_SIZE: Size = { width: 360, height: 360 };
export const DEFAULT_VIEWPORT: Viewport = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };

/** Curve colors in order: blue, red, green, purple, orange (named, never the only cue). */
export const FUNCTION_COLORS = ["#1971c2", "#e03131", "#2f9e44", "#9c36b5", "#f08c00"] as const;

/** A new geometry object's box on the board: room for shapes, wider than tall like a page. */
export const DEFAULT_GEOMETRY_SIZE: Size = { width: 480, height: 360 };
/** Board units per unit of a geometry's own, to start with: a 480 by 360 box shows 12 by 9 units. */
export const DEFAULT_GEOMETRY_UNIT = 40;
/** How thick a geometry's shapes are drawn, in board units. */
export const GEOMETRY_LINE_WIDTH = 4;
/** How big a geometry's letters and measurements can be: its "Text size" choices (the letters' size, in board units). */
export const GEOMETRY_TEXT_SIZES = [
  { value: 14, label: "Small" },
  { value: 18, label: "Medium" },
  { value: 24, label: "Large" },
  { value: 32, label: "Largest" },
] as const;
export const DEFAULT_GEOMETRY_TEXT_SIZE = 18;

export function geometryTextSize(geometry: { readonly textSize?: number }): number {
  return geometry.textSize ?? DEFAULT_GEOMETRY_TEXT_SIZE;
}

/** The look of the next shape in a geometry: the next of the function colors, solid, not filled. */
export function nextFigureStyle(figures: number): FigureStyle {
  return { color: nextPieceColor(figures), filled: false, dashed: false };
}

/**
 * A new geometry object, its view centered on the origin (0, 0), so the axes cross in the middle and
 * shapes can go in every direction (the owner's request, 4 December 2026).
 */
export function createGeometry(init: {
  position: Point;
  size?: Size;
  textSize?: number;
  background?: GeoBackground;
  label?: string;
  id?: string;
}): Geometry {
  const size = init.size ?? DEFAULT_GEOMETRY_SIZE;
  const unit = DEFAULT_GEOMETRY_UNIT;
  return {
    id: init.id ?? newId(),
    type: "geometry",
    position: init.position,
    rotation: 0,
    label: init.label ?? "",
    style: DEFAULT_STYLE,
    size,
    unit,
    center: { x: 0, y: 0 },
    background: init.background ?? "grid",
    geoPoints: [],
    figures: [],
    ...(init.textSize !== undefined && init.textSize !== DEFAULT_GEOMETRY_TEXT_SIZE ? { textSize: init.textSize } : {}),
  };
}

/** How big a table's writing is, unless chosen. */
export const DEFAULT_TABLE_FONT_SIZE = 20;
/** A new table's cell, in board units. */
export const TABLE_CELL = { width: 80, height: 36 };

/** A table of values: by default two columns headed x and y, and four rows to fill in. */
export function createTable(init: {
  position: Point;
  rows?: number;
  columns?: number;
  cells?: readonly (readonly string[])[];
  fontSize?: number;
  label?: string;
  id?: string;
}): Table {
  const columns = init.cells?.[0]?.length ?? init.columns ?? 2;
  const rows = init.cells?.length ?? init.rows ?? 5;
  const cells =
    init.cells ??
    Array.from({ length: rows }, (_, r) =>
      Array.from({ length: columns }, (_, c) => (r === 0 ? (columns === 2 ? ["x", "y"][c]! : "") : "")),
    );
  return {
    id: init.id ?? newId(),
    type: "table",
    position: init.position,
    rotation: 0,
    label: init.label ?? "",
    style: DEFAULT_STYLE,
    size: { width: columns * TABLE_CELL.width, height: rows * TABLE_CELL.height },
    cells,
    fontSize: init.fontSize ?? DEFAULT_TABLE_FONT_SIZE,
  };
}

/**
 * A mat of algebra tiles (empty unless `counts` or `pieces` say). `counts` (and `right`, making an equation mat) are
 * laid out in tidy rows, as an old count-only set was; `pieces` are placed as given.
 */
export function createTiles(init: {
  position: Point;
  counts?: Partial<TileCounts>;
  /** An equation mat: the right side (`counts` is the left). */
  right?: Partial<TileCounts>;
  equation?: string;
  matLayout?: TileLayout;
  pieces?: Tiles["pieces"];
  size?: Size;
  equalsX?: number;
  variable?: string;
  unit?: number;
  label?: string;
  id?: string;
}): Tiles {
  const unit = init.unit ?? DEFAULT_TILE_UNIT;
  const hasCounts = Boolean(init.counts) || Boolean(init.right);
  const migrated = hasCounts
    ? migrateTiles({
        counts: { ...NO_TILES, ...init.counts },
        ...(init.right ? { right: { ...NO_TILES, ...init.right } } : {}),
        unit,
      })
    : null;
  const matLayout: TileLayout = init.matLayout ?? migrated?.matLayout ?? "plain";
  const empty = !init.pieces && !migrated;
  const size = init.size ?? (empty || !migrated ? defaultMatSize(unit, matLayout) : migrated.size);
  const equalsX = init.equalsX ?? migrated?.equalsX;
  return {
    id: init.id ?? newId(),
    type: "tiles",
    position: init.position,
    rotation: 0,
    label: init.label ?? "",
    style: DEFAULT_STYLE,
    pieces: init.pieces ?? migrated?.pieces ?? {},
    matLayout,
    ...(init.variable && init.variable !== "x" ? { variable: init.variable } : {}),
    unit,
    size,
    ...(matLayout === "equation" ? { equalsX: equalsX ?? size.width / unit / 2 } : {}),
    ...(matLayout === "area" ? { frameAt: { x: 5, y: 5 } } : {}),
    ...(init.equation ? { equation: init.equation } : {}),
  };
}

/** A guided X-box for a x² + b x + c. */
export function createXBox(init: {
  position: Point;
  a: number;
  b: number;
  c: number;
  entries?: XBoxEntries;
  equation?: string;
  unit?: number;
  label?: string;
  id?: string;
}): XBox {
  return {
    id: init.id ?? newId(),
    type: "xbox",
    position: init.position,
    rotation: 0,
    label: init.label ?? "",
    style: DEFAULT_STYLE,
    a: init.a,
    b: init.b,
    c: init.c,
    entries: init.entries ?? {},
    unit: init.unit ?? DEFAULT_XBOX_UNIT,
    ...(init.equation ? { equation: init.equation } : {}),
  };
}

/** A scientific calculator, empty. */
export function createCalculator(init: {
  position: Point;
  angle?: Calculator["angle"];
  lines?: readonly CalculatorLine[];
  input?: string;
  unit?: number;
  label?: string;
  id?: string;
}): Calculator {
  return {
    id: init.id ?? newId(),
    type: "calculator",
    position: init.position,
    rotation: 0,
    label: init.label ?? "",
    style: DEFAULT_STYLE,
    angle: init.angle ?? "degrees",
    lines: init.lines ?? [],
    input: init.input ?? "",
    unit: init.unit ?? DEFAULT_CALCULATOR_UNIT,
  };
}

/** A picture, its box `size` on the board. */
export function createPicture(init: {
  position: Point;
  src: string;
  size: Size;
  alt?: string;
  label?: string;
  id?: string;
}): Picture {
  return {
    id: init.id ?? newId(),
    type: "image",
    position: init.position,
    rotation: 0,
    label: init.label ?? "",
    style: DEFAULT_STYLE,
    size: init.size,
    src: init.src,
    alt: init.alt ?? "",
  };
}

export function createSticker(init: { position: Point; sticker: StickerKind; size?: Size; id?: string }): Sticker {
  return {
    id: init.id ?? newId(),
    type: "sticker",
    position: init.position,
    rotation: 0,
    label: "",
    style: DEFAULT_STYLE,
    sticker: init.sticker,
    size: init.size ?? STICKER_SIZE,
  };
}

/** A frame: a named box that holds other objects together. Its contents are marked by their `frameId`. */
export function createQuestionBox(init: {
  position: Point;
  questionId: string;
  size?: Size;
  id?: string;
}): QuestionBox {
  return {
    id: init.id ?? newId(),
    type: "question",
    position: init.position,
    rotation: 0,
    label: "",
    style: DEFAULT_STYLE,
    questionId: init.questionId,
    size: init.size ?? QUESTION_DEFAULT_SIZE,
  };
}

export function createFrame(init: { position: Point; size: Size; label?: string; id?: string }): Frame {
  return {
    id: init.id ?? newId(),
    type: "frame",
    position: init.position,
    rotation: 0,
    label: init.label ?? "",
    style: DEFAULT_STYLE,
    size: init.size,
  };
}

export function createEquation(init: {
  latex: string;
  position: Point;
  fontSize?: number;
  label?: string;
  id?: string;
}): Equation {
  return {
    id: init.id ?? newId(),
    type: "equation",
    position: init.position,
    rotation: 0,
    label: init.label ?? "",
    style: DEFAULT_STYLE,
    latex: init.latex,
    fontSize: init.fontSize ?? DEFAULT_EQUATION_FONT_SIZE,
  };
}

export function createSystem(init: {
  /** The LaTeX of each function; two empty ones if none are given. */
  functions?: readonly string[];
  /** The functions with their ids, when they are known already (a system typed on the board); wins over `functions`. */
  rows?: readonly SystemFunction[];
  position: Point;
  fontSize?: number;
  label?: string;
  id?: string;
}): System {
  const latexes = init.functions?.length ? init.functions : ["", ""];
  return {
    id: init.id ?? newId(),
    type: "system",
    position: init.position,
    rotation: 0,
    label: init.label ?? "",
    style: DEFAULT_STYLE,
    rows: init.rows?.length
      ? init.rows.map((r) => ({ id: r.id, latex: r.latex }))
      : latexes.map((latex) => ({ id: newId(), latex })),
    fontSize: init.fontSize ?? DEFAULT_EQUATION_FONT_SIZE,
  };
}

export function createGraphFunction(latex: string, index: number, id?: string): GraphFunction {
  return { id: id ?? newId(), latex, color: FUNCTION_COLORS[index % FUNCTION_COLORS.length]! };
}

/** How thick a graph's curves can be drawn: its "Lines" choices. */
export const GRAPH_LINE_WIDTHS = [
  { value: 2, label: "Thin" },
  { value: 3.5, label: "Medium" },
  { value: 5, label: "Thick" },
  { value: 8, label: "Thickest" },
] as const;
/** How big a graph's numbers can be: its "Numbers" choices. */
export const GRAPH_TEXT_SIZES = [
  { value: 14, label: "Small" },
  { value: 18, label: "Medium" },
  { value: 22, label: "Large" },
  { value: 30, label: "Largest" },
] as const;
export const DEFAULT_GRAPH_LINE_WIDTH = 5;
export const DEFAULT_GRAPH_TEXT_SIZE = 22;

export function graphLineWidth(graph: Pick<Graph, "lineWidth">): number {
  return graph.lineWidth ?? DEFAULT_GRAPH_LINE_WIDTH;
}

export function graphTextSize(graph: Pick<Graph, "textSize">): number {
  return graph.textSize ?? DEFAULT_GRAPH_TEXT_SIZE;
}

/** A number line is at least this wide, so a whole number can be labeled at each tick. */
export const NUMBER_LINE_WIDTH = 560;
/** A new number line placed with a click (its height is then a row for each line it shows). */
export const DEFAULT_NUMBER_LINE_SIZE: Size = { width: NUMBER_LINE_WIDTH, height: 120 };

/** The height of each number line, in board units, for numbers this big: room for numbers above and below it. */
export function numberLineRow(textSize: number): number {
  return Math.round(2.1 * textSize + 32);
}
/** About how tall each slider under a graph is (2rem at the usual text size). */
const SLIDER_ROW = 32;

/** How tall a number line's box is: its `rows` of lines, and its sliders (`slidersHeight`) under them. */
export function numberLineHeight(rows: number, slidersHeight: number, textSize = DEFAULT_GRAPH_TEXT_SIZE): number {
  return Math.max(1, rows) * numberLineRow(textSize) + slidersHeight;
}

/**
 * How many lines a number line draws: one per typed inequality, and one more
 * for what's placed by dragging, if there's anything placed and anything typed.
 * With nothing typed, the one line is where pieces go.
 */
export function numberLineRows(functions: number, pieces: number): number {
  return Math.max(1, functions + (functions > 0 && pieces > 0 ? 1 : 0));
}

/** The color for the next thing placed on a graph: the next of the function colors, after all it already has. */
export function nextPieceColor(count: number): string {
  return FUNCTION_COLORS[count % FUNCTION_COLORS.length]!;
}

/** Estimated height of a graph's sliders, before they're drawn: a row each, and a little padding. */
export function estimatedSlidersHeight(parameters: number): number {
  return parameters ? parameters * SLIDER_ROW + 9 : 0;
}

/**
 * The box and view for a number line of these functions: as wide as `width`
 * (at least NUMBER_LINE_WIDTH), a row tall per function, showing what they mark.
 */
export function numberLineLayout(
  graph: Pick<Graph, "functions" | "parameters" | "viewport"> & Partial<Pick<Graph, "textSize" | "numberLinePieces">>,
  width: number,
  slidersHeight: number,
): Pick<Graph, "size" | "viewport"> {
  const range = numberLineRange(
    graph.functions.map((fn) => fn.latex),
    parameterValues(graph.parameters),
  );
  return {
    size: {
      width: Math.max(width, NUMBER_LINE_WIDTH),
      height: numberLineHeight(
        numberLineRows(graph.functions.length, graph.numberLinePieces?.length ?? 0),
        slidersHeight,
        graphTextSize(graph),
      ),
    },
    viewport: { ...graph.viewport, xMin: range.min, xMax: range.max },
  };
}

/**
 * A new graph. One whose first function is an inequality in one variable
 * (x > 3, 1 < x ≤ 4, |x − 2| ≥ 1) is a number line, unless `display` says otherwise.
 */
export function createGraph(init: {
  position: Point;
  functions?: readonly string[];
  size?: Size;
  viewport?: Viewport;
  display?: GraphDisplay;
  textSize?: number;
  label?: string;
  id?: string;
}): Graph {
  const functions = (init.functions ?? []).map((latex, i) => createGraphFunction(latex, i));
  const graph: Graph = {
    id: init.id ?? newId(),
    type: "graph",
    position: init.position,
    rotation: 0,
    label: init.label ?? "",
    style: DEFAULT_STYLE,
    size: init.size ?? DEFAULT_GRAPH_SIZE,
    functions,
    plotPoints: [],
    parameters: parametersFor(functions, []),
    viewport: init.viewport ?? DEFAULT_VIEWPORT,
    ...(init.textSize !== undefined && init.textSize !== DEFAULT_GRAPH_TEXT_SIZE ? { textSize: init.textSize } : {}),
  };
  // Decided by its first function, once it has one.
  const typed = functions.some((fn) => fn.latex.trim());
  if (!showsNumberLine(init.display, functions)) {
    return init.display || typed ? { ...graph, display: "plane" } : graph;
  }
  const layout = numberLineLayout(graph, graph.size.width, estimatedSlidersHeight(graph.parameters.length));
  return { ...graph, display: "numberLine", ...(init.viewport ? { size: layout.size } : layout) };
}
