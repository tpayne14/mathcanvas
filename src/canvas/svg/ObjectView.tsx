import { memo } from "react";
import { describeInDocument } from "../../doc/describe";
import { frameContentsByFrame } from "../../doc/frames";
import { displayName, typeName } from "../../doc/naming";
import type { DocObject, ObjectId, WorkspaceDocument } from "../../doc/types";
import { clipFrameOf, clipIdFor, elementIdFor, objectTransform } from "./drawing";
import { drawObject } from "./objects";
import { useFocusMode } from "../../ui/focusMode";
import { drawnBounds } from "./drawing";

/**
 * One object on the board: an outer `<g data-object-id>` in canvas units (cut off at its frame's edges,
 * when it's in one) holding its drawing, placed and turned by an inner `<g transform>`. The clip is on the
 * outer group so it doesn't turn with the object.
 *
 * It's in the accessibility tree as the outline shows it (docs/canvas-plan.md, section 4): one Tab stop,
 * a group whose role is said as its type ("rectangle"), named by `displayName` and described by the
 * outline's own description in a `<desc>` (not `<title>`, which would show a tooltip on hover). The
 * drawing itself is hidden from screen readers: what it shows is in the description. Tab order, focus
 * and keys are handled for the whole board in SvgCanvas.
 *
 * Memoized on the object's reference (and its description, which also depends on its frame): commands
 * and the Yjs read-back keep an unchanged object the same object, so an edit draws only what it changed
 * (docs/canvas-plan.md, section 2).
 */
export const ObjectView = memo(function ObjectView({
  object,
  clipTo,
  description,
  inert,
}: {
  object: DocObject;
  clipTo?: string;
  description: string;
  /** On the locked background: drawn, but no Tab stop, no name and out of the pointer's reach. */
  inert?: boolean;
}) {
  const descId = elementIdFor("mc-desc", object.id);
  // Focus mode: all but the object in focus (and what's in it, if it's a frame) is dimmed.
  const focusId = useFocusMode((s) => (s.on ? s.id : null));
  const focused = focusId === object.id;
  const dim = focusId !== null && !focused && clipTo !== focusId;
  if (inert)
    return (
      <g
        data-object-id={object.id}
        data-object-type={object.type}
        data-inert=""
        className="mc-inert"
        clipPath={clipTo ? `url(#${clipIdFor(clipTo)})` : undefined}
        aria-hidden="true"
      >
        <g transform={objectTransform(object)}>{drawObject(object)}</g>
      </g>
    );
  return (
    <g
      data-object-id={object.id}
      data-object-type={object.type}
      data-kind={object.type === "shape" ? object.kind : undefined}
      clipPath={clipTo ? `url(#${clipIdFor(clipTo)})` : undefined}
      tabIndex={0}
      role="group"
      aria-roledescription={typeName(object).toLowerCase()}
      aria-label={displayName(object)}
      aria-describedby={descId}
      className={dim ? "mc-dim" : undefined}
      data-focus={focused ? "" : undefined}
    >
      <desc id={descId}>{description}</desc>
      {focused ? <FocusMark object={object} /> : null}
      <g transform={objectTransform(object)} aria-hidden="true">
        {drawObject(object)}
      </g>
    </g>
  );
});

/**
 * Every object, bottom first (`doc.order`), so stacking is DOM order; `only` or `except` draw just some of
 * them (the layers above and below the HTML layer).
 */
export const Objects = memo(function Objects({
  doc,
  only,
  except,
  inert,
}: {
  doc: WorkspaceDocument;
  only?: ReadonlySet<ObjectId>;
  except?: ReadonlySet<ObjectId>;
  /** The locked background's objects (see `ObjectView`). */
  inert?: ReadonlySet<ObjectId>;
}) {
  const contents = frameContentsByFrame(doc);
  return (
    <>
      {doc.order.map((id) => {
        if ((only && !only.has(id)) || except?.has(id)) return null;
        const obj = doc.objects[id];
        return obj ? (
          <ObjectView
            key={id}
            object={obj}
            clipTo={clipFrameOf(doc, obj)}
            description={inert?.has(id) ? "" : describeInDocument(doc, obj, contents.get(id))}
            inert={inert?.has(id)}
          />
        ) : null;
      })}
    </>
  );
});

/** The frame round the object in focus: dashed, so it isn't told apart by color alone. */
function FocusMark({ object }: { object: DocObject }) {
  const b = drawnBounds(object);
  const pad = 12;
  return (
    <rect
      x={b.minX - pad}
      y={b.minY - pad}
      width={b.maxX - b.minX + pad * 2}
      height={b.maxY - b.minY + pad * 2}
      rx={10}
      fill="none"
      stroke="var(--mc-focus)"
      strokeWidth={4}
      strokeDasharray="14 8"
      vectorEffect="non-scaling-stroke"
      pointerEvents="none"
      aria-hidden="true"
    />
  );
}
