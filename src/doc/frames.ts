import { displayName } from "./naming";
import { type DocObject, type Frame, type ObjectId, objectOf, type WorkspaceDocument } from "./types";

/**
 * Frames hold other objects together. What's in a frame is marked on each
 * object by its `frameId` (see types.ts); these helpers read it from the
 * document's side: what a frame holds, and the order the outline lists them in.
 */

/** The frame an object is in, if that frame is on the board. */
export function frameOf(doc: WorkspaceDocument, obj: DocObject): Frame | undefined {
  if (!obj.frameId || obj.type === "frame") return undefined;
  const frame = objectOf(doc, obj.frameId);
  return frame?.type === "frame" ? frame : undefined;
}

/** What each frame holds, in stacking order (bottom first). Empty frames are included. */
export function frameContentsByFrame(doc: WorkspaceDocument): Map<ObjectId, DocObject[]> {
  const contents = new Map<ObjectId, DocObject[]>();
  for (const id of doc.order) {
    const obj = objectOf(doc, id);
    if (obj?.type === "frame" && !contents.has(id)) contents.set(id, []);
  }
  for (const id of doc.order) {
    const obj = objectOf(doc, id);
    const frame = obj ? frameOf(doc, obj) : undefined;
    if (obj && frame) contents.get(frame.id)?.push(obj);
  }
  return contents;
}

/** What one frame holds, in stacking order. */
export function frameContents(doc: WorkspaceDocument, frameId: ObjectId): DocObject[] {
  return frameContentsByFrame(doc).get(frameId) ?? [];
}

/** The frames on the board, in stacking order. */
export function framesOf(doc: WorkspaceDocument): Frame[] {
  return doc.order.map((id) => objectOf(doc, id)).filter((o): o is Frame => o?.type === "frame");
}

/**
 * The order the outline lists objects in: stacking order, except that a frame
 * and everything in it are listed together, the frame first, where the first of
 * them comes in the stacking order. So what's in a frame reads right after it.
 */
export function outlineOrder(doc: WorkspaceDocument): ObjectId[] {
  const contents = frameContentsByFrame(doc);
  if (contents.size === 0) return [...doc.order];
  const listed = new Set<ObjectId>();
  const order: ObjectId[] = [];
  const add = (id: ObjectId) => {
    if (listed.has(id)) return;
    listed.add(id);
    order.push(id);
  };
  for (const id of doc.order) {
    const obj = objectOf(doc, id);
    if (!obj) continue;
    const frameId = obj.type === "frame" ? id : frameOf(doc, obj)?.id;
    if (!frameId) {
      add(id);
      continue;
    }
    add(frameId);
    for (const inside of contents.get(frameId) ?? []) add(inside.id);
  }
  return order;
}

/** Names read as a list: "A", "A and B", "A, B and C". */
export function listOfNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * What a frame holds ("Holds 2 objects: Rectangle 1 and Oval 1"), or which
 * frame an object is in ("In Frame 1"). Empty for an object in no frame.
 * `contents` can be passed when it's already known (see frameContentsByFrame).
 */
export function framePhrase(doc: WorkspaceDocument, obj: DocObject, contents?: readonly DocObject[]): string {
  if (obj.type === "frame") {
    const held = contents ?? frameContents(doc, obj.id);
    if (held.length === 0) return "Nothing in it yet";
    const count = held.length === 1 ? "1 object" : `${held.length} objects`;
    return `Holds ${count}: ${listOfNames(held.map(displayName))}`;
  }
  const frame = frameOf(doc, obj);
  return frame ? `In ${displayName(frame)}` : "";
}
