import { speakLatex } from "../math/speech";
import { stickerName } from "./stickers";
import {
  type DocObject,
  type System,
  type GraphDisplay,
  objectOf,
  type ShapeKind,
  type WorkspaceDocument,
} from "./types";

const KIND_NAMES: Record<ShapeKind, string> = {
  rectangle: "Rectangle",
  ellipse: "Oval",
  diamond: "Diamond",
  line: "Line",
  arrow: "Arrow",
};

/** The kind of thing an object is, e.g. "Text", "Rectangle", "Freehand drawing", "Number line". */
export function typeName(
  obj: Pick<DocObject, "type"> & { kind?: ShapeKind; display?: GraphDisplay; highlighter?: true },
): string {
  switch (obj.type) {
    case "text":
      return "Text";
    case "note":
      return "Sticky note";
    case "glossaryCard":
      return "Glossary card";
    case "freehand":
      return obj.highlighter ? "Highlight" : "Freehand drawing";
    case "equation":
      return "Equation";
    case "system":
      return "System of equations";
    case "graph":
      return obj.display === "numberLine" ? "Number line" : "Graph";
    case "geometry":
      return "Geometry";
    case "image":
      return "Picture";
    case "frame":
      return "Frame";
    case "question":
      return "Question";
    case "sticker":
      return "Sticker";
    case "table":
      return "Table";
    case "tiles":
      return "Algebra tiles";
    case "xbox":
      return "X-box";
    case "calculator":
      return "Calculator";
    case "gridMath":
      return "Grid math";
    case "shape":
      return obj.kind ? KIND_NAMES[obj.kind] : "Shape";
  }
}

export function preview(text: string, max = 40): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > max ? `${oneLine.slice(0, max - 1).trimEnd()}…` : oneLine;
}

/**
 * The object's accessible name. A label the student typed wins; otherwise
 * text blocks and equations are named by what they say (equations spoken, so
 * "y equals 2 x plus 1"), and other objects by their kind.
 */
export function displayName(obj: DocObject): string {
  const label = obj.label.trim();
  if (label) return label;
  if (obj.type === "text") return preview(obj.text) || "Empty text";
  if (obj.type === "note") return preview(obj.text) || "Empty sticky note";
  if (obj.type === "glossaryCard") return `Glossary card: ${obj.term}`;
  if (obj.type === "equation") return preview(speakLatex(obj.latex), 60) || "Empty equation";
  if (obj.type === "system") return systemName(obj);
  if (obj.type === "sticker") return stickerName(obj.sticker);
  return typeName(obj);
}

/** A mark as a list of a teacher's marks tells it: "a pen mark", "a note: 'Check line 2'". */
export function markWords(obj: DocObject): string {
  if (obj.type === "freehand") return obj.highlighter ? "a highlight" : "a pen mark";
  if (obj.type === "note") return obj.text.trim() ? `a note: '${preview(obj.text, 200)}'` : "an empty note";
  if (obj.type === "text") return `text: '${preview(obj.text, 200)}'`;
  if (obj.type === "equation") return `an equation: ${preview(speakLatex(obj.latex), 200)}`;
  if (obj.type === "sticker") return stickerName(obj.sticker);
  const kind = typeName(obj).toLowerCase();
  return `${/^[aeiou]/.test(kind) ? "an" : "a"} ${kind}`;
}

/** A system of equations named by what it says: its functions spoken, or "Empty system of equations". */
function systemName(obj: System): string {
  const filled = obj.rows.filter((r) => r.latex.trim());
  if (filled.length === 0) return "Empty system of equations";
  return preview(`System of equations: ${filled.map((r) => speakLatex(r.latex)).join("; ")}`, 60);
}

/**
 * Picks the next free automatic label like "Rectangle 3" so each object has a
 * stable, distinct name that does not shift when others are deleted.
 * Text blocks get no automatic label: their content names them.
 */
export function nextAutoLabel(doc: WorkspaceDocument, obj: DocObject): string {
  if (obj.type === "text" || obj.type === "note" || obj.type === "glossaryCard" || obj.type === "equation") return "";
  if (obj.type === "sticker") return "";
  const base = typeName(obj);
  const pattern = new RegExp(`^${base} (\\d+)$`);
  let highest = 0;
  for (const id of doc.order) {
    const match = objectOf(doc, id)?.label.match(pattern);
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return `${base} ${highest + 1}`;
}
