import { graphLineWidth, graphTextSize, numberLineRow } from "../../doc/factories";
import type { Graph, Viewport } from "../../doc/types";
import { niceStep } from "../../math/numberLine";

/**
 * How big each part is drawn, in board units, from the graph's line width and
 * number size: the answer's line, its dots, the ticks, and the room at each end
 * of the line for its arrows.
 */
function sizesFor(lineWidth: number, textSize: number) {
  const dot = 3.5 + lineWidth * 0.7;
  return {
    axis: Math.max(1.5, lineWidth * 0.4),
    answer: lineWidth + 1,
    dot,
    text: textSize,
    tick: textSize * 0.35,
    end: Math.max(22, dot * 2.2 + 8),
    /** Labeled numbers at least this far apart, so they don't run together. */
    labelGap: textSize * 1.9,
  };
}

/** How many lines are drawn, and which one placed pieces go on. */
export function numberLineRowsFor(functions: number, pieces: number, piecesRow = false) {
  const extra = functions > 0 && (pieces > 0 || piecesRow);
  return { count: Math.max(1, functions + (extra ? 1 : 0)), pieces: functions > 0 ? functions : 0 };
}

/**
 * Where everything is drawn on a number line `size` board units big with
 * `rows` lines: the room at each end for arrows, where each number is across
 * it, where each row's line is down it, and how big dots and lines are.
 */
export function numberLineGeometry(
  graph: Partial<Pick<Graph, "lineWidth" | "textSize">>,
  view: Pick<Viewport, "xMin" | "xMax">,
  size: { width: number; height: number },
  rows: number,
) {
  const textSize = graphTextSize(graph);
  // Rows too short for their numbers (more typed than the box has grown for yet,
  // or the box made smaller) are drawn smaller, so they never run into each other.
  const fit = size.height ? Math.min(1, size.height / rows / numberLineRow(textSize)) : 1;
  const sizes = sizesFor(graphLineWidth(graph) * fit, textSize * fit);
  const { width, height } = size;
  const span = view.xMax - view.xMin;
  const drawn = width > 2 * sizes.end && height > 0 && span > 0;
  const perUnit = (width - 2 * sizes.end) / span;
  const rowHeight = height / rows;
  // Each row: a number written above a dot, the line, and the numbers under it, centred in the row.
  const above = sizes.text * 0.9 + 5 + sizes.dot;
  const below = Math.max(sizes.dot, sizes.tick) + 4 + sizes.text;
  return {
    ...sizes,
    drawn,
    perUnit,
    /** Where a number is across the line. */
    x: (v: number) => sizes.end + (v - view.xMin) * perUnit,
    /** The number at a place across the line. */
    value: (px: number) => view.xMin + (px - sizes.end) / perUnit,
    /** Where a row's line is down the box. */
    rowY: (index: number) => index * rowHeight + Math.max(0, (rowHeight - above - below) / 2) + above,
  };
}

/**
 * How far apart a number line's labeled numbers and its ticks are, for one
 * drawn `perUnit` board units to 1, with labels at least `labelGap` apart:
 * labels at a tidy step, ticks at it or a finer one (what pieces snap to).
 */
export function numberLineSteps(perUnit: number, labelGap: number): { label: number; tick: number } {
  if (!(perUnit > 0) || !Number.isFinite(perUnit)) return { label: 1, tick: 1 };
  const label = niceStep(labelGap / perUnit);
  const mantissa = Math.round(label / 10 ** Math.floor(Math.log10(label)));
  // Ticks for each whole number between labels 2 or 5 apart; halves between labels 1 apart, given room.
  const finer = mantissa === 1 ? label / 2 : label / mantissa;
  return { label, tick: finer * perUnit >= (mantissa === 1 ? 30 : 10) ? Number(finer.toPrecision(12)) : label };
}
