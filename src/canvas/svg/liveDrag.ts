import { useMemo } from "react";
import { create } from "zustand";
import { applyCommand } from "../../doc/commands";
import type { DocObject, GraphLabelPlace, ObjectId, Point, Port, WorkspaceDocument } from "../../doc/types";
import { objectOf } from "../../doc/types";
import { moveChanges } from "./moving";

/**
 * What a drag shows before it is let go (T7, T20, T21, T38): the wires, connection points and function labels are
 * drawn from the document plus this transient state, so they follow a move, a resize or a label being dragged as it
 * happens. Nothing here is written to the document: one command is made on drop (one undo step, one Yjs update).
 *
 * Writes are batched to one a frame (`queueLive`), and only the wire and point layers read this, so the rest of the
 * board isn't drawn again. A state belongs to the document it began on (`base`): once the dropped change is in, the
 * document is a new one and the state is ignored, so there is never a frame with both.
 */
export interface LiveState {
  /** The document the move, resize and label place were worked out from. */
  readonly base: WorkspaceDocument | null;
  /** Objects being moved, and by how much (board units). */
  readonly move: { readonly ids: readonly ObjectId[]; readonly dx: number; readonly dy: number } | null;
  /** Objects as a resize or turn in progress leaves them. */
  readonly objects: Readonly<Record<ObjectId, DocObject>> | null;
  /** A function label being dragged: where it would land. */
  readonly label: { readonly graph: ObjectId; readonly fn: string; readonly place: GraphLabelPlace } | null;
  /** A wire being dragged: the point it left and where the pointer is (board units); `to` snaps to a point it may join. */
  readonly wire: { readonly from: Port; readonly to: Point } | null;
  /** The board's zoom, and a counter bumped when a label is measured: the labels' points depend on both. */
  readonly zoom: number;
  readonly measured: number;
}

export const useLiveDrag = create<LiveState>(() => ({
  base: null,
  move: null,
  objects: null,
  label: null,
  wire: null,
  zoom: 1,
  measured: 0,
}));

let pending: Partial<LiveState> | null = null;
let frame = 0;
const frames = (run: () => void): number =>
  typeof requestAnimationFrame === "function" ? requestAnimationFrame(run) : (setTimeout(run, 16) as unknown as number);

/** Shows this on the next frame; several writes in one frame make one drawing. */
export function queueLive(patch: Partial<LiveState>): void {
  pending = { ...pending, ...patch };
  if (frame) return;
  frame = frames(() => {
    frame = 0;
    const next = pending;
    pending = null;
    if (next) useLiveDrag.setState(next);
  });
}

/** Ends every live state at once (a drop, a cancel). */
export function clearLive(): void {
  pending = null;
  const s = useLiveDrag.getState();
  if (s.base || s.move || s.objects || s.label || s.wire) {
    useLiveDrag.setState({ base: null, move: null, objects: null, label: null, wire: null });
  }
}

/** The document as the live state leaves it; the same object if there is none (or it began on another document). */
export function liveDoc(
  doc: WorkspaceDocument,
  s: Pick<LiveState, "base" | "move" | "objects" | "label">,
): WorkspaceDocument {
  if (s.base !== doc || (!s.move && !s.objects && !s.label)) return doc;
  let out = doc;
  if (s.objects) out = { ...out, objects: { ...out.objects, ...s.objects } };
  if (s.move) {
    const changes = moveChanges(out, s.move.ids, s.move.dx, s.move.dy).flatMap((c) =>
      c.kind === "update" ? [{ type: "update" as const, id: c.id, patch: c.patch }] : [],
    );
    if (changes.length) out = applyCommand(out, { type: "batch", commands: changes }).doc;
  }
  if (s.label) {
    const graph = objectOf(out, s.label.graph);
    if (graph?.type === "graph") {
      const labelPlaces = { ...graph.labelPlaces, [s.label.fn]: s.label.place };
      out = { ...out, objects: { ...out.objects, [graph.id]: { ...graph, labelPlaces } } };
    }
  }
  return out;
}

/** The document with the live drag applied, for the layers that draw wires, points and labels. */
export function useLiveDoc(doc: WorkspaceDocument): WorkspaceDocument {
  const base = useLiveDrag((s) => s.base);
  const move = useLiveDrag((s) => s.move);
  const objects = useLiveDrag((s) => s.objects);
  const label = useLiveDrag((s) => s.label);
  // The labels' points depend on the zoom and on how big each label measured: draw again when either changes.
  useLiveDrag((s) => s.zoom);
  useLiveDrag((s) => s.measured);
  return useMemo(() => liveDoc(doc, { base, move, objects, label }), [doc, base, move, objects, label]);
}
