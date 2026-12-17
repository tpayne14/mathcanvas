import { colorName } from "../../doc/palette";
import type { DocObject, Freehand, ObjectId } from "../../doc/types";
import { drawnBounds } from "./drawing";

/**
 * Pen strokes that belong together, for the list drawer only (owner list item 32). Nothing in the document
 * changes: this is computed from the objects as they are. Strokes group when they sit next to each other in the
 * list's order (nothing else between them), have the same tool, color and width, the same frame and lock, and
 * each is within a gap of another in the group, so a written word is one thing and two separate words are two.
 * A union-find over the strokes' boxes, found with a sweep along the board, keeps it fast with hundreds of strokes.
 */

/** The nearest two boxes of one group may be: this much of the taller stroke, never less than `MIN_GAP` (half of what they were, T13: strokes a little apart are no longer caught). */
export const GAP_FACTOR = 0.5;
export const MIN_GAP = 12;

export interface StrokeGroup {
  /** The strokes, in the order they were given (the first heads the group). */
  readonly ids: readonly ObjectId[];
  readonly highlighter: boolean;
  readonly color: string;
}

const AUTO_LABEL = /^((Freehand drawing|Highlight)( \d+)?)?$/;

/** A stroke that can be grouped: a pen or highlighter stroke still named by the app, not by a person. */
const groupable = (o: DocObject): o is Freehand => o.type === "freehand" && AUTO_LABEL.test(o.label.trim());

const sameKind = (a: Freehand, b: Freehand) =>
  Boolean(a.highlighter) === Boolean(b.highlighter) &&
  a.style.stroke.toLowerCase() === b.style.stroke.toLowerCase() &&
  a.style.strokeWidth === b.style.strokeWidth &&
  a.frameId === b.frameId &&
  Boolean(a.locked) === Boolean(b.locked) &&
  Boolean(a.onBackground) === Boolean(b.onBackground);

/** The groups of two or more strokes among `objects`, given in the list's order. Single strokes are not returned. */
export function groupStrokes(objects: readonly DocObject[]): StrokeGroup[] {
  const groups: StrokeGroup[] = [];
  let run: Freehand[] = [];
  const flush = () => {
    if (run.length > 1) groups.push(...groupRun(run));
    run = [];
  };
  for (const obj of objects) {
    if (groupable(obj)) run.push(obj);
    else flush();
  }
  flush();
  return groups;
}

/** One unbroken run of strokes in list order. */
function groupRun(run: readonly Freehand[]): StrokeGroup[] {
  const boxes = run.map((s) => drawnBounds(s));
  const parent = run.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  const gapOf = (i: number, j: number) =>
    Math.max(MIN_GAP, GAP_FACTOR * Math.max(boxes[i]!.maxY - boxes[i]!.minY, boxes[j]!.maxY - boxes[j]!.minY));
  // Sweep along the board's x axis: only strokes whose x ranges (plus the widest gap) touch are compared.
  const widest = Math.max(MIN_GAP, ...boxes.map((b) => GAP_FACTOR * (b.maxY - b.minY)));
  const byLeft = run.map((_, i) => i).sort((a, b) => boxes[a]!.minX - boxes[b]!.minX);
  for (let p = 0; p < byLeft.length; p++) {
    const i = byLeft[p]!;
    for (let q = p + 1; q < byLeft.length; q++) {
      const j = byLeft[q]!;
      if (boxes[j]!.minX > boxes[i]!.maxX + widest) break; // later boxes start even further right
      if (!sameKind(run[i]!, run[j]!)) continue;
      const g = gapOf(i, j);
      const a = boxes[i]!;
      const b = boxes[j]!;
      const near = b.minX <= a.maxX + g && a.minX <= b.maxX + g && b.minY <= a.maxY + g && a.minY <= b.maxY + g;
      if (near) parent[find(i)] = find(j);
    }
  }
  const byRoot = new Map<number, number[]>();
  run.forEach((_, i) => {
    const r = find(i);
    byRoot.set(r, [...(byRoot.get(r) ?? []), i]);
  });
  return [...byRoot.values()]
    .filter((members) => members.length > 1)
    .sort((a, b) => a[0]! - b[0]!)
    .map((members) => ({
      ids: members.map((i) => run[i]!.id),
      highlighter: Boolean(run[members[0]!]!.highlighter),
      color: run[members[0]!]!.style.stroke,
    }));
}

/** "Pen writing, 7 strokes, blue": a group's name in the list. */
export function groupName(group: StrokeGroup): string {
  return `${group.highlighter ? "Highlighter" : "Pen"} writing, ${group.ids.length} strokes, ${colorName(group.color).toLowerCase()}`;
}
