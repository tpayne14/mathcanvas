/**
 * The progress graph, as SVG text made here: the results, the goal line from the start to the target, labelled axes
 * and a description in words. The three kinds of mark differ in shape (circle, square, triangle) and the two lines in
 * dashes, so color is never the only cue and it reads in black and white.
 */
import { dayNumber, formatDate, fromDayNumber, shortDate } from "./dates";
import { duration, formatValue, measureMax, type Datum } from "./numbers";
import { escapeXml } from "./text";
import { HELP_LEVELS, HELP_WORDS, type DateRange, type GoalInput, type Measure } from "./types";

export interface GraphData {
  goal: GoalInput;
  data: Datum[];
  range: DateRange;
}

export interface GraphOptions {
  /** "screen" follows the theme through the design tokens; "print" is black on white. */
  theme?: "screen" | "print";
  iep?: boolean;
  /** Draw at the size it is shown, so the text stays its own size. */
  width?: number;
  height?: number;
  /** For the ids of the title and description, where a page holds more than one graph. */
  idPrefix?: string;
}

export function axisName(measure: Measure): string {
  return {
    percent: "Percent correct",
    count: "Number correct",
    rubric: "Rubric points",
    help: "Help needed",
    time: "Time taken",
  }[measure.kind];
}

/** The graph in words, for a screen reader and for outputs without a picture. */
export function graphSummary({ goal, data }: GraphData, { iep = false }: GraphOptions = {}): string {
  const { measure, start, target } = goal;
  const results = data.length
    ? `Results: ${data.map((d) => `${formatDate(d.at)}, ${formatValue(measure, d.value)}`).join("; ")}.`
    : "No results in these dates.";
  return (
    `${axisName(measure)} over time. ${results} ${iep ? "Goal line" : "The goal line"} goes from ` +
    `${formatValue(measure, start.value)} on ${formatDate(start.at)} to ${formatValue(measure, target.value)} ` +
    `on ${formatDate(target.by)}.`
  );
}

/** A top for the axis of time: 1, 2 or 5 times a power of ten, or whole minutes. */
function niceTop(value: number): number {
  if (value <= 0) return 60;
  if (value > 60 && value <= 3600) return Math.ceil(value / 60) * 60;
  const unit = 10 ** Math.floor(Math.log10(value));
  return ([1, 2, 5, 10].find((m) => m * unit >= value) ?? 10) * unit;
}

interface Scale {
  top: number;
  ticks: { value: number; label: string }[];
}

function scaleOf(measure: Measure, values: number[]): Scale {
  if (measure.kind === "help") {
    return {
      top: HELP_LEVELS.length - 1,
      ticks: HELP_LEVELS.map((level, value) => ({ value, label: HELP_WORDS[level] })),
    };
  }
  const max = measureMax(measure) ?? niceTop(Math.max(0, ...values));
  const top = measure.kind === "percent" || measure.kind === "time" ? max : Math.max(max, ...values);
  const ticks = [0, 1, 2, 3, 4].map((i) => {
    const value = (top * i) / 4;
    const label =
      measure.kind === "percent"
        ? `${Math.round(value)}%`
        : measure.kind === "time"
          ? duration(value)
              .replace(/ seconds?/, " s")
              .replace(/ minutes?/, " min")
          : `${Math.round(value * 10) / 10}`;
    return { value, label };
  });
  return { top, ticks };
}

const n = (value: number) => Math.round(value * 100) / 100;

/** One element of the drawing. A screen makes these into its own elements; `graphSvg` writes them as SVG text. */
export interface SvgNode {
  tag: "svg" | "title" | "desc" | "text" | "line" | "circle" | "rect" | "path" | "polyline";
  attrs: Record<string, string | number>;
  /** Words, or the elements inside. */
  body?: string | SvgNode[];
}

function write({ tag, attrs, body }: SvgNode): string {
  const open = `<${tag}${Object.entries(attrs)
    .map(([name, value]) => ` ${name}="${escapeXml(String(value))}"`)
    .join("")}`;
  if (body === undefined) return `${open}/>`;
  return `${open}>${typeof body === "string" ? escapeXml(body) : body.map(write).join("")}</${tag}>`;
}

export function graphSvg(graph: GraphData, options: GraphOptions = {}): string {
  return write(graphNodes(graph, options));
}

export function graphNodes(graph: GraphData, options: GraphOptions = {}): SvgNode {
  const { theme = "screen", iep = false, height = 360, idPrefix = "report-graph" } = options;
  // Narrower than this, the labels would run into each other.
  const width = Math.max(360, options.width ?? 640);
  const { goal, data, range } = graph;
  const { measure, start, target } = goal;
  const print = theme === "print";
  const fg = print ? "#000000" : "var(--mc-fg)";
  const series = print ? "#000000" : "var(--mc-accent)";
  const grid = print ? "#bbbbbb" : "var(--mc-line)";
  const font = print ? "sans-serif" : "var(--mc-font)";

  const finite = (v: number) => (Number.isFinite(v) ? v : 0);
  const scale = scaleOf(measure, [...data.map((d) => d.value), start.value, target.value].map(finite));
  const left = measure.kind === "help" ? 204 : measure.kind === "time" ? 124 : 76;

  // The key, above the plot, on as many rows as the width needs.
  const names = ["Results", iep ? "Baseline" : "Start", iep ? "Goal criterion" : "Target", "Goal line"];
  const keys: { name: string; x: number; y: number }[] = [];
  let next = 8;
  let row = 18;
  for (const name of names) {
    // A mark, a space and about 9 pixels a letter.
    const wide = 46 + name.length * 9;
    if (next > 8 && next + wide > width) {
      next = 8;
      row += 24;
    }
    keys.push({ name, x: next, y: row });
    next += wide;
  }
  const box = { x0: left, x1: width - 20, y0: row + 26, y1: height - 56 };

  const days = [range.from, range.to, start.at, target.by, ...data.map((d) => d.at)]
    .map(dayNumber)
    .filter((d) => Number.isFinite(d));
  const first = days.length ? Math.min(...days) : 0;
  const last = Math.max(first + 1, ...days);
  const x = (date: string) => {
    const day = dayNumber(date);
    return n(box.x0 + ((Number.isFinite(day) ? day - first : 0) / (last - first)) * (box.x1 - box.x0));
  };
  // Help is drawn with no help at the top, so that up is better there too.
  const y = (value: number) => {
    const part = Math.min(1, Math.max(0, finite(value) / scale.top));
    const up = measure.kind === "help" ? 1 - part : part;
    return n(box.y1 - up * (box.y1 - box.y0));
  };

  type Extra = SvgNode["attrs"];
  const text = (tx: number, ty: number, body: string, extra: Extra = {}): SvgNode => ({
    tag: "text",
    attrs: { x: n(tx), y: n(ty), fill: fg, "font-family": font, "font-size": 16, ...extra },
    body,
  });
  const line = (x1: number, y1: number, x2: number, y2: number, color: string, extra: Extra = {}): SvgNode => ({
    tag: "line",
    attrs: { x1, y1, x2, y2, stroke: color, "stroke-width": 2, ...extra },
  });
  const circle = (cx: number, cy: number): SvgNode => ({ tag: "circle", attrs: { cx, cy, r: 6, fill: series } });
  // Open, and wider than a result's circle, so a result on the start shows inside it.
  const square = (cx: number, cy: number): SvgNode => ({
    tag: "rect",
    attrs: { x: n(cx - 9), y: n(cy - 9), width: 18, height: 18, fill: "none", stroke: fg, "stroke-width": 2 },
  });
  const triangle = (cx: number, cy: number): SvgNode => ({
    tag: "path",
    attrs: { d: `M${cx} ${n(cy - 8)}L${n(cx + 8)} ${n(cy + 6)}L${n(cx - 8)} ${n(cy + 6)}Z`, fill: fg },
  });

  const parts: SvgNode[] = [];
  for (const tick of scale.ticks) {
    parts.push(line(box.x0, y(tick.value), box.x1, y(tick.value), grid, { "stroke-opacity": 0.8 }));
    parts.push(text(box.x0 - 10, y(tick.value) + 5, tick.label, { "text-anchor": "end" }));
  }
  parts.push(line(box.x0, box.y1, box.x1, box.y1, fg), line(box.x0, box.y0, box.x0, box.y1, fg));

  const years = fromDayNumber(first).slice(0, 4) !== fromDayNumber(last).slice(0, 4);
  const count = Math.max(2, Math.min(5, Math.floor((box.x1 - box.x0) / (years ? 150 : 100)) + 1));
  const dates = [
    ...new Set(Array.from({ length: count }, (_, i) => Math.round(first + ((last - first) * i) / (count - 1)))),
  ];
  dates.forEach((day, i) => {
    const date = fromDayNumber(day);
    const anchor = i === 0 ? "start" : i === dates.length - 1 ? "end" : "middle";
    parts.push(text(x(date), box.y1 + 22, shortDate(date, years), { "text-anchor": anchor }));
  });
  parts.push(text((box.x0 + box.x1) / 2, box.y1 + 44, "Date", { "text-anchor": "middle" }));
  const mid = (box.y0 + box.y1) / 2;
  parts.push(text(18, mid, axisName(measure), { "text-anchor": "middle", transform: `rotate(-90 18 ${n(mid)})` }));

  const from = { x: x(start.at), y: y(start.value) };
  const to = { x: x(target.by), y: y(target.value) };
  parts.push(line(from.x, from.y, to.x, to.y, fg, { "stroke-dasharray": "8 6" }));
  if (data.length > 1) {
    const path = data.map((d) => `${x(d.at)},${y(d.value)}`).join(" ");
    parts.push({ tag: "polyline", attrs: { points: path, fill: "none", stroke: series, "stroke-width": 3 } });
  }
  parts.push(triangle(to.x, to.y), ...data.map((d) => circle(x(d.at), y(d.value))), square(from.x, from.y));

  type Key = (typeof keys)[number];
  const [results, begin, aim, goalLine] = keys as [Key, Key, Key, Key];
  parts.push(circle(results.x + 8, results.y), text(results.x + 22, results.y + 5, results.name));
  parts.push(square(begin.x + 10, begin.y), text(begin.x + 26, begin.y + 5, begin.name));
  parts.push(triangle(aim.x + 10, aim.y), text(aim.x + 24, aim.y + 5, aim.name));
  parts.push(line(goalLine.x, goalLine.y, goalLine.x + 30, goalLine.y, fg, { "stroke-dasharray": "8 6" }));
  parts.push(text(goalLine.x + 36, goalLine.y + 5, goalLine.name));

  const title = `${iep ? "Progress toward the annual goal" : "Progress"}: ${axisName(measure)}`;
  return {
    tag: "svg",
    attrs: {
      xmlns: "http://www.w3.org/2000/svg",
      viewBox: `0 0 ${width} ${height}`,
      width,
      height,
      role: "img",
      "aria-labelledby": `${idPrefix}-title ${idPrefix}-desc`,
    },
    body: [
      { tag: "title", attrs: { id: `${idPrefix}-title` }, body: title },
      { tag: "desc", attrs: { id: `${idPrefix}-desc` }, body: graphSummary(graph, options) },
      ...parts,
    ],
  };
}
