/**
 * A report as a document: its sections in order, each with its blocks, and the printed, pasted and spreadsheet forms
 * of it (Word is in docx.ts). `buildReport` works out the numbers once; `layoutReport` words them. Whether it is an
 * IEP report is asked for each time it is laid out and is part of neither the input nor the built report.
 */
import { csvCell } from "../../../../shared/roster";
import { dayNumber, formatDate, formatRange, inRange } from "./dates";
import { graphSummary, graphSvg, type GraphData } from "./graph";
import { duration, formatValue, measured, numbersOf, type NowMethod, type Numbers } from "./numbers";
import { summarySentences, supportsSentence, PROGRESS_CODES, type SentenceId, type Wording } from "./sentences";
import { clean, escapeXml } from "./text";
import { HELP_WORDS, type DateRange, type PointInput, type ReportInput, type SampleInput } from "./types";

export const SECTIONS = ["levels", "summary", "graph", "supports", "comments", "samples", "table", "mistakes"] as const;
export type SectionKey = (typeof SECTIONS)[number];
export type Include = Record<SectionKey, boolean>;

export const DEFAULT_INCLUDE: Include = {
  levels: true,
  summary: true,
  graph: true,
  supports: true,
  comments: true,
  samples: false,
  table: true,
  mistakes: false,
};

export interface ReportChoices {
  range: DateRange;
  include?: Partial<Include>;
  now?: NowMethod;
  /** The teacher's own words in place of a sentence; an empty one leaves the sentence out. */
  edits?: Partial<Record<SentenceId, string>>;
}

export interface Report {
  input: ReportInput;
  range: DateRange;
  include: Include;
  edits: Partial<Record<SentenceId, string>>;
  numbers: Numbers;
  /** Every point in the dates, oldest first, those with no value for this measure too. */
  points: PointInput[];
}

export function buildReport(input: ReportInput, choices: ReportChoices): Report {
  const { range, include, now, edits = {} } = choices;
  return {
    input,
    range,
    include: { ...DEFAULT_INCLUDE, ...include },
    edits,
    numbers: numbersOf(input.goal, input.points, range, now),
    points: input.points.filter((p) => inRange(p.at, range)).sort((a, b) => dayNumber(a.at) - dayNumber(b.at)),
  };
}

export type Block =
  | { type: "paragraph"; text: string; sentence?: SentenceId }
  /** With `rowHeads`, the first cell of each row names the row. */
  | { type: "table"; caption: string; head?: string[]; rows: string[][]; rowHeads?: boolean }
  | { type: "list"; items: string[] }
  | { type: "graph"; graph: GraphData }
  | { type: "samples"; samples: SampleInput[] };

export interface Section {
  key: "goal" | SectionKey;
  heading: string;
  blocks: Block[];
}

export interface ReportDocument {
  title: string;
  /** Under the title: who, and which dates. */
  meta: string[];
  sections: Section[];
  iep: boolean;
}

function words(iep: boolean) {
  return {
    title: iep ? "IEP progress report" : "Progress report",
    goal: iep ? "Annual goal" : "Goal",
    levels: iep ? "Present level" : "Start, now and target",
    summary: iep ? "Progress toward the goal" : "Progress",
    graph: "Graph",
    start: iep ? "Baseline" : "Start",
    now: iep ? "Present level" : "Now",
    target: iep ? "Goal criterion" : "Target",
    supports: iep ? "Accommodations used" : "Supports used",
    comments: iep ? "Narrative" : "Comments",
    samples: "Samples of work",
    table: "Every data point",
    mistakes: "Common mistakes",
    student: iep ? "Student" : "Name",
    period: iep ? "Reporting period" : "Dates",
  };
}

/** The data table: the columns that have something in them. */
export function pointsTable(report: Report): { head: string[]; rows: string[][] } {
  const { measure } = report.input.goal;
  const help = report.points.some((p) => p.help) && measure.kind !== "help";
  const time = report.points.some((p) => p.seconds !== undefined) && measure.kind !== "time";
  const note = report.points.some((p) => p.note);
  const head = [
    "Date",
    "Result",
    ...(help ? ["Help"] : []),
    ...(time ? ["Time"] : []),
    ...(note ? ["Note"] : []),
    "From",
  ];
  const rows = report.points.map((p) => [
    formatDate(p.at),
    resultCell(p, report),
    ...(help ? [p.help ? HELP_WORDS[p.help] : ""] : []),
    ...(time ? [p.seconds === undefined ? "" : duration(p.seconds)] : []),
    ...(note ? [p.note ?? ""] : []),
    p.source === "typed" ? "Typed in" : "A question",
  ]);
  return { head, rows };
}

/** A point's result in the goal's units, with what was recorded where that is another number. */
function resultCell(point: PointInput, report: Report): string {
  const { measure } = report.input.goal;
  const value = measured(point, measure);
  const recorded = point.value !== null && point.outOf ? `${point.value} out of ${point.outOf}` : "";
  if (value === null) return recorded;
  const result = formatValue(measure, value);
  return recorded && !result.startsWith(recorded) ? `${result} (${recorded})` : result;
}

export function layoutReport(report: Report, { iep }: Wording): ReportDocument {
  const w = words(iep);
  const { input, numbers, range, include, edits } = report;
  const { goal } = input;
  const context = { input, numbers, range };
  const value = (v: number) => formatValue(goal.measure, v);
  const sections: Section[] = [
    {
      key: "goal",
      heading: w.goal,
      blocks: [
        { type: "paragraph", text: goal.text },
        ...(goal.measure.rows?.length ? [{ type: "list", items: goal.measure.rows } as const] : []),
      ],
    },
  ];
  const add = (key: SectionKey, blocks: Block[], heading: string = w[key]) => {
    if (include[key] && blocks.length) sections.push({ key, heading, blocks });
  };
  /** A sentence with the teacher's words in its place, if they gave any. */
  const sentence = (id: SentenceId, text: string): Block[] => {
    const own = edits[id] ?? text;
    return own.trim() ? [{ type: "paragraph", text: own, sentence: id }] : [];
  };

  const levels = [
    [w.start, value(goal.start.value), formatDate(goal.start.at)],
    [w.now, numbers.now ? value(numbers.now.value) : "No results", numbers.now ? formatDate(numbers.now.at) : ""],
    [w.target, value(goal.target.value), formatDate(goal.target.by)],
  ];
  if (iep) levels.push(["Progress code", PROGRESS_CODES[numbers.status].code, PROGRESS_CODES[numbers.status].words]);
  add("levels", [{ type: "table", caption: w.levels, head: ["", "Result", "Date"], rows: levels, rowHeads: true }]);
  add(
    "summary",
    summarySentences(context, { iep }).flatMap((s) => sentence(s.id, s.text)),
  );
  add("graph", [{ type: "graph", graph: { goal, data: numbers.data, range } }]);
  add("supports", sentence("supports", supportsSentence(context, { iep }).text));
  add(
    "comments",
    input.comments.filter((c) => c.trim()).map((text) => ({ type: "paragraph", text })),
  );
  add("samples", input.samples.length ? [{ type: "samples", samples: input.samples }] : []);
  const table = pointsTable(report);
  add("table", [
    table.rows.length
      ? { type: "table", caption: w.table, ...table }
      : { type: "paragraph", text: "No results in these dates." },
  ]);
  const mistakes = [...input.mistakes].sort((a, b) => b.count - a.count);
  add(
    "mistakes",
    mistakes.length
      ? [{ type: "list", items: mistakes.map((m) => `${m.answer}: ${m.count} ${m.count === 1 ? "time" : "times"}`) }]
      : [],
  );
  return {
    title: w.title,
    meta: [`${w.student}: ${input.student}`, `${w.period}: ${formatRange(range)}`],
    sections,
    iep,
  };
}

/** The address a sample's picture is shown from, or null where what was given isn't a picture. */
export function sampleSource({ svg, picture }: SampleInput): string | null {
  if (picture && /^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/.test(picture)) {
    return picture;
  }
  // As a picture's source, SVG runs no script and reaches nothing outside itself.
  return svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(clean(svg))}` : null;
}

const CELL = 'style="border:1px solid #000;padding:4px 8px;text-align:left;vertical-align:top"';

/** Escaped, keeping the line breaks a person typed. */
const lines = (text: string) => escapeXml(text).replace(/\r\n|\r|\n/g, "<br>");

function blockHtml(block: Block, iep: boolean): string {
  if (block.type === "paragraph") return `<p>${lines(block.text)}</p>`;
  if (block.type === "list") return `<ul>${block.items.map((item) => `<li>${lines(item)}</li>`).join("")}</ul>`;
  if (block.type === "graph") {
    return graphSvg(block.graph, { theme: "print", iep }).replace("<svg ", '<svg style="max-width:100%;height:auto" ');
  }
  if (block.type === "samples") {
    return block.samples
      .map((sample) => {
        const source = sampleSource(sample);
        const image = source
          ? `<img src="${escapeXml(source)}" alt="${escapeXml(sample.title)}" style="max-width:100%;max-height:90mm">`
          : "";
        return `<figure style="margin:0 0 12px;break-inside:avoid">${image}<figcaption>${lines(sample.title)}</figcaption></figure>`;
      })
      .join("");
  }
  const { head, rows, rowHeads, caption } = block;
  const header = head
    ? `<thead><tr>${head.map((h) => (h ? `<th scope="col" ${CELL}>${lines(h)}</th>` : `<td ${CELL}></td>`)).join("")}</tr></thead>`
    : "";
  const body = rows
    .map((row) => {
      const cells = row.map((cell, i) =>
        rowHeads && i === 0 ? `<th scope="row" ${CELL}>${lines(cell)}</th>` : `<td ${CELL}>${lines(cell)}</td>`,
      );
      return `<tr style="break-inside:avoid">${cells.join("")}</tr>`;
    })
    .join("");
  return (
    `<table style="border-collapse:collapse"><caption style="text-align:left">${lines(caption)}</caption>` +
    `${header}<tbody>${body}</tbody></table>`
  );
}

/** A fragment for the print page (saving as PDF is printing). Every string in it is escaped. */
export function toPrintHtml(report: Report, wording: Wording): string {
  const { title, meta, sections, iep } = layoutReport(report, wording);
  const body = sections
    .map(
      (section) =>
        `<section><h2 style="break-after:avoid">${lines(section.heading)}</h2>${section.blocks.map((b) => blockHtml(b, iep)).join("")}</section>`,
    )
    .join("");
  return `<article style="color:#000;background:#fff"><h1>${lines(title)}</h1><p>${meta.map(lines).join("<br>")}</p>${body}</article>`;
}

/** Plain text, to paste. */
export function toText(report: Report, wording: Wording): string {
  const { title, meta, sections, iep } = layoutReport(report, wording);
  const block = (b: Block): string[] => {
    if (b.type === "paragraph") return [b.text];
    if (b.type === "list") return b.items.map((item) => `- ${item}`);
    if (b.type === "graph") return [graphSummary(b.graph, { iep })];
    if (b.type === "samples") return b.samples.map((s) => `- ${s.title}`);
    return b.rows.map((row) => {
      if (b.rowHeads) return `${row[0]}: ${row.slice(1).filter(Boolean).join(", ")}`;
      return row.filter(Boolean).join(" | ");
    });
  };
  const parts = sections.map((s) => [s.heading, ...s.blocks.flatMap(block)].join("\n"));
  return clean(`${[[title, ...meta].join("\n"), ...parts].join("\n\n")}\n`);
}

/** The points as a spreadsheet file, written like the marking grid's (formulas are written as text). */
export function toCsv(report: Report): string {
  const { measure } = report.input.goal;
  const head = ["Date", "Result", "Value", "Recorded", "Out of", "Help", "Seconds", "Note", "From"];
  const number = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));
  const rows = report.points.map((p) => {
    const value = measured(p, measure);
    return [
      p.at,
      resultCell(p, report),
      value === null ? "" : String(Math.round(value * 100) / 100),
      number(p.value),
      number(p.outOf),
      p.help ? HELP_WORDS[p.help] : "",
      number(p.seconds),
      clean(p.note ?? ""),
      p.source === "typed" ? "Typed in" : "A question",
    ];
  });
  return "\uFEFF" + [head, ...rows].map((row) => `${row.map(csvCell).join(",")}\r\n`).join("");
}
