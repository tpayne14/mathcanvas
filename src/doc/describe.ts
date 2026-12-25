import { stickerName } from "./stickers";
import { questionSlot, UNFILLED_QUESTION } from "./questionSlot";
import { describeGeometry } from "../math/geoDescribe";
import { describeGridMath } from "./gridReading";
import { listPhrase } from "../math/format";
import { describeGraph } from "../math/graph";
import { describeSolving, workedSpeech } from "../math/solving";
import { speakLatex } from "../math/speech";
import { directionName, distance, formatPoint, roundForDisplay } from "./geometry";
import { displayName, typeName } from "./naming";
import { colorName, noteColor } from "./palette";
import { glossaryEntry } from "../math/glossary";
import { framePhrase } from "./frames";
import { withMathAs } from "./inlineMath";
import { linkName, linkOf } from "./links";
import { solveLatex } from "./system";
import { crossingPoints, equationsLinkedTo, rowsLinkedTo } from "./linkedFunctions";
import { rowEquation } from "./gridConvert";
import { describeLink, effectiveLinks, portLabel } from "./connections";
import { effectiveTable, readTableRows, skippedNote, tablesLinkedTo } from "./tablePoints";
import { describeTiles } from "./tiles";
import { frameLine } from "./tileFrame";
import { isBalanced, matsOfEquation, PAUSED_MESSAGE, tileLinkStatus } from "./tileLink";
import { describeCalculator } from "./calculator";
import { describeXbox } from "./xbox";
import {
  isLineKind,
  objectOf,
  type DocObject,
  type Shape,
  type System,
  type Table,
  type WorkspaceDocument,
} from "./types";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function rotationPhrase(rotation: number): string {
  const deg = Math.round(((rotation % 360) + 360) % 360);
  return deg === 0 ? "" : `, rotated ${deg} degrees`;
}

function stylePhrase(obj: DocObject): string {
  const parts: string[] = [];
  const stroke = colorName(obj.style.stroke);
  const textLike = obj.type === "text" || obj.type === "note" || obj.type === "glossaryCard" || obj.type === "equation";
  if (stroke !== "black") parts.push(textLike ? `in ${stroke}` : `${stroke} outline`);
  if (obj.style.fill && !textLike) parts.push(`filled ${colorName(obj.style.fill)}`);
  return parts.length ? `, ${parts.join(", ")}` : "";
}

function quoted(text: string): string {
  return `“${text.trim()}”`;
}

function describeLine(obj: Shape): string {
  const start = obj.position;
  const last = obj.points[obj.points.length - 1] ?? { x: 0, y: 0 };
  const end = { x: start.x + last.x, y: start.y + last.y };
  const kind = typeName(obj);
  const bends = obj.points.length > 2 ? ` with ${obj.points.length - 2} bend${obj.points.length > 3 ? "s" : ""}` : "";
  const heading = directionName(last.x, last.y);
  const length = roundForDisplay(distance(start, end));
  const pointing = obj.kind === "arrow" ? `pointing ${heading}` : `going ${heading}`;
  return `${kind}${bends} from ${formatPoint(start)} to ${formatPoint(end)}, ${pointing}, ${length} long`;
}

const described = new WeakMap<DocObject, string>();

/**
 * Plain-language description of an object, used as its accessible description
 * in the outline and for read-aloud. Keep it short and concrete. Objects are
 * never changed in place, so each one is described once: a graph is analyzed
 * numerically, which is too slow to repeat on every redraw.
 */
export function describe(obj: DocObject): string {
  // A question box's words come from outside the board (questionSlot.ts) and can change: never kept.
  if (obj.type === "question") return describeUncached(obj);
  let text = described.get(obj);
  if (text === undefined) {
    const link = linkOf(obj);
    text = `${describeUncached(obj)}${link ? `. Links to ${linkName(link)}` : ""}`;
    described.set(obj, text);
  }
  return text;
}

function describeUncached(obj: DocObject): string {
  const rotation = rotationPhrase(obj.rotation);
  const style = stylePhrase(obj);
  switch (obj.type) {
    case "text": {
      // A formula in the text is said as words (inlineMath.ts).
      const said = withMathAs(obj.text, speakLatex);
      const content = said.trim() ? `: ${quoted(said)}` : ", empty";
      return `Text at ${formatPoint(obj.position)}${style}${rotation}${content}`;
    }
    case "note": {
      const said = obj.text.trim() ? `: ${quoted(obj.text)}` : ", empty";
      return `Sticky note, ${noteColor(obj.color).name}, at ${formatPoint(obj.position)}${style}${rotation}${said}`;
    }
    case "glossaryCard": {
      const entry = glossaryEntry(obj.term);
      const said = entry ? `${entry.word}. ${entry.definition}` : "This word isn't in the glossary any more";
      return `Glossary card: ${entry?.word ?? obj.term}, at ${formatPoint(obj.position)}${style}${rotation}. ${said}`;
    }
    case "freehand": {
      const { width, height } = obj.size;
      return `${typeName(obj)} about ${roundForDisplay(width)} wide by ${roundForDisplay(height)} tall, starting at ${formatPoint(obj.position)}${style}${rotation}`;
    }
    case "shape": {
      const text = obj.text.trim() ? `, with text ${quoted(obj.text)}` : "";
      if (isLineKind(obj.kind)) return `${describeLine(obj)}${style}${rotation}${text}`;
      const { width, height } = obj.size;
      return `${typeName(obj)} ${roundForDisplay(width)} wide by ${roundForDisplay(height)} tall at ${formatPoint(obj.position)}${style}${rotation}${text}`;
    }
    case "equation": {
      const spoken = speakLatex(obj.latex);
      const content = spoken ? `: ${spoken}` : ", empty";
      const steps = describeSolving(obj.latex, obj.solving);
      return `Equation at ${formatPoint(obj.position)}${style}${rotation}${content}${steps ? `. ${steps.replace(/\.$/, "")}` : ""}`;
    }
    case "system": {
      const steps = describeSolving(solveLatex(obj), obj.solving);
      return `${describeSystem(obj)} at ${formatPoint(obj.position)}${style}${rotation}${steps ? `. ${steps.replace(/\.$/, "")}` : ""}`;
    }
    case "graph":
      return `${describeGraph(obj)}. Placed at ${formatPoint(obj.position)}${rotation}`;
    case "geometry":
      return `${describeGeometry(obj)}. Placed at ${formatPoint(obj.position)}${rotation}`;
    case "frame": {
      const { width, height } = obj.size;
      return `Frame ${roundForDisplay(width)} wide by ${roundForDisplay(height)} tall at ${formatPoint(obj.position)}`;
    }
    case "table":
      return `${describeTable(obj)}, at ${formatPoint(obj.position)}${rotation}`;
    case "xbox":
      return `${describeXbox(obj)}, at ${formatPoint(obj.position)}${rotation}`;
    case "calculator":
      return `${describeCalculator(obj)}, at ${formatPoint(obj.position)}${rotation}`;
    case "tiles":
      return `${describeTiles(obj)}${tileExtras(obj)}, at ${formatPoint(obj.position)}${rotation}`;
    case "gridMath":
      return `${describeGridMath(obj)}, at ${formatPoint(obj.position)}`;
    case "sticker":
      return `${stickerName(obj.sticker)}, at ${formatPoint(obj.position)}`;
    case "question": {
      const words = questionSlot()?.words(obj.questionId);
      const what = words ? `${displayName(obj)}: ${words}` : UNFILLED_QUESTION;
      return `${what}, at ${formatPoint(obj.position)}`;
    }
    case "image": {
      const { width, height } = obj.size;
      const shows = obj.alt.trim() ? `, showing ${quoted(obj.alt)}` : ", not described yet";
      return `Picture ${roundForDisplay(width)} wide by ${roundForDisplay(height)} tall at ${formatPoint(obj.position)}${rotation}${shows}`;
    }
  }
}

/**
 * An object's description with where it stands among frames: what a frame
 * holds ("…. Holds 2 objects: Rectangle 1 and Oval 1"), or the frame an object
 * is in ("…. In Frame 1"). Used by the outline and the details panel.
 */
export function describeInDocument(doc: WorkspaceDocument, obj: DocObject, contents?: readonly DocObject[]): string {
  const phrases = [
    describe(shownObject(doc, obj)),
    joinPhrase(doc, obj),
    graphLinkPhrase(doc, obj),
    framePhrase(doc, obj, contents),
    obj.locked ? "Locked" : "",
    obj.onBackground ? "On the background" : "",
  ].filter(Boolean);
  return phrases.join(". ");
}

/** A table as it reads: its y column filled from its graph's function when it is set to (Phase 2, step G3). */
function shownObject(doc: WorkspaceDocument, obj: DocObject): DocObject {
  return obj.type === "table" ? effectiveTable(doc, obj) : obj;
}

/** "System of 2 equations: y equals 2 x plus 1; y equals x plus 3" (the ones with something written in them). */
export function describeSystem(obj: System): string {
  const filled = obj.rows.filter((r) => r.latex.trim());
  const what = `System of ${plural(obj.rows.length, "equation")}`;
  return filled.length ? `${what}: ${filled.map((r) => speakLatex(r.latex)).join("; ")}` : `${what}, empty`;
}

/**
 * What a graph and a table linked to it say about the link (Phase 2, steps G2 and G3): a graph, how many points
 * each linked table plots on it ("3 points from Table 1"); a table, the graph it is plotted on, whether its y
 * column comes from the graph's function, and the rows left out because they aren't numbers.
 */
export function graphLinkPhrase(doc: WorkspaceDocument, obj: DocObject): string {
  if (obj.type === "graph") {
    const parts = tablesLinkedTo(doc, obj.id).map((table) => {
      const n = readTableRows(effectiveTable(doc, table).cells).points.length;
      return `${n === 0 ? "no points yet" : plural(n, "point")} from ${displayName(table)}`;
    });
    // Each linked equation with something in it, said as it is now: "Shows y equals 2 x plus 1".
    const shows = equationsLinkedTo(doc, obj.id).flatMap((eq) => {
      if (eq.type === "system") return eq.rows.filter((r) => r.latex.trim()).map((r) => speakLatex(r.latex));
      return eq.latex.trim()
        ? [eq.label.trim() ? `${eq.label.trim()}, ${speakLatex(eq.latex)}` : speakLatex(eq.latex)]
        : [];
    });
    // Each row of boxes wired to the graph, as it is now: "Shows y equals 2 x plus 1".
    for (const { row } of rowsLinkedTo(doc, obj.id)) {
      const latex = rowEquation(row);
      if (latex) shows.push(speakLatex(latex));
    }
    const crossing = crossingPoints(doc, obj.id).map((p) => `The two lines cross at ${p.name}`);
    // Which function fills which table column, said as it is made: "Table 1, column y: filled from Graph 1, function 2".
    const fills = effectiveLinks(doc)
      .filter((l) => l.from.object === obj.id && l.from.function !== undefined)
      .map((l) => describeLink(doc, l));
    return [
      parts.length ? listPhrase(parts) : "",
      ...fills,
      shows.length ? `Shows ${listPhrase(shows)}` : "",
      ...crossing,
    ]
      .filter(Boolean)
      .join(". ");
  }
  if (obj.type === "system") {
    const joined = effectiveLinks(doc).filter((l) => l.from.object === obj.id);
    const graph = joined[0] ? objectOf(doc, joined[0].to.object) : undefined;
    return graph?.type === "graph" ? `Linked to ${displayName(graph)}, which shows all its functions` : "";
  }
  if (obj.type === "equation") {
    const mats = matsOfEquation(doc, obj.id);
    const asTiles = mats.length
      ? `Shown as tiles on ${listPhrase(mats.map((m) => displayName(m)))}, and following them`
      : "";
    const joined = effectiveLinks(doc).find(
      (l) => l.from.object === obj.id && objectOf(doc, l.to.object)?.type === "graph",
    );
    const graph = joined ? objectOf(doc, joined.to.object) : undefined;
    const onGraph = graph?.type === "graph" ? `Linked to ${displayName(graph)}, which follows it` : "";
    return [onGraph, asTiles].filter(Boolean).join(". ");
  }
  if (obj.type === "gridMath") {
    const joined = effectiveLinks(doc).filter((l) => l.from.object === obj.id && l.from.function !== undefined);
    return joined
      .map(
        (l) =>
          `${portLabel(doc, l.from).replace(/^.*, r/, "R")} is linked to ${portLabel(doc, l.to)}, which follows it`,
      )
      .join(". ");
  }
  if (obj.type === "xbox") {
    const eq = obj.equation !== undefined ? objectOf(doc, obj.equation) : undefined;
    return eq?.type === "equation" ? `Linked to ${displayName(eq)}` : "";
  }
  if (obj.type === "tiles") {
    const state = tileLinkStatus(doc, obj);
    if (state.status === "linked") return `Linked to ${displayName(state.equation)}, and following it`;
    if (state.status === "paused") return `Linked to ${displayName(state.equation)}. ${PAUSED_MESSAGE}`;
    return "";
  }
  if (obj.type !== "table") return "";
  const mine = effectiveLinks(doc).filter((l) => l.from.object === obj.id || l.to.object === obj.id);
  const plot = mine.find((l) => l.from.object === obj.id && l.from.column === 1);
  const graph = plot ? objectOf(doc, plot.to.object) : undefined;
  const shown = effectiveTable(doc, obj);
  const note = skippedNote(readTableRows(shown.cells).skipped, shown.layout === "across");
  const others = mine.filter(
    (l) => l !== plot && !(l.to.column === 1 && graph && shown !== obj && l.from.object === graph.id),
  );
  const parts: string[] = [];
  if (graph?.type === "graph") {
    const fill = shown !== obj ? ", its y column filled in from the graph's function" : "";
    parts.push(`Plotted on ${displayName(graph)}${fill}${note ? `. ${note.replace(/\.$/, "")}` : ""}`);
  }
  for (const l of others) parts.push(describeLink(doc, l));
  return parts.join(". ");
}

/** What a line's ends are joined to ("Joins Rectangle 1 to Text 1", "Joined at its start to Oval 1"), if anything. */
function joinPhrase(doc: WorkspaceDocument, obj: DocObject): string {
  if (obj.type !== "shape") return "";
  const from = obj.from ? objectOf(doc, obj.from) : undefined;
  const to = obj.to ? objectOf(doc, obj.to) : undefined;
  if (from && to) return `Joins ${displayName(from)} to ${displayName(to)}`;
  if (from) return `Joined at its start to ${displayName(from)}`;
  if (to) return `Joined at its end to ${displayName(to)}`;
  return "";
}

/**
 * What read-aloud says for an object: the words themselves for text and
 * equations, the full description for everything else.
 */
export function readAloudText(obj: DocObject): string {
  return readAloudTextIn(undefined, obj);
}

/** Read-aloud for an object on a board: its words, and what its links say (3 points from Table 1). */
export function readAloudTextIn(doc: WorkspaceDocument | undefined, obj: DocObject): string {
  const text = readAloudBase(doc ? shownObject(doc, obj) : obj);
  const link = doc ? graphLinkPhrase(doc, obj) : "";
  return link ? `${text.replace(/\.?$/, ".")} ${link}.` : text;
}

function readAloudBase(obj: DocObject): string {
  switch (obj.type) {
    case "text":
      return withMathAs(obj.text, speakLatex).trim() || "Empty text";
    case "note":
      return obj.text.trim() ? `Sticky note: ${obj.text.trim()}` : "Empty sticky note";
    case "glossaryCard": {
      const entry = glossaryEntry(obj.term);
      return entry
        ? `Glossary card: ${entry.word}. ${entry.definition} ${entry.example.says} ${entry.pictureText}`
        : "Glossary card. This word isn't in the glossary any more";
    }
    case "equation":
      return workedSpeech(obj.latex, obj.solving);
    case "system":
      return obj.solving?.steps.length
        ? `${describeSystem(obj)}. ${describeSolving(solveLatex(obj), obj.solving)}`
        : `${describeSystem(obj)}.`;
    case "graph":
      return `${displayName(obj)}. ${describeGraph(obj)}.`;
    case "geometry":
      return `${displayName(obj)}. ${describeGeometry(obj)}.`;
    case "image":
      return obj.alt.trim() ? `Picture: ${obj.alt.trim()}` : "A picture that isn't described yet";
    case "sticker":
      return stickerName(obj.sticker);
    default:
      return summarize(obj);
  }
}

/** A table whose variables are rows: "Table, 2 rows across: x: 1, 2, 3; y: 2, 4, 6". */
function describeAcross(obj: Table): string {
  const [headings = [], ...values] = obj.cells;
  const cell = (v: string) => (v.trim() ? withMathAs(v.trim(), speakLatex) : "blank");
  const parts = [`Table, ${headings.length} ${headings.length === 1 ? "row" : "rows"} across`];
  headings.forEach((h, c) => {
    const name = h.trim() ? withMathAs(h.trim(), speakLatex) : `row ${c + 1}`;
    parts.push(`${name}: ${values.map((r) => cell(r[c] ?? "")).join(", ")}`);
  });
  if (!values.some((r) => r.some((v) => v.trim())) && !headings.some((h) => h.trim()))
    parts.push("nothing filled in yet");
  return parts.join("; ");
}

/** Name and description together, for announcements. */
export function summarize(obj: DocObject): string {
  return `${displayName(obj)}. ${describe(obj)}.`;
}

/**
 * A table read row by row, as a screen reader reads a table: its size, its headings, then each row that has
 * anything in it, with a blank cell said as "blank".
 */
export function describeTable(obj: Table): string {
  if (obj.layout === "across") return describeAcross(obj);
  const [headings = [], ...rows] = obj.cells;
  const columns = headings.length;
  const cell = (v: string) => (v.trim() ? withMathAs(v.trim(), speakLatex) : "blank");
  const size = `Table, ${columns} ${columns === 1 ? "column" : "columns"} by ${obj.cells.length} ${obj.cells.length === 1 ? "row" : "rows"}`;
  const filled = rows.map((r, i) => [i, r] as const).filter(([, r]) => r.some((v) => v.trim()));
  const parts = [
    size,
    headings.some((h) => h.trim()) ? `headings ${headings.map(cell).join(", ")}` : "no headings",
    ...filled.map(([i, r]) => `row ${i + 1}: ${r.map(cell).join(", ")}`),
  ];
  if (!filled.length) parts.push("nothing filled in yet");
  return parts.join("; ");
}

/** What a mat says beyond its tiles: an equation mat's balance, and what an area frame wants or has made. */
function tileExtras(obj: Extract<DocObject, { type: "tiles" }>): string {
  if (obj.matLayout === "equation") return isBalanced(obj) ? ". Balanced" : ". Not balanced";
  if (obj.matLayout === "area") return `. Area frame: ${frameLine(obj)}`;
  return "";
}
