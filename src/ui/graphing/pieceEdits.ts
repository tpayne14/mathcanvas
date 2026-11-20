/**
 * What Interactive graphing does to a graph's pieces, as plain functions: a
 * new piece from a tool, a piece with one part dragged (snapped), a piece
 * restyled, and what each change is called when it's announced.
 */
import { FUNCTION_COLORS, nextPieceColor } from "../../doc/factories";
import type { PiecesChange } from "../../doc/mathActions";
import type { GraphingCommand } from "../../voice/graphingCommands";
import { BLACK, colorName } from "../../doc/palette";
import type { Graph, GraphLine, GraphPoint, GraphRegion, NumberLinePiece, Point, Viewport } from "../../doc/types";
import { formatNumber, formatPair, listPhrase } from "../../math/format";
import { nextPointName } from "../../math/graph";
import {
  coloredCount,
  endOpen,
  freePoint,
  freeShift,
  freeValue,
  linesOf,
  newLinePoints,
  numberLinePiecesOf,
  pieceNames,
  regionsOf,
  samePoint,
  segmentSpan,
  shiftWithin,
  snapPoint,
  snapToStep,
  startingGap,
  tidy,
  WHOLE,
  type Grid,
} from "../../math/pieces";

/** The colors a piece can be: the graph's own function colors, and black. */
export const PIECE_COLORS: readonly string[] = [...FUNCTION_COLORS, BLACK.value];

/** What can be placed on the coordinate plane. */
export const PLANE_TOOLS = [
  "closedPoint",
  "openPoint",
  "line",
  "dashedLine",
  "segment",
  "dashedSegment",
  "shade",
] as const;
/** What can be placed on a number line. */
export const LINE_TOOLS = ["closedPoint", "openPoint", "lineSegment", "ray"] as const;
export type PieceTool = (typeof PLANE_TOOLS)[number] | (typeof LINE_TOOLS)[number];
export type GraphingTool = "select" | "pan" | PieceTool;

/** Which part of a piece is held: a point, one end of a line or segment, or the whole thing. */
export type Part = "point" | "a" | "b" | "from" | "to" | "at" | "body";

/** Every piece on a graph, wherever it's kept. */
export interface Pieces {
  readonly plotPoints: readonly GraphPoint[];
  readonly plotLines: readonly GraphLine[];
  readonly shadedRegions: readonly GraphRegion[];
  readonly numberLinePieces: readonly NumberLinePiece[];
}

export function piecesOf(g: Graph): Pieces {
  return {
    plotPoints: g.plotPoints,
    plotLines: linesOf(g),
    shadedRegions: regionsOf(g),
    numberLinePieces: numberLinePiecesOf(g),
  };
}

/** One piece, tagged with which list it's in. */
export type Piece =
  | { readonly list: "plotPoints"; readonly value: GraphPoint }
  | { readonly list: "plotLines"; readonly value: GraphLine }
  | { readonly list: "shadedRegions"; readonly value: GraphRegion }
  | { readonly list: "numberLinePieces"; readonly value: NumberLinePiece };

export function findPiece(pieces: Pieces, id: string): Piece | null {
  const point = pieces.plotPoints.find((p) => p.id === id);
  if (point) return { list: "plotPoints", value: point };
  const line = pieces.plotLines.find((p) => p.id === id);
  if (line) return { list: "plotLines", value: line };
  const region = pieces.shadedRegions.find((p) => p.id === id);
  if (region) return { list: "shadedRegions", value: region };
  const placed = pieces.numberLinePieces.find((p) => p.id === id);
  if (placed) return { list: "numberLinePieces", value: placed };
  return null;
}

/** The pieces with one replaced (or added, if it's new), and the change to save. */
export function withPiece(pieces: Pieces, piece: Piece): { pieces: Pieces; change: PiecesChange } {
  const list = pieces[piece.list] as readonly { id: string }[];
  const next = list.some((p) => p.id === piece.value.id)
    ? list.map((p) => (p.id === piece.value.id ? piece.value : p))
    : [...list, piece.value];
  return { pieces: { ...pieces, [piece.list]: next }, change: { [piece.list]: next } };
}

export function withoutPiece(pieces: Pieces, piece: Piece): { pieces: Pieces; change: PiecesChange } {
  const next = (pieces[piece.list] as readonly { id: string }[]).filter((p) => p.id !== piece.value.id);
  return { pieces: { ...pieces, [piece.list]: next }, change: { [piece.list]: next } };
}

/** The pieces with several replaced (each in its own list), and the one change to save for them all. */
export function withPieces(pieces: Pieces, list: readonly Piece[]): { pieces: Pieces; change: PiecesChange } {
  let next = pieces;
  let change: PiecesChange = {};
  for (const piece of list) {
    const step = withPiece(next, piece);
    next = step.pieces;
    change = { ...change, ...step.change };
  }
  return { pieces: next, change };
}

/** The pieces without several, and the one change to save. */
export function withoutPieces(pieces: Pieces, list: readonly Piece[]): { pieces: Pieces; change: PiecesChange } {
  let next = pieces;
  let change: PiecesChange = {};
  for (const piece of list) {
    const step = withoutPiece(next, piece);
    next = step.pieces;
    change = { ...change, ...step.change };
  }
  return { pieces: next, change };
}

/** Where a piece is marked on the graph: a point, a line's two points, a region's point, a number line's ends. */
export function anchorsOf(piece: Piece): Point[] {
  switch (piece.list) {
    case "plotPoints":
      return [{ x: piece.value.x, y: piece.value.y }];
    case "plotLines":
      return [piece.value.a, piece.value.b];
    case "shadedRegions":
      return [piece.value.at];
    case "numberLinePieces": {
      const p = piece.value;
      return p.kind === "segment"
        ? [
            { x: p.from, y: 0 },
            { x: p.to, y: 0 },
          ]
        : [{ x: p.at, y: 0 }];
    }
  }
}

/** Every piece on a graph, in the order they're listed. */
export function allPieces(pieces: Pieces): Piece[] {
  return [
    ...pieces.shadedRegions.map((value): Piece => ({ list: "shadedRegions", value })),
    ...pieces.plotLines.map((value): Piece => ({ list: "plotLines", value })),
    ...pieces.plotPoints.map((value): Piece => ({ list: "plotPoints", value })),
    ...pieces.numberLinePieces.map((value): Piece => ({ list: "numberLinePieces", value })),
  ];
}

// ---------------------------------------------------------------- new pieces

/**
 * A new piece from a tool, held at `at` (graph units, before snapping). On a
 * number line (`numberLine`) only `at.x` counts. `id` is the new piece's id.
 * It snaps to the gridlines the graph shows (`grid`: whole numbers unless it's
 * zoomed); without `snap` (Ctrl held), it goes just where it's held.
 */
export function newPiece(
  tool: PieceTool,
  at: Point,
  g: Graph,
  view: Viewport,
  id: string,
  numberLine: boolean,
  snap = true,
  grid: Grid = WHOLE,
): Piece {
  const color = nextPieceColor(coloredCount(g));
  const x = snap ? snapToStep(at.x, view.xMin, view.xMax, grid.x) : freeValue(at.x, view.xMin, view.xMax);
  switch (tool) {
    case "closedPoint":
    case "openPoint": {
      const open = tool === "openPoint";
      if (numberLine) return { list: "numberLinePieces", value: { id, kind: "point", at: x, open, color } };
      const p = snap ? snapPoint(at, view, grid) : freePoint(at, view);
      const name = nextPointName(g.plotPoints.map((q) => q.name));
      return { list: "plotPoints", value: { id, name, x: p.x, y: p.y, open, color, hideName: true } };
    }
    case "line":
    case "dashedLine":
    case "segment":
    case "dashedSegment": {
      const { a, b } = newLinePoints(snap ? snapPoint(at, view, grid) : freePoint(at, view), view, grid);
      const kind = tool === "line" || tool === "dashedLine" ? "line" : "segment";
      const dashed = tool === "dashedLine" || tool === "dashedSegment";
      return { list: "plotLines", value: { id, kind, a, b, dashed, color } };
    }
    case "shade":
      return { list: "shadedRegions", value: { id, at: roundPoint(at), color } };
    case "lineSegment": {
      // The finger holds the left end; the right one a few gridlines along (2 on a new
      // number line), or back that far if that's off the line.
      const gap = startingGap(grid.x, view.xMax - view.xMin);
      const high = Math.floor(view.xMax / grid.x + 1e-9) * grid.x;
      const [from, to] = x + gap <= high + 1e-9 ? [x, tidy(x + gap)] : [tidy(x - gap), x];
      return {
        list: "numberLinePieces",
        value: { id, kind: "segment", from, to, fromOpen: false, toOpen: false, color },
      };
    }
    case "ray":
      return { list: "numberLinePieces", value: { id, kind: "ray", at: x, open: false, toward: "right", color } };
  }
}

const round2 = (n: number) => {
  const r = Math.round(n * 100) / 100;
  return r === 0 ? 0 : r;
};
const roundPoint = (p: Point): Point => ({ x: round2(p.x), y: round2(p.y) });

// ---------------------------------------------------------------- moving

/**
 * A piece with one part dragged from `start` to `now` (graph units, the
 * pointer's own place, not snapped): points snap to the gridlines the graph
 * shows (`grid`), a whole line or segment moves a gridline at a time, and
 * shading moves freely. A move that would put a line's two points (or a
 * segment's two ends) together is left out. Without `snap` (Ctrl held),
 * everything moves freely, to the view's free step.
 */
export function movedPiece(
  piece: Piece,
  part: Part,
  start: Point,
  now: Point,
  view: Viewport,
  snap = true,
  grid: Grid = WHOLE,
): Piece {
  const steps = snap
    ? {
        dx: tidy(Math.round((now.x - start.x) / grid.x) * grid.x),
        dy: tidy(Math.round((now.y - start.y) / grid.y) * grid.y),
      }
    : { dx: freeShift(now.x - start.x, view.xMin, view.xMax), dy: freeShift(now.y - start.y, view.yMin, view.yMax) };
  const place = (p: Point) => (snap ? snapPoint(p, view, grid) : freePoint(p, view));
  switch (piece.list) {
    case "plotPoints": {
      const p = place(now);
      return { ...piece, value: { ...piece.value, x: p.x, y: p.y } };
    }
    case "plotLines": {
      const line = piece.value;
      if (part === "a" || part === "b") {
        const p = place(now);
        const other = part === "a" ? line.b : line.a;
        if (samePoint(p, other)) return piece;
        return { ...piece, value: { ...line, [part]: p } };
      }
      const { dx, dy } = shiftWithin([line.a, line.b], steps.dx, steps.dy, view, snap ? grid : null);
      const shift = (p: Point) => ({ x: tidy(p.x + dx), y: tidy(p.y + dy) });
      return { ...piece, value: { ...line, a: shift(line.a), b: shift(line.b) } };
    }
    case "shadedRegions": {
      const at = piece.value.at;
      const x = Math.min(view.xMax, Math.max(view.xMin, at.x + now.x - start.x));
      const y = Math.min(view.yMax, Math.max(view.yMin, at.y + now.y - start.y));
      return { ...piece, value: { ...piece.value, at: roundPoint({ x, y }) } };
    }
    case "numberLinePieces": {
      const placed = piece.value;
      const x = snap ? snapToStep(now.x, view.xMin, view.xMax, grid.x) : freeValue(now.x, view.xMin, view.xMax);
      if (placed.kind === "point") return { ...piece, value: { ...placed, at: x } };
      if (placed.kind === "ray") return { ...piece, value: { ...placed, at: x } };
      if (part === "from" || part === "to") {
        const other = part === "from" ? placed.to : placed.from;
        if (x === other) return piece;
        // Dragged past the other end: the ends swap, each keeping its own dot.
        const ends = [
          { at: x, open: part === "from" ? placed.fromOpen : placed.toOpen },
          { at: other, open: part === "from" ? placed.toOpen : placed.fromOpen },
        ].sort((p, q) => p.at - q.at);
        return {
          ...piece,
          value: { ...placed, from: ends[0]!.at, to: ends[1]!.at, fromOpen: ends[0]!.open, toOpen: ends[1]!.open },
        };
      }
      const { dx } = shiftWithin(
        [
          { x: placed.from, y: 0 },
          { x: placed.to, y: 0 },
        ],
        steps.dx,
        0,
        { ...view, yMin: -1, yMax: 1 },
        snap ? { x: grid.x, y: 1 } : null,
      );
      return { ...piece, value: { ...placed, from: tidy(placed.from + dx), to: tidy(placed.to + dx) } };
    }
  }
}

/**
 * A piece moved from the keyboard (arrow keys), `dx` and `dy` gridlines (of
 * `grid`): a point or end, or the whole thing, kept on the view.
 */
export function nudgedPiece(
  piece: Piece,
  part: Part,
  dx: number,
  dy: number,
  view: Viewport,
  grid: Grid = WHOLE,
): Piece {
  const from = partPoint(piece, part);
  return movedPiece(piece, part, from, { x: from.x + dx * grid.x, y: from.y + dy * grid.y }, view, true, grid);
}

/** Where a part of a piece is, in graph units (a number line's y is 0). */
export function partPoint(piece: Piece, part: Part): Point {
  switch (piece.list) {
    case "plotPoints":
      return { x: piece.value.x, y: piece.value.y };
    case "plotLines": {
      const { a, b } = piece.value;
      if (part === "a") return a;
      if (part === "b") return b;
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
    case "shadedRegions":
      return piece.value.at;
    case "numberLinePieces": {
      const placed = piece.value;
      if (placed.kind !== "segment") return { x: placed.at, y: 0 };
      if (part === "from") return { x: placed.from, y: 0 };
      if (part === "to") return { x: placed.to, y: 0 };
      return { x: (placed.from + placed.to) / 2, y: 0 };
    }
  }
}

// ---------------------------------------------------------------- words

/** A piece's name, as the details panel and descriptions call it: "point A", "Line 1", "Ray 2". */
export function pieceName(pieces: Pieces, piece: Piece): string {
  if (piece.list === "plotPoints") return `point ${piece.value.name}`;
  return pieceNames(pieces).get(piece.value.id) ?? "the piece";
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Where a piece is, in words: "(2, 3)", "(0, 0) and (2, 2)", "from 2 to 5". */
export function whereIs(piece: Piece): string {
  switch (piece.list) {
    case "plotPoints":
      return formatPair(piece.value.x, piece.value.y);
    case "plotLines": {
      const { a, b } = piece.value;
      return `${formatPair(a.x, a.y)} and ${formatPair(b.x, b.y)}`;
    }
    case "shadedRegions":
      return `around ${formatPair(piece.value.at.x, piece.value.at.y)}`;
    case "numberLinePieces": {
      const p = piece.value;
      if (p.kind === "segment") return `from ${formatNumber(p.from)} to ${formatNumber(p.to)}`;
      if (p.kind === "ray") return `from ${formatNumber(p.at)} to the ${p.toward}`;
      return formatNumber(p.at);
    }
  }
}

/** What kind of piece it is, in words, with its look: "an open point", "a dashed segment". */
export function kindWords(piece: Piece): string {
  switch (piece.list) {
    case "plotPoints":
      return piece.value.open ? "an open point" : "a closed point";
    case "plotLines":
      return `a ${piece.value.dashed ? "dashed" : "solid"} ${piece.value.kind}`;
    case "shadedRegions":
      return "shading";
    case "numberLinePieces": {
      const p = piece.value;
      if (p.kind === "point") return p.open ? "an open point" : "a closed point";
      return p.kind === "segment" ? "a segment" : "a ray";
    }
  }
}

export function addedLabel(piece: Piece, graphName: string): string {
  switch (piece.list) {
    case "plotPoints":
      return `Added ${kindWords(piece)} at ${whereIs(piece)} to ${graphName}`;
    case "plotLines":
      // A segment runs between its two points; a whole line goes on through them.
      return `Added ${kindWords(piece)} ${piece.value.kind === "segment" ? "between" : "through"} ${whereIs(piece)} to ${graphName}`;
    case "shadedRegions":
      return `Shaded a region ${whereIs(piece)} on ${graphName}`;
    case "numberLinePieces":
      return piece.value.kind === "point"
        ? `Added ${kindWords(piece)} at ${whereIs(piece)} to ${graphName}`
        : `Added ${kindWords(piece)} ${whereIs(piece)} to ${graphName}`;
  }
}

export function movedLabel(pieces: Pieces, piece: Piece): string {
  const name = pieceName(pieces, piece);
  switch (piece.list) {
    case "plotPoints":
    case "plotLines":
      return `Moved ${name} to ${whereIs(piece)}`;
    case "shadedRegions":
      return `Moved ${name} to ${whereIs(piece)}`;
    case "numberLinePieces": {
      const p = piece.value;
      if (p.kind === "point") return `Moved ${name} to ${whereIs(piece)}`;
      if (p.kind === "ray") return `${name} now starts at ${formatNumber(p.at)}`;
      return `${name} now goes ${whereIs(piece)}`;
    }
  }
}

export function removedLabel(pieces: Pieces, piece: Piece): string {
  return `Removed ${pieceName(pieces, piece)}`;
}

/** What kind of piece it is, in one word or two: "point", "segment", "shaded region". */
function kindName(piece: Piece): string {
  switch (piece.list) {
    case "plotPoints":
      return "point";
    case "plotLines":
      return piece.value.kind;
    case "shadedRegions":
      return "shaded region";
    case "numberLinePieces":
      return piece.value.kind;
  }
}

/** A few pieces at once, in words: "3 points", "2 pieces". */
export function groupName(list: readonly Piece[]): string {
  const kinds = new Set(list.map(kindName));
  return `${list.length} ${kinds.size === 1 ? `${[...kinds][0]}s` : "pieces"}`;
}

/** Several pieces, by name when there are only a few: "point A, Line 1 and Ray 2", or "6 pieces". */
export function piecesNamed(pieces: Pieces, list: readonly Piece[]): string {
  return list.length <= 4 ? listPhrase(list.map((p) => pieceName(pieces, p))) : groupName(list);
}

export function removedManyLabel(pieces: Pieces, list: readonly Piece[]): string {
  return list.length === 1 ? removedLabel(pieces, list[0]!) : `Removed ${piecesNamed(pieces, list)}`;
}

/** What's said when pieces are selected together: "Selected point A and Line 1". */
export function selectedLabel(pieces: Pieces, list: readonly Piece[]): string {
  return `Selected ${piecesNamed(pieces, list)}`;
}

/** A piece with its look or color changed, and what that's called. */
export type Restyle =
  | { readonly open: boolean }
  | { readonly dashed: boolean }
  | { readonly kind: "line" | "segment" }
  | { readonly color: string }
  | { readonly fromOpen: boolean }
  | { readonly toOpen: boolean }
  | { readonly aOpen: boolean }
  | { readonly bOpen: boolean }
  | { readonly toward: "left" | "right" };

export function restyled(piece: Piece, change: Restyle): Piece {
  return { ...piece, value: { ...piece.value, ...change } } as Piece;
}

export function restyleLabel(pieces: Pieces, piece: Piece, change: Restyle): string {
  const name = pieceName(pieces, piece);
  const Name = capital(name);
  if ("color" in change) return `Made ${name} ${colorName(change.color)}`;
  if ("open" in change) return `Made ${name} ${change.open ? "an open circle" : "a closed dot"}`;
  if ("dashed" in change) return `Made ${name} ${change.dashed ? "dashed" : "solid"}`;
  if ("kind" in change) return `${Name} is now ${change.kind === "line" ? "a whole line" : "a segment"}`;
  if ("fromOpen" in change) return `Made the left end of ${name} ${change.fromOpen ? "open" : "closed"}`;
  if ("toOpen" in change) return `Made the right end of ${name} ${change.toOpen ? "open" : "closed"}`;
  if ("aOpen" in change) return `Made the first point of ${name} ${change.aOpen ? "open" : "closed"}`;
  if ("bOpen" in change) return `Made the second point of ${name} ${change.bOpen ? "open" : "closed"}`;
  return `${Name} now points ${change.toward}`;
}

/** Several pieces restyled at once (from their shared options), and what that's called. */
export function restyleManyLabel(pieces: Pieces, list: readonly Piece[], change: Restyle): string {
  if (list.length === 1) return restyleLabel(pieces, list[0]!, change);
  const name = groupName(list);
  if ("color" in change) return `Made ${name} ${colorName(change.color)}`;
  if ("open" in change) return `Made ${name} ${change.open ? "open circles" : "closed dots"}`;
  if ("dashed" in change) return `Made ${name} ${change.dashed ? "dashed" : "solid"}`;
  if ("kind" in change) return `Made ${name} ${change.kind === "line" ? "whole lines" : "segments"}`;
  if ("fromOpen" in change) return `Made the left ends of ${name} ${change.fromOpen ? "open" : "closed"}`;
  if ("toOpen" in change) return `Made the right ends of ${name} ${change.toOpen ? "open" : "closed"}`;
  if ("aOpen" in change) return `Made the first points of ${name} ${change.aOpen ? "open" : "closed"}`;
  if ("bOpen" in change) return `Made the second points of ${name} ${change.bOpen ? "open" : "closed"}`;
  return `${capital(name)} now point ${change.toward}`;
}

/** A part of a piece in words, for its handle's name: "Point A, closed, at (2, 3)". */
export function partLabel(pieces: Pieces, piece: Piece, part: Part): string {
  const name = capital(pieceName(pieces, piece));
  const at = (p: Point) => formatPair(p.x, p.y);
  switch (piece.list) {
    case "plotPoints":
      return `${name}, ${piece.value.open ? "open" : "closed"}, at ${at(partPoint(piece, part))}`;
    case "plotLines": {
      const line = piece.value;
      const style = `${line.dashed ? "dashed" : "solid"} ${line.kind === "line" ? "line" : "segment"}`;
      // A segment's ends say whether they're open, as a number line's do.
      const look = (end: "a" | "b") => (line.kind === "segment" ? (endOpen(line, end) ? ", open" : ", closed") : "");
      if (part === "a") return `First point of ${name}${look("a")}, at ${at(line.a)}`;
      if (part === "b") return `Second point of ${name}${look("b")}, at ${at(line.b)}`;
      if (line.kind === "segment") return `${name}, ${style}, ${segmentSpan(line)}`;
      return `${name}, ${style}, through ${at(line.a)} and ${at(line.b)}`;
    }
    case "shadedRegions":
      return `${name}, ${colorName(piece.value.color)}`;
    case "numberLinePieces": {
      const p = piece.value;
      if (p.kind === "point") return `${name}, ${p.open ? "open" : "closed"}, at ${formatNumber(p.at)}`;
      if (p.kind === "ray")
        return `${name}, ${p.open ? "open" : "closed"} at ${formatNumber(p.at)}, pointing ${p.toward}`;
      if (part === "from") return `Left end of ${name}, ${p.fromOpen ? "open" : "closed"}, at ${formatNumber(p.from)}`;
      if (part === "to") return `Right end of ${name}, ${p.toOpen ? "open" : "closed"}, at ${formatNumber(p.to)}`;
      return `${name}, from ${formatNumber(p.from)} to ${formatNumber(p.to)}`;
    }
  }
}

// ---------------------------------------------------------------- said aloud

/** A piece said aloud ("add a closed point at 2, 3"): exactly where it was said, not snapped. */
export function spokenPiece(
  command: Extract<GraphingCommand, { kind: "point" | "line" | "lineSegment" | "ray" | "shadeAt" | "shadeSide" }>,
  g: Graph,
  id: string,
  numberLine: boolean,
): Piece | { error: string } {
  const color = nextPieceColor(coloredCount(g));
  switch (command.kind) {
    case "point": {
      const open = command.open;
      if (numberLine)
        return { list: "numberLinePieces", value: { id, kind: "point", at: round2(command.at[0]!), open, color } };
      const [x, y] = command.at.map(round2) as [number, number];
      const name = nextPointName(g.plotPoints.map((q) => q.name));
      return { list: "plotPoints", value: { id, name, x, y, open, color, hideName: true } };
    }
    case "line":
      return {
        list: "plotLines",
        value: {
          id,
          kind: command.shape,
          a: roundPoint(command.a),
          b: roundPoint(command.b),
          dashed: command.dashed,
          color,
        },
      };
    case "lineSegment":
      return {
        list: "numberLinePieces",
        value: {
          id,
          kind: "segment",
          from: round2(command.from),
          to: round2(command.to),
          fromOpen: false,
          toOpen: false,
          color,
        },
      };
    case "ray":
      return {
        list: "numberLinePieces",
        value: { id, kind: "ray", at: round2(command.at), open: command.open, toward: command.toward, color },
      };
    case "shadeAt":
      return { list: "shadedRegions", value: { id, at: roundPoint(command.at), color } };
    case "shadeSide": {
      const lines = linesOf(g).filter((l) => l.kind === "line");
      const line = command.line === null ? lines.at(-1) : lines[command.line - 1];
      if (!line) {
        return {
          error: lines.length
            ? `There's no line ${command.line}. There ${lines.length === 1 ? "is 1 line" : `are ${lines.length} lines`}.`
            : "Place a whole line first, then say which side of it to shade.",
        };
      }
      const middle = { x: (line.a.x + line.b.x) / 2, y: (line.a.y + line.b.y) / 2 };
      const vertical = line.a.x === line.b.x;
      const horizontal = line.a.y === line.b.y;
      const side = command.side;
      if ((side === "above" || side === "below") && vertical)
        return { error: "That line goes straight up and down: say left of or right of it." };
      if ((side === "left of" || side === "right of") && horizontal)
        return { error: "That line goes straight across: say above or below it." };
      const at =
        side === "above" || side === "below"
          ? { x: middle.x, y: middle.y + (side === "above" ? 1 : -1) }
          : { x: middle.x + (side === "right of" ? 1 : -1), y: middle.y };
      return { list: "shadedRegions", value: { id, at: roundPoint(at), color } };
    }
  }
}
