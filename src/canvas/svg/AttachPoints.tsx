import { attachmentPoints, canJoin } from "../../doc/bindings";
import { objectOf, type ObjectId, type WorkspaceDocument } from "../../doc/types";
import type { Attachment } from "./attaching";

/**
 * The attachment points shown while an end is dragged or a line drawn: a small ring at each corner and side
 * middle of every object an end can join (not `except`, the line itself), and a bigger filled dot on the one
 * the end would join, so it's told by size and fill, not by color alone. Drawn in board units, kept the same
 * size on screen at any zoom.
 */
export function AttachPoints({
  doc,
  except,
  hot,
  zoom,
}: {
  doc: WorkspaceDocument;
  except: readonly ObjectId[];
  hot: Attachment | null;
  zoom: number;
}) {
  const r = 4 / zoom;
  return (
    <g className="mc-attach-points" aria-hidden="true">
      {doc.order.flatMap((id) => {
        const obj = objectOf(doc, id);
        if (!obj || except.includes(id) || !canJoin(obj)) return [];
        return attachmentPoints(obj).map(({ anchor, at }) => {
          const isHot = hot?.id === id && hot.anchor.x === anchor.x && hot.anchor.y === anchor.y;
          return (
            <circle
              key={`${id}:${anchor.x},${anchor.y}`}
              className="mc-attach-point"
              data-hot={isHot ? "" : undefined}
              data-attach={`${id}:${anchor.x},${anchor.y}`}
              cx={at.x}
              cy={at.y}
              r={isHot ? r * 1.75 : r}
            />
          );
        });
      })}
    </g>
  );
}
