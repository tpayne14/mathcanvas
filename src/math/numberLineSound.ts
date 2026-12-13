/**
 * Sounds for the number line (roadmap 2.21, Track L): the math part. A number line is played from left to right
 * across the view: a steady tone where the line is shaded (true), a quiet low hum where it is not, and a mark at
 * each end of a stretch (a bright "ding" for a closed end, a hollow double blip for an open one). The Web Audio part
 * is in src/audio/graphSound.ts. Everything here is also said in words (`describeSolution`), so the sound is never
 * the only way to get the answer.
 */
import type { Graph } from "../doc/types";
import { formatNumber } from "./format";
import { functionName, parameterValues } from "./graph";
import {
  describeSolution,
  parseNumberLine,
  pieceInterval,
  solveNumberLine,
  type Interval,
  type Range,
} from "./numberLine";
import { numberLinePiecesOf } from "./pieces";
import { LOW_HZ, OCTAVES } from "./sonify";

/** One thing on a number line that can be played: a typed inequality, or all the pieces placed by hand. */
export interface NumberLineRow {
  readonly id: string;
  /** "Function 1", "Placed pieces". */
  readonly title: string;
  /** What it is, in words: the inequality as said, or "the pieces you placed". */
  readonly name: string;
  readonly color: string;
  readonly intervals: readonly Interval[];
}

/** The id of the row of pieces placed by hand. */
export const PLACED_ROW = "pieces";

/** The rows a number line has, in the order they are drawn, from what the graph holds and the view it shows. */
export function numberLineRows(
  graph: Pick<Graph, "functions" | "parameters" | "viewport" | "numberLinePieces">,
): NumberLineRow[] {
  const values = parameterValues(graph.parameters);
  const view: Range = { min: graph.viewport.xMin, max: graph.viewport.xMax };
  const rows: NumberLineRow[] = [];
  graph.functions.forEach((fn, index) => {
    const parsed = parseNumberLine(fn.latex);
    if (!parsed.ok) return;
    rows.push({
      id: fn.id,
      title: `Function ${index + 1}`,
      name: functionName(fn),
      color: fn.color,
      intervals: solveNumberLine(parsed, values, view),
    });
  });
  const placed = numberLinePiecesOf(graph);
  if (placed.length) {
    rows.push({
      id: PLACED_ROW,
      title: "Placed pieces",
      name: "the pieces you placed",
      color: placed[0]!.color,
      intervals: placed.map(pieceInterval),
    });
  }
  return rows;
}

/** A mark at the end of a stretch that is in view. */
export interface NumberLineMark {
  /** Where along the walk, 0 (the left of the view) to 1 (the right). */
  readonly at: number;
  /** Where on the number line. */
  readonly value: number;
  /** An open end (not included) is a hollow double blip; a closed one is a bright ding. */
  readonly open: boolean;
}

/** What to play for a number line across a view, as fractions of the walk from left to right. */
export interface NumberLineSweep {
  /** The shaded stretches that are in view, where the steady tone sounds. */
  readonly inside: readonly { readonly from: number; readonly to: number }[];
  /** The ends of the stretches that are in view, in order. A single number is one closed mark. */
  readonly marks: readonly NumberLineMark[];
}

/** The pitch for a place along the walk: low at the left, higher to the right, over the same range as a graph. */
export function pitchAtFraction(fraction: number): number {
  return LOW_HZ * 2 ** (OCTAVES * Math.min(1, Math.max(0, fraction)));
}

/** Where a number is along the walk, or null when it is outside the view. */
function fractionOf(value: number, view: Range): number | null {
  if (!(view.max > view.min)) return null;
  const f = (value - view.min) / (view.max - view.min);
  return f >= -1e-9 && f <= 1 + 1e-9 ? Math.min(1, Math.max(0, f)) : null;
}

/** What to play for these stretches across the view. */
export function numberLineSweep(intervals: readonly Interval[], view: Range): NumberLineSweep {
  const inside: { from: number; to: number }[] = [];
  const marks: NumberLineMark[] = [];
  const span = view.max - view.min;
  for (const i of intervals) {
    const from = Math.max(i.from, view.min);
    const to = Math.min(i.to, view.max);
    if (to > from && span > 0) inside.push({ from: (from - view.min) / span, to: (to - view.min) / span });
    const ends = [
      [i.from, i.fromIncluded],
      [i.to, i.toIncluded],
    ] as const;
    // A single number is one mark, not two.
    for (const [value, included] of i.from === i.to ? [ends[0]] : ends) {
      if (!Number.isFinite(value)) continue;
      const at = fractionOf(value, view);
      if (at === null) continue;
      marks.push({ at, value, open: !included });
    }
  }
  marks.sort((a, b) => a.at - b.at);
  return { inside, marks };
}

/** What a row is, in words, for the button's description and the announcement when it plays. */
export function describeRow(row: NumberLineRow, view: Range): string {
  return describeSolution(row.intervals, "x", view);
}

/** What is said at a place on a number line while stepping along it: where it is, and whether it is shaded. */
export function describeNumberLineAt(intervals: readonly Interval[], x: number): string {
  const at = formatNumber(x);
  const same = (a: number) => Math.abs(a - x) < 1e-9 * (1 + Math.abs(x));
  const holds = intervals.some(
    (i) => (x > i.from && x < i.to) || (same(i.from) && i.fromIncluded) || (same(i.to) && i.toIncluded),
  );
  const ends = intervals.flatMap((i) => [
    ...(same(i.from) ? [{ open: !i.fromIncluded }] : []),
    ...(same(i.to) && i.to !== i.from ? [{ open: !i.toIncluded }] : []),
  ]);
  const mark = ends.length ? (ends.some((e) => !e.open) ? ", closed dot" : ", open circle") : "";
  return `x is ${at}${mark}, ${holds ? "in the solution" : "not in the solution"}`;
}

/** A dot or circle on a number line, to jump to. */
export interface NumberLineStop {
  readonly at: number;
  readonly open: boolean;
  readonly words: string;
}

/** The dots and circles in view, left to right, one for each place ("open circle at 3", "closed dot at -2"). */
export function numberLineStops(intervals: readonly Interval[], view: Range): NumberLineStop[] {
  const stops: NumberLineStop[] = [];
  for (const mark of numberLineSweep(intervals, view).marks) {
    const last = stops[stops.length - 1];
    if (last && Math.abs(last.at - mark.value) < 1e-9 * (1 + Math.abs(mark.value))) continue;
    stops.push({
      at: mark.value,
      open: mark.open,
      words: `${mark.open ? "open circle" : "closed dot"} at ${formatNumber(mark.value)}`,
    });
  }
  return stops;
}
