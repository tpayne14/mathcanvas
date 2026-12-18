import { calculatorSize } from "./calculator";
import { xboxSize } from "./xbox";
import { gridMathSize } from "./gridMath";
import { hasInlineMath, splitInlineMath } from "./inlineMath";
import type { ObjectChange } from "./actions";
import type { Command } from "./commands";
import { createFrame } from "./factories";
import { frameContents, frameOf } from "./frames";
import { boundsOfPoints, type Bounds } from "./geometry";
import { displayName, nextAutoLabel } from "./naming";
import { objectOf, type DocObject, type Frame, type ObjectId, type ObjectPatch, type WorkspaceDocument } from "./types";

/** Room left around the objects in a new frame, as Excalidraw's "Wrap selection in frame" leaves. */
export const FRAME_PADDING = 16;

export interface FrameActions {
  /** Puts objects in a frame, or takes them out of theirs (`null`), as one undo step. Frames are skipped. */
  putInFrame(ids: readonly ObjectId[], frameId: ObjectId | null): boolean;
  /**
   * A new frame around objects, with them in it, as one undo step (like
   * "Wrap selection in frame" on the canvas). `bounds` is the box they take up
   * on the board; the frame leaves a little room around it. Frames are skipped.
   */
  wrapInFrame(ids: readonly ObjectId[], bounds: Bounds): Frame | null;
}

interface FrameActionDeps {
  doc(): WorkspaceDocument;
  execute(command: Command, label: string, select?: readonly ObjectId[]): boolean;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** "the object in it", "the 2 objects in it": what a frame holds, in an announcement. */
export function theObjectsInIt(n: number): string {
  return n === 1 ? "the object in it" : `the ${n} objects in it`;
}

export function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "Rectangle 1" for one object, "2 objects" for more. */
function nameOrCount(objects: readonly DocObject[]): string {
  return objects.length === 1 ? displayName(objects[0]!) : plural(objects.length, "object");
}

export function createFrameActions({ doc, execute }: FrameActionDeps): FrameActions {
  return {
    putInFrame(ids, frameId) {
      const current = doc();
      const frame = frameId ? objectOf(current, frameId) : undefined;
      if (frameId && frame?.type !== "frame") return false;
      const targets = ids
        .map((id) => objectOf(current, id))
        .filter((o): o is DocObject => Boolean(o) && o!.type !== "frame" && (o!.frameId ?? null) !== frameId);
      if (targets.length === 0) return false;
      const commands: Command[] = targets.map((o) => ({ type: "update", id: o.id, patch: { frameId } }));
      const from = frameOf(current, targets[0]!);
      const label = frame
        ? `Put ${nameOrCount(targets)} in ${displayName(frame)}`
        : `Took ${nameOrCount(targets)} out of ${from && targets.every((o) => o.frameId === from.id) ? displayName(from) : "their frames"}`;
      return execute(commands.length === 1 ? commands[0]! : { type: "batch", commands }, label);
    },

    wrapInFrame(ids, bounds) {
      const current = doc();
      const targets = ids
        .map((id) => objectOf(current, id))
        .filter((o): o is DocObject => Boolean(o) && o!.type !== "frame");
      if (targets.length === 0) return null;
      const made = createFrame({
        position: { x: bounds.minX - FRAME_PADDING, y: bounds.minY - FRAME_PADDING },
        size: {
          width: bounds.maxX - bounds.minX + 2 * FRAME_PADDING,
          height: bounds.maxY - bounds.minY + 2 * FRAME_PADDING,
        },
      });
      const frame: Frame = { ...made, label: nextAutoLabel(current, made) };
      const commands: Command[] = [
        { type: "add", entries: [{ object: frame }] },
        ...targets.map((o): Command => ({ type: "update", id: o.id, patch: { frameId: frame.id } })),
      ];
      const done = execute(
        { type: "batch", commands },
        `Put ${nameOrCount(targets)} in a new frame, ${displayName(frame)}`,
        [frame.id],
      );
      return done ? frame : null;
    },
  };
}

/**
 * About the box objects take up on the board, from the document alone, for when
 * the canvas can't measure them: text and equations are guessed from their size
 * of type and length.
 */
export function estimatedBounds(objects: readonly DocObject[]): Bounds | null {
  if (objects.length === 0) return null;
  const corners = objects.flatMap((o) => {
    const { x, y } = o.position;
    switch (o.type) {
      case "text": {
        // A formula in a line counts as its LaTeX, about half a letter's width each, as equations are guessed.
        const lines = o.text
          .split("\n")
          .map((l) =>
            splitInlineMath(l).reduce((n, p) => n + (p.kind === "text" ? p.value.length : p.latex.length * 0.85), 0),
          );
        const longest = Math.max(1, ...lines);
        const tall = lines.length * o.fontSize * (hasInlineMath(o.text) ? 1.6 : 1.25);
        return [o.position, { x: x + longest * o.fontSize * 0.6, y: y + tall }];
      }
      case "note":
        return [o.position, { x: x + o.size.width, y: y + o.size.height }];
      case "glossaryCard":
        return [o.position, { x: x + o.width, y: y + o.fontSize * 16 }];
      case "equation":
        return [o.position, { x: x + Math.max(1, o.latex.length) * o.fontSize * 0.5, y: y + o.fontSize * 1.5 }];
      case "system": {
        const longest = Math.max(1, ...o.rows.map((r) => r.latex.length));
        return [
          o.position,
          { x: x + longest * o.fontSize * 0.5 + o.fontSize, y: y + o.rows.length * o.fontSize * 1.6 },
        ];
      }
      case "freehand":
      case "shape":
        if (o.points.length) return o.points.map((p) => ({ x: x + p.x, y: y + p.y }));
        return [o.position, { x: x + o.size.width, y: y + o.size.height }];
      case "xbox": {
        const { width, height } = xboxSize(o.unit);
        return [o.position, { x: x + width, y: y + height }];
      }
      case "calculator": {
        const { width, height } = calculatorSize(o.unit);
        return [o.position, { x: x + width, y: y + height }];
      }
      case "tiles":
        return [o.position, { x: x + o.size.width, y: y + o.size.height }];
      case "gridMath": {
        const { width, height } = gridMathSize(o);
        return [o.position, { x: x + width, y: y + height }];
      }
      default:
        return [o.position, { x: x + o.size.width, y: y + o.size.height }];
    }
  });
  return boundsOfPoints(corners);
}

/**
 * A frame copied on the canvas brings its name along. One named automatically
 * ("Frame 1") gets the next free automatic name instead, so no two frames are
 * called the same unless someone chose that; a name someone typed is kept.
 */
export function withoutCopiedFrameNames(doc: WorkspaceDocument, objects: readonly DocObject[]): DocObject[] {
  const taken = new Set(doc.order.map((id) => objectOf(doc, id)?.label));
  return objects.map((obj) => {
    if (obj.type !== "frame" || !/^Frame \d+$/.test(obj.label)) return obj;
    if (!taken.has(obj.label)) {
      taken.add(obj.label);
      return obj;
    }
    return { ...obj, label: "" };
  });
}

/** These objects, and everything in any frame among them, each once: what moves when a frame moves. */
export function withFrameContents(doc: WorkspaceDocument, ids: readonly ObjectId[]): ObjectId[] {
  const all = new Set<ObjectId>();
  for (const id of ids) {
    if (!objectOf(doc, id)) continue;
    all.add(id);
    if (objectOf(doc, id)!.type === "frame") for (const inside of frameContents(doc, id)) all.add(inside.id);
  }
  return [...all];
}

type Update = Extract<ObjectChange, { kind: "update" }>;

const onlyFrameId = (patch: ObjectPatch) => Object.keys(patch).every((k) => k === "frameId");

/**
 * How a change from the canvas that involves frames is announced ("Put 2
 * objects in a new frame, Frame 1", "Took Oval 1 out of Frame 1", "Moved Frame 1
 * and the 2 objects in it"), or null for one that doesn't.
 * `verb` names an update the usual way ("Moved", "Resized").
 */
export function frameChangeLabel(
  doc: WorkspaceDocument,
  changes: { adds: readonly DocObject[]; updates: readonly Update[]; deletes: readonly ObjectId[] },
  verb: (patch: ObjectPatch) => string,
): string | null {
  const { adds, updates, deletes } = changes;
  const updated = (u: Update) => objectOf(doc, u.id)!;
  const joined = updates.filter((u) => u.patch.frameId);
  const left = updates.filter((u) => u.patch.frameId === null);
  const frameOfId = (id: ObjectId | null | undefined) =>
    (id ? (objectOf(doc, id) ?? adds.find((a) => a.id === id)) : undefined) as DocObject | undefined;

  // A new frame with things put in it: "Wrap selection in frame".
  const newFrames = adds.filter((a) => a.type === "frame");
  if (newFrames.length === 1 && adds.length === 1 && deletes.length === 0 && updates.length > 0) {
    const frame = newFrames[0]!;
    if (updates.every((u) => onlyFrameId(u.patch) && u.patch.frameId === frame.id)) {
      return `Put ${nameOrCount(updates.map(updated))} in a new frame, ${displayName(frame)}`;
    }
  }
  if (adds.length) return null;

  // A frame deleted: what was in it stays on the board.
  const deletedFrames = deletes.map((id) => objectOf(doc, id)).filter((o) => o?.type === "frame");
  if (deletedFrames.length === 1 && deletes.length === 1 && updates.every((u) => u.patch.frameId === null)) {
    const kept = frameContents(doc, deletedFrames[0]!.id).length;
    return kept
      ? `Deleted ${displayName(deletedFrames[0]!)}. ${capitalized(theObjectsInIt(kept))} stayed on the board`
      : null;
  }
  if (deletes.length) return null;

  // A frame moved or resized on the canvas, with what's in it.
  const frameUpdates = updates.filter((u) => objectOf(doc, u.id)?.type === "frame");
  if (frameUpdates.length === 1) {
    const frame = updated(frameUpdates[0]!);
    const others = updates.filter((u) => u !== frameUpdates[0]);
    // Its name typed above it on the board.
    const { label } = frameUpdates[0]!.patch;
    if (others.length === 0 && label !== undefined && Object.keys(frameUpdates[0]!.patch).length === 1) {
      return label.trim()
        ? `Renamed ${displayName(frame)} to ${label.trim()}`
        : `Removed the name of ${displayName(frame)}`;
    }
    const inside = new Set(frameContents(doc, frame.id).map((o) => o.id));
    const frameVerb = verb(frameUpdates[0]!.patch);
    if (frameVerb === "Moved" && others.length && others.every((u) => inside.has(u.id) && verb(u.patch) === "Moved")) {
      return `Moved ${displayName(frame)} and ${theObjectsInIt(others.length)}`;
    }
    if (others.every((u) => onlyFrameId(u.patch))) {
      const count = inside.size + joined.length - left.length;
      return others.length ? `${frameVerb} ${displayName(frame)}. It holds ${plural(count, "object")} now` : null;
    }
    return null;
  }
  if (frameUpdates.length) return null;

  // Things put in or taken out of a frame (dragged in or out, or from the menu).
  if (joined.length === updates.length && updates.length) {
    const frame = frameOfId(joined[0]!.patch.frameId);
    if (!frame || !joined.every((u) => u.patch.frameId === frame.id)) return null;
    const moved = updates.every((u) => onlyFrameId(u.patch)) ? "Put" : `${verb(updates[0]!.patch)}`;
    const what = nameOrCount(updates.map(updated));
    return moved === "Put" ? `Put ${what} in ${displayName(frame)}` : `${moved} ${what} into ${displayName(frame)}`;
  }
  if (left.length === updates.length && updates.length) {
    const from = frameOf(doc, updated(left[0]!));
    const fromName = from && left.every((u) => updated(u).frameId === from.id) ? displayName(from) : "their frames";
    const what = nameOrCount(updates.map(updated));
    return updates.every((u) => onlyFrameId(u.patch))
      ? `Took ${what} out of ${fromName}`
      : `${verb(updates[0]!.patch)} ${what} out of ${fromName}`;
  }
  return null;
}
