import { applyCommand, type Command } from "./commands";
import { estimatedBounds } from "./frameActions";
import type { Bounds } from "./geometry";
import {
  isLineKind,
  objectOf,
  type DocObject,
  type ObjectId,
  type Point,
  type Shape,
  type WorkspaceDocument,
} from "./types";

/**
 * Arrows and lines joined to shapes (the owner's decision of 27 November 2026). A line's `from` and `to` name
 * the objects its first and last points are joined to. Whatever moves, resizes or removes one of those, from
 * the board, the outline or the details panel, its joined ends follow in the same undo step: each end sits a
 * small gap outside the object's box, on the side facing the line's next point. Moving the line itself, on its
 * own, unjoins the ends whose objects stayed put, as on the Excalidraw board.
 */

/** How far outside an object's box a joined end sits, in canvas units. */
export const BINDING_GAP = 8;

/** The box an object takes up, as the document estimates it (text and equations by their size). */
function boxOf(obj: DocObject): Bounds {
  return estimatedBounds([obj])!;
}

const tidy = (n: number) => Math.round(n * 100) / 100;

/**
 * Where a joined end goes: on the line from the middle of `box` toward `toward`, `gap` outside the box's edge.
 * A point inside the box (or on its middle) gives the middle of the edge nearest it.
 */
export function edgePoint(box: Bounds, toward: Point, gap = BINDING_GAP): Point {
  const c = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
  const halfW = (box.maxX - box.minX) / 2 + gap;
  const halfH = (box.maxY - box.minY) / 2 + gap;
  let dx = toward.x - c.x;
  let dy = toward.y - c.y;
  if (dx === 0 && dy === 0) dy = 1;
  // How far along the way to `toward` the inflated box's edge is.
  const t = Math.min(dx === 0 ? Infinity : halfW / Math.abs(dx), dy === 0 ? Infinity : halfH / Math.abs(dy));
  dx *= t;
  dy *= t;
  return { x: tidy(c.x + dx), y: tidy(c.y + dy) };
}

/** A line's points on the board. */
function absolutePoints(line: Shape): Point[] {
  return line.points.map((p) => ({ x: line.position.x + p.x, y: line.position.y + p.y }));
}

/** The position, points and size a line has with these points on the board (its first point at its position). */
export function lineThrough(points: readonly Point[]): Pick<Shape, "position" | "points" | "size"> {
  const first = points[0]!;
  const rel = points.map((p) => ({ x: tidy(p.x - first.x), y: tidy(p.y - first.y) }));
  const xs = rel.map((p) => p.x);
  const ys = rel.map((p) => p.y);
  return {
    position: { x: tidy(first.x), y: tidy(first.y) },
    points: rel,
    size: { width: tidy(Math.max(...xs) - Math.min(...xs)), height: tidy(Math.max(...ys) - Math.min(...ys)) },
  };
}

/**
 * Whether a line's or arrow's end can be joined to this object: shapes with a box, text, pictures, equations
 * and tables. Not frames, graphs or geometry, which hold other things and are big: an end let go over one
 * would jump to its edge (the owner's report, 30 November 2026).
 */
export function canJoin(obj: DocObject): boolean {
  if (obj.type === "shape") return !isLineKind(obj.kind);
  return obj.type === "text" || obj.type === "image" || obj.type === "equation" || obj.type === "table";
}

/** The line with its joined ends put on the edges of what they're joined to in `doc`. */
export function snapEnds(doc: WorkspaceDocument, line: Shape): Shape {
  const pts = absolutePoints(line);
  if (pts.length < 2) return line;
  const from = line.from ? objectOf(doc, line.from) : undefined;
  const to = line.to ? objectOf(doc, line.to) : undefined;
  if (!from && !to) return line;
  const last = pts.length - 1;
  // Each end faces the line's next point; with both ends joined and only two points, each faces the other's middle.
  const middleOf = (o: DocObject) => {
    const b = boxOf(o);
    return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
  };
  const startToward = last === 1 && to ? middleOf(to) : pts[1]!;
  const endToward = last === 1 && from ? middleOf(from) : pts[last - 1]!;
  if (from) pts[0] = edgePoint(boxOf(from), startToward);
  if (to) pts[last] = edgePoint(boxOf(to), endToward);
  return { ...line, ...lineThrough(pts) };
}

const sameBox = (a: DocObject | undefined, b: DocObject | undefined) => {
  if (!a || !b) return a === b;
  if (a === b) return true;
  const x = boxOf(a);
  const y = boxOf(b);
  return x.minX === y.minX && x.minY === y.minY && x.maxX === y.maxX && x.maxY === y.maxY;
};

const lineMoved = (a: Shape, b: Shape) =>
  a.position.x !== b.position.x ||
  a.position.y !== b.position.y ||
  a.points.length !== b.points.length ||
  a.points.some((p, i) => p.x !== b.points[i]!.x || p.y !== b.points[i]!.y);

/**
 * What else must change after a command took `before` to `after`, so joined ends follow: for each joined line,
 * its ends put back on what they're joined to if that moved, resized or went (a gone object unjoins the end),
 * and the ends unjoined if the line was moved on its own away from objects that stayed put.
 */
export function followBindings(before: WorkspaceDocument, after: WorkspaceDocument): Command[] {
  const commands: Command[] = [];
  for (const id of after.order) {
    const line = objectOf(after, id);
    if (line?.type !== "shape" || !isLineKind(line.kind) || (line.from === undefined && line.to === undefined))
      continue;
    const was = objectOf(before, id) as Shape | undefined;
    const ends = (["from", "to"] as const).filter((end) => line[end] !== undefined);
    const gone = ends.filter((end) => !objectOf(after, line[end]!));
    const changed = ends.filter((end) => !sameBox(objectOf(before, line[end]!), objectOf(after, line[end]!)));
    // Moved by hand while what it's joined to stayed put: let go of those ends.
    const movedAlone = was !== undefined && lineMoved(was, line) && changed.length === 0;
    // Only the ends that moved let go (dragging one end of a line keeps the other joined), and an end the
    // same change joined stays joined.
    const endAt = (shape: Shape, end: "from" | "to") => {
      const p = shape.points[end === "from" ? 0 : shape.points.length - 1] ?? { x: 0, y: 0 };
      return { x: shape.position.x + p.x, y: shape.position.y + p.y };
    };
    const endMoved = (end: "from" | "to") => {
      if (!was || was[end] !== line[end]) return false;
      const a = endAt(was, end);
      const b = endAt(line, end);
      return Math.abs(a.x - b.x) > 0.01 || Math.abs(a.y - b.y) > 0.01;
    };
    const unjoin = movedAlone ? ends.filter(endMoved) : gone;
    if (unjoin.length === 0 && changed.length === 0 && !(movedAlone && ends.length)) continue;
    let next: Shape = line;
    if (unjoin.length) {
      const rest = { ...next } as Shape & { from?: ObjectId; to?: ObjectId };
      for (const end of unjoin) delete rest[end];
      next = rest;
    }
    next = snapEnds(after, next);
    const patch: Record<string, unknown> = {};
    if (lineMoved(line, next)) {
      patch.position = next.position;
      patch.points = next.points;
      patch.size = next.size;
    }
    commands.push({
      type: "update",
      id,
      patch,
      ...(unjoin.length ? { clear: [...unjoin] } : {}),
    } as Command);
  }
  return commands.filter((c) => c.type !== "update" || Object.keys(c.patch).length > 0 || (c.clear?.length ?? 0) > 0);
}

/** The command with what joined ends need to follow it, as one batch (one undo step). */
export function withBindings(doc: WorkspaceDocument, command: Command): Command {
  let after: WorkspaceDocument;
  try {
    after = applyCommand(doc, command).doc;
  } catch {
    return command;
  }
  const follow = followBindings(doc, after);
  return follow.length ? { type: "batch", commands: [command, ...follow] } : command;
}
