import { attachmentPoints, canJoin, followBindings, type Anchor } from "../../doc/bindings";
import { applyCommand } from "../../doc/commands";
import { isLineKind, objectOf, type DocObject, type ObjectId, type WorkspaceDocument } from "../../doc/types";
import { moveChanges } from "./moving";

/**
 * Joining a line's or arrow's ends to other objects on the board (the owner's request, 30 November 2026):
 * while an end is dragged, or a line drawn, every other object shows small attachment points on its corners
 * and the middles of its sides; an end let go very near one is joined there, and nowhere else snaps. Lines
 * joined to objects follow them live as they're moved, resized or turned. The rules for where joined ends go
 * are the document's (src/doc/bindings.ts).
 */

/** How near an attachment point, in screen pixels, an end has to be to join it. */
export const ATTACH_REACH_PX = 12;
/** How near an object, in screen pixels, a dragged end has to come for its attachment points to show. */
export const SHOW_POINTS_PX = 32;

/**
 * The objects whose attachment points show with an end at `at`: those it's within `reach` canvas units of
 * (of the box round their points), not `except` (the line itself). Only the objects an end comes close to
 * show them (the owner's request, 1 December 2026).
 */
export function objectsNear(
  doc: WorkspaceDocument,
  at: { x: number; y: number },
  reach: number,
  except: readonly ObjectId[] = [],
): ObjectId[] {
  return doc.order.filter((id) => {
    const obj = objectOf(doc, id);
    if (!obj || except.includes(id) || !canJoin(obj)) return false;
    const pts = attachmentPoints(obj).map((p) => p.at);
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    return (
      at.x >= Math.min(...xs) - reach &&
      at.x <= Math.max(...xs) + reach &&
      at.y >= Math.min(...ys) - reach &&
      at.y <= Math.max(...ys) + reach
    );
  });
}

/** What the board shows while an end is dragged: the objects with their points showing, and the point it'd join. */
export interface AttachShown {
  ids: ObjectId[];
  hot: Attachment | null;
  zoom: number;
}

/** Whether two showings are the same (so the board isn't drawn again for nothing). */
export function sameShown(a: AttachShown | null, b: AttachShown): boolean {
  return (
    a !== null &&
    a.zoom === b.zoom &&
    a.ids.length === b.ids.length &&
    a.ids.every((id, i) => id === b.ids[i]) &&
    (a.hot === b.hot ||
      (a.hot !== null &&
        b.hot !== null &&
        a.hot.id === b.hot.id &&
        a.hot.anchor.x === b.hot.anchor.x &&
        a.hot.anchor.y === b.hot.anchor.y))
  );
}

/** The attachment point an end is on or about to join. */
export interface Attachment {
  id: ObjectId;
  anchor: Anchor;
}

/**
 * The joined lines that would move if `before` became `after` (an object moved, resized or turned), as they'd
 * be then, by id; leaving out those in `except` (moving themselves, or being dragged).
 */
export function followingLines(
  before: WorkspaceDocument,
  after: WorkspaceDocument,
  except: ReadonlySet<ObjectId> = new Set(),
): Record<ObjectId, DocObject> | null {
  const follow = followBindings(before, after).filter((c) => c.type === "update" && !except.has(c.id));
  if (!follow.length) return null;
  const next = applyCommand(after, { type: "batch", commands: follow }).doc;
  const lines: Record<ObjectId, DocObject> = {};
  for (const c of follow) if (c.type === "update" && next.objects[c.id]) lines[c.id] = next.objects[c.id]!;
  return lines;
}

/** Whether any line is joined to one of these objects (and isn't one of them): only then do lines follow a move. */
export function hasJoinedLines(doc: WorkspaceDocument, ids: readonly ObjectId[]): boolean {
  const moving = new Set(ids);
  return doc.order.some((id) => {
    const o = objectOf(doc, id);
    return (
      o?.type === "shape" &&
      isLineKind(o.kind) &&
      !moving.has(id) &&
      ((o.from !== undefined && moving.has(o.from)) || (o.to !== undefined && moving.has(o.to)))
    );
  });
}

/** The joined lines as they'd be with these objects moved by (dx, dy), for a move's live preview. */
export function linesFollowingMove(
  doc: WorkspaceDocument,
  ids: readonly ObjectId[],
  dx: number,
  dy: number,
): Record<ObjectId, DocObject> | null {
  const changes = moveChanges(doc, ids, dx, dy);
  if (!changes.length) return null;
  const after = applyCommand(doc, {
    type: "batch",
    commands: changes.flatMap((c) =>
      c.kind === "update" ? [{ type: "update" as const, id: c.id, patch: c.patch }] : [],
    ),
  }).doc;
  return followingLines(doc, after, new Set(ids));
}
