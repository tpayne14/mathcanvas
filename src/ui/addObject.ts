import { DEFAULT_BOX_SIZE, DEFAULT_GEOMETRY_SIZE, DEFAULT_GRAPH_SIZE, DEFAULT_LINE_LENGTH } from "../doc/factories";
import { STICKER_KINDS, STICKER_SIZE, STICKER_WORDS, type StickerKind } from "../doc/stickers";
import { TEMPLATES, type TemplateId } from "../doc/templates";
import type { Point, ShapeKind, Size } from "../doc/types";

/** What the Add menu can put on the board (Track Q, Q10). */
export type AddKind =
  | "text"
  | "note"
  | "glossaryCard"
  | "equation"
  | "system"
  | "graph"
  | "numberLine"
  | "geometry"
  | "picture"
  | "table"
  | "tiles"
  | "gridMath"
  | "calculator"
  | "frame"
  | "template"
  | "worksheet"
  /** An assignment's board only: a question of one of the kinds (`question`). */
  | "question"
  /** A teacher's marking board only: a sticker (`sticker` says which). */
  | "sticker"
  | ShapeKind;

export type AddGroup = "Questions" | "Stickers" | "Math" | "Writing and shapes" | "Pictures and more" | "For teachers";

/** One row of the Add menu. */
export interface AddItem {
  /** Unique: the kind, or `template:<id>` for one template. */
  id: string;
  kind: AddKind;
  /** The words on the row, and its name. */
  label: string;
  /** What the announcement and the tests call it, lower case ("sticky note"). */
  adds: string;
  group: AddGroup;
  /** Other words that find it, besides its name ("formula", "function", "image"). */
  keywords: readonly string[];
  /** Templates: which one. */
  template?: TemplateId;
  /** Questions: which kind. */
  question?: string;
  /** Stickers: which one. */
  sticker?: StickerKind;
}

/** The groups, in the order they are shown. "For teachers" is left out for a student. */
export const ADD_GROUPS: readonly AddGroup[] = ["Math", "Writing and shapes", "Pictures and more", "For teachers"];

const item = (
  kind: AddKind,
  label: string,
  group: AddGroup,
  keywords: readonly string[],
  adds = label.toLowerCase(),
): AddItem => ({ id: kind, kind, label, adds, group, keywords });

/** Every row, in group order. */
export const ADD_ITEMS: readonly AddItem[] = [
  item("equation", "Equation", "Math", ["formula", "expression", "math", "solve", "algebra"], "equation"),
  item("system", "System of equations", "Math", ["system", "simultaneous", "equations", "two equations"]),
  item("graph", "Graph", "Math", ["function", "plot", "coordinate plane", "axes", "chart", "line graph"]),
  item("numberLine", "Number line", "Math", ["inequality", "integers", "ruler"]),
  item("table", "Table", "Math", ["values", "rows", "columns", "grid", "x y table"]),
  item("tiles", "Algebra tiles", "Math", ["tiles", "x-box", "x box", "xbox", "x squared", "manipulative"]),
  item("gridMath", "Grid math", "Math", ["boxes", "terms", "squares", "steps"]),
  item("calculator", "Calculator", "Math", ["compute", "sum", "scientific", "arithmetic"]),
  item("geometry", "Geometry", "Math", ["shapes", "triangle", "angle", "construct", "compass", "protractor"]),
  item("text", "Text", "Writing and shapes", ["words", "type", "write", "label", "paragraph"]),
  item("note", "Sticky note", "Writing and shapes", ["note", "memo", "post-it", "reminder"], "sticky note"),
  item("rectangle", "Rectangle", "Writing and shapes", ["shape", "box", "square"]),
  item("ellipse", "Oval", "Writing and shapes", ["shape", "ellipse", "circle"], "oval"),
  item("diamond", "Diamond", "Writing and shapes", ["shape", "rhombus"]),
  item("line", "Line", "Writing and shapes", ["shape", "segment", "straight"]),
  item("arrow", "Arrow", "Writing and shapes", ["shape", "pointer", "direction"]),
  item("picture", "Picture", "Pictures and more", ["image", "photo", "file", "upload", "png", "jpg"]),
  item("frame", "Frame", "Pictures and more", ["group", "section", "container", "outline", "area"]),
  item(
    "glossaryCard",
    "Glossary card",
    "Pictures and more",
    ["word", "vocabulary", "definition", "term", "meaning"],
    "glossary card",
  ),
  ...TEMPLATES.map((t): AddItem => ({
    id: `template:${t.id}`,
    kind: "template",
    label: `Template: ${t.name}`,
    adds: "template",
    group: "For teachers",
    keywords: ["template", "background", "locked", t.structure, ...t.aliases],
    template: t.id,
  })),
  {
    id: "worksheet",
    kind: "worksheet",
    label: "Worksheet",
    adds: "worksheet",
    group: "For teachers",
    keywords: ["pdf", "pages", "import", "file", "sheet", "bring in"],
  },
];

/** The + menu's Stickers, for whoever offers them (a teacher's marking board, through its keeper). */
export const STICKER_ITEMS: readonly AddItem[] = STICKER_KINDS.map((kind): AddItem => ({
  id: `sticker:${kind}`,
  kind: "sticker",
  label: STICKER_WORDS[kind],
  adds: "sticker",
  group: "Stickers",
  keywords: ["sticker", "feedback", "mark"],
  sticker: kind,
}));

/** The rows a person may see: a template or a worksheet is a teacher's to add (it goes on the locked background). */
export function addItemsFor(teacher: boolean): readonly AddItem[] {
  return teacher ? ADD_ITEMS : ADD_ITEMS.filter((i) => i.group !== "For teachers");
}

const normal = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** How well one word of the search fits a row: lower is better, null is no fit. */
function tier(row: AddItem, q: string): number | null {
  const label = normal(row.label);
  if (label === q) return 0;
  if (label.startsWith(q)) return 1;
  if (label.split(" ").some((w) => w.startsWith(q))) return 2;
  if (label.includes(q)) return 3;
  const words = row.keywords.map(normal);
  if (words.some((k) => k === q)) return 4;
  if (words.some((k) => k.split(" ").some((w) => w.startsWith(q)) || k.startsWith(q))) return 5;
  if (words.some((k) => k.includes(q))) return 6;
  return null;
}

/**
 * The rows that fit what was typed, best first: the name exactly, then names that start with it, then names that have
 * it in them, then other words that find it ("formula" finds Equation, "x-box" finds Algebra tiles). Several words
 * must each fit. Nothing typed gives every row, in group order.
 */
export function matchAddItems(rows: readonly AddItem[], query: string): AddItem[] {
  const q = normal(query);
  if (!q) return [...rows];
  const words = q.split(" ");
  const scored: { row: AddItem; score: number; at: number }[] = [];
  rows.forEach((row, at) => {
    const whole = tier(row, q);
    if (whole !== null) {
      scored.push({ row, score: whole, at });
      return;
    }
    const each = words.map((w) => tier(row, w));
    if (each.every((t): t is number => t !== null)) scored.push({ row, score: 7 + Math.max(...each), at });
  });
  return scored.sort((a, b) => a.score - b.score || a.at - b.at).map((s) => s.row);
}

/** The size a new object of this kind starts with. */
export function defaultAddSize(kind: AddKind): Size {
  if (kind === "graph") return DEFAULT_GRAPH_SIZE;
  if (kind === "sticker") return STICKER_SIZE;
  if (kind === "geometry") return DEFAULT_GEOMETRY_SIZE;
  if (kind === "line" || kind === "arrow") return { width: DEFAULT_LINE_LENGTH, height: 0 };
  return DEFAULT_BOX_SIZE;
}

/**
 * Where a new object goes: near the middle of the visible board, staggered so several added one after another don't
 * land exactly on top of each other.
 */
export function addPositionFor(center: Point, objectCount: number): Point {
  const offset = (objectCount % 5) * 24;
  return { x: center.x - 80 + offset, y: center.y - 50 + offset };
}

/** What is said aloud once an object is added ("Added a sticky note"). */
export function addedMessage(row: AddItem): string {
  return `Added ${/^[aeiou]/.test(row.adds) ? "an" : "a"} ${row.adds}`;
}

/** Kinds that open for typing as soon as they are added (an equation or a graph in its field, text where it stands). */
export const TYPES_RIGHT_AWAY: ReadonlySet<AddKind> = new Set<AddKind>([
  "equation",
  "system",
  "graph",
  "numberLine",
  "text",
  "note",
  "table",
  "gridMath",
]);
