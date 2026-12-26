/**
 * The documents drawn with the board's but never reached: the backdrop under it (a page's locked background, a
 * student's work under a teacher's marks) and the overlay above it (a teacher's marks over a student's work).
 */
import type { DocObject, ObjectId, WorkspaceDocument } from "../../doc/types";

export interface Drawn {
  /** What to draw, bottom first. The board's own document when there is nothing else. */
  drawn: WorkspaceDocument;
  /** What of `drawn` is out of reach. */
  inertIds: ReadonlySet<ObjectId> | undefined;
}

export function withReference(
  shown: WorkspaceDocument,
  backdrop: WorkspaceDocument | null | undefined,
  overlay: WorkspaceDocument | null | undefined,
): Drawn {
  if (!backdrop?.order.length && !overlay?.order.length) return { drawn: shown, inertIds: undefined };
  // The board's own object wins an id both have, so it stays reachable.
  const others = (part: WorkspaceDocument | null | undefined) =>
    (part?.order ?? []).filter((id) => !Object.hasOwn(shown.objects, id));
  const under = others(backdrop);
  const over = others(overlay).filter((id) => !under.includes(id));
  const taken = (part: WorkspaceDocument | null | undefined, ids: ObjectId[]) =>
    ids.map((id) => [id, part!.objects[id]!] as const);
  return {
    drawn: {
      ...shown,
      objects: Object.fromEntries([
        ...taken(backdrop, under),
        ...Object.entries(shown.objects),
        ...taken(overlay, over),
      ]),
      order: [...under, ...shown.order, ...over],
      links: { ...backdrop?.links, ...overlay?.links, ...shown.links },
    },
    inertIds: new Set([...under, ...over]),
  };
}

/**
 * What a picture of the whole board holds (printing, Copy picture): all that is drawn, bottom first, as it is seen. A
 * blank worksheet (`withoutStudents`) has neither what a student put there nor the overlay: a teacher's marks are
 * about one student's work.
 */
export function pictured(
  shown: WorkspaceDocument,
  backdrop: WorkspaceDocument | null | undefined,
  overlay: WorkspaceDocument | null | undefined,
  { withoutStudents = false }: { withoutStudents?: boolean } = {},
): DocObject[] {
  const { drawn } = withReference(shown, backdrop, withoutStudents ? null : overlay);
  return drawn.order
    .map((id) => drawn.objects[id])
    .filter((o): o is DocObject => Boolean(o) && !(withoutStudents && o!.byStudent));
}
