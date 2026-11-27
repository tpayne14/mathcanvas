import { memo } from "react";
import type { DocObject, WorkspaceDocument } from "../../doc/types";
import { clipFrameOf, clipIdFor, objectTransform } from "./drawing";
import { drawObject } from "./objects";

/**
 * One object on the board: an outer `<g data-object-id>` in canvas units (cut off at its frame's edges,
 * when it's in one) holding its drawing, placed and turned by an inner `<g transform>`. The clip is on the
 * outer group so it doesn't turn with the object.
 *
 * Memoized on the object's reference: commands and the Yjs read-back keep an unchanged object the same
 * object, so an edit draws only what it changed (docs/canvas-plan.md, section 2).
 */
export const ObjectView = memo(function ObjectView({ object, clipTo }: { object: DocObject; clipTo?: string }) {
  return (
    <g
      data-object-id={object.id}
      data-object-type={object.type}
      data-kind={object.type === "shape" ? object.kind : undefined}
      clipPath={clipTo ? `url(#${clipIdFor(clipTo)})` : undefined}
    >
      <g transform={objectTransform(object)}>{drawObject(object)}</g>
    </g>
  );
});

/** Every object, bottom first (`doc.order`), so stacking is DOM order. */
export const Objects = memo(function Objects({ doc }: { doc: WorkspaceDocument }) {
  return (
    <>
      {doc.order.map((id) => {
        const obj = doc.objects[id];
        return obj ? <ObjectView key={id} object={obj} clipTo={clipFrameOf(doc, obj)} /> : null;
      })}
    </>
  );
});
