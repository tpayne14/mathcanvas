/** The pretend boards on the demo's live wall: a few lines of each student's working, drawn by the real reader. */
import * as Y from "yjs";
import { createText } from "../../../doc/factories";
import { toYDoc } from "../../../doc/ydoc";
import { encodeUpdates } from "../../../../shared/boards";
import type { StaffWork } from "../../../../shared/replies";

/** The working, from the answers the work has; nothing written where nothing was answered. */
function lines(work: StaffWork): string[] {
  return work.questions.flatMap((q) => {
    const answer = work.results[q.id]?.answer;
    if (!answer || !("text" in answer)) return [];
    return [q.prompt, `x = ${answer.text}`];
  });
}

/** A board's updates as the server sends them; an empty list for a work nothing is written on. */
export function boardUpdates(work: StaffWork, after: number): Uint8Array<ArrayBuffer> {
  const written = lines(work);
  const latest = written.length ? 1 : 0;
  if (!latest || after >= latest) return encodeUpdates({ latest, more: false, updates: [] });
  const objects = written.map((text, i) =>
    createText({ id: `demo-line-${i}`, text, fontSize: 32, position: { x: 20 + (i % 2) * 40, y: 20 + i * 60 } }),
  );
  const ydoc = toYDoc({
    schemaVersion: 1,
    objects: Object.fromEntries(objects.map((o) => [o.id, o])),
    order: objects.map((o) => o.id),
  });
  return encodeUpdates({ latest, more: false, updates: [{ seq: latest, data: Y.encodeStateAsUpdate(ydoc) }] });
}
