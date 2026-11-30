import { hasInlineMath } from "../../doc/inlineMath";
import type { DocObject, ObjectId, WorkspaceDocument } from "../../doc/types";

/** Whether an object is drawn in the board's HTML layer (MathLayer), which is above the SVG drawing. */
const inHtml = (obj: DocObject) =>
  obj.type === "equation" || obj.type === "graph" || (obj.type === "text" && hasInlineMath(obj.text));

/**
 * The objects drawn after the topmost one in the HTML layer that aren't in it themselves: drawn in an SVG above
 * that layer, so what's newer (a pen stroke over a graph) shows on top of it. Empty when nothing is in it.
 */
export function drawnAboveMath(doc: WorkspaceDocument): ReadonlySet<ObjectId> {
  let top = -1;
  doc.order.forEach((id, i) => {
    const obj = doc.objects[id];
    if (obj && inHtml(obj)) top = i;
  });
  return new Set(doc.order.slice(top + 1).filter((id) => doc.objects[id]));
}
