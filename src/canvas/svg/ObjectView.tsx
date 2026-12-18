import { memo } from "react";
import { describeInDocument } from "../../doc/describe";
import { frameContentsByFrame } from "../../doc/frames";
import { displayName, typeName } from "../../doc/naming";
import type { DocObject, ObjectId, WorkspaceDocument } from "../../doc/types";
import { clipFrameOf, clipIdFor, elementIdFor, objectTransform } from "./drawing";
import { drawObject } from "./objects";
import { PAUSED_MESSAGE, tileLinkStatus } from "../../doc/tileLink";
import { useFocusMode } from "../../ui/focusMode";
import { drawnBounds } from "./drawing";
import { leadOf, strokeGroupOf } from "./readingOrder";
import { groupName } from "./strokeGroups";
import { useOpenStrokeGroups } from "./strokeGroupState";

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
export const ObjectView = memo(
  function ObjectView({
    object,
    clipTo,
    description,
    inert,
    stroke,
    note,
  }: {
    object: DocObject;
    /** A line the drawing shows beside the object (a mat whose link is paused says so under itself). */
    note?: string;
    clipTo?: string;
    description: string;
    /**
     * Pen strokes written together (the list drawer's groups): the group's first stroke, its name and its size.
     * Until the person opens it (Enter) the first stroke is the one Tab stop and description for all, and the others
     * are hidden from screen readers and Tab.
     */
    stroke?: { readonly lead: ObjectId; readonly name: string; readonly size: number };
    /** On the locked background: drawn, but no Tab stop, no name and out of the pointer's reach. */
    inert?: boolean;
  }) {
    const descId = elementIdFor("mc-desc", object.id);
    // Focus mode: all but the object in focus (and what's in it, if it's a frame) is dimmed.
    const focusId = useFocusMode((s) => (s.on ? s.id : null));
    const opened = useOpenStrokeGroups((s) => (stroke ? s.open.has(stroke.lead) : false));
    const isLead = stroke?.lead === object.id;
    const closedMember = stroke !== undefined && !isLead && !opened;
    // Focus mode: a closed group is in focus as a whole.
    const focused = focusId === object.id || (closedMember && focusId === stroke.lead);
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
          <g transform={objectTransform(object)}>{drawObject(object, note)}</g>
        </g>
      );
    if (closedMember)
      return (
        <g
          data-object-id={object.id}
          data-object-type={object.type}
          data-stroke-group={stroke.lead}
          clipPath={clipTo ? `url(#${clipIdFor(clipTo)})` : undefined}
          className={dim ? "mc-dim" : undefined}
          aria-hidden="true"
        >
          <g transform={objectTransform(object)}>{drawObject(object, note)}</g>
        </g>
      );
    const asGroup = isLead && !opened;
    return (
      <g
        data-object-id={object.id}
        data-object-type={object.type}
        data-kind={object.type === "shape" ? object.kind : undefined}
        data-stroke-group={stroke?.lead}
        clipPath={clipTo ? `url(#${clipIdFor(clipTo)})` : undefined}
        tabIndex={0}
        role="group"
        aria-roledescription={asGroup ? "pen strokes" : typeName(object).toLowerCase()}
        aria-label={asGroup ? stroke.name : displayName(object)}
        aria-describedby={descId}
        className={dim ? "mc-dim" : undefined}
        data-focus={focused ? "" : undefined}
      >
        <desc id={descId}>
          {asGroup
            ? `${stroke.size} strokes written together. Press Enter to go through them one at a time, Escape to close them again.`
            : description}
        </desc>
        {focused ? <FocusMark object={object} /> : null}
        <g transform={objectTransform(object)} aria-hidden="true">
          {drawObject(object, note)}
        </g>
      </g>
    );
  },
  // A group is worked out anew with every edit: it is the same when its first stroke, name and size are.
  (a, b) =>
    a.object === b.object &&
    a.clipTo === b.clipTo &&
    a.description === b.description &&
    a.inert === b.inert &&
    a.note === b.note &&
    a.stroke?.lead === b.stroke?.lead &&
    a.stroke?.name === b.stroke?.name &&
    a.stroke?.size === b.stroke?.size,
);

/** What a mat says under itself: its link to an equation is paused (decision 15). */
function tileNote(doc: WorkspaceDocument, mat: Extract<DocObject, { type: "tiles" }>): string | undefined {
  return tileLinkStatus(doc, mat).status === "paused" ? PAUSED_MESSAGE : undefined;
}

/** A pen stroke's group, as `ObjectView` takes it. */
function strokeOf(doc: WorkspaceDocument, id: ObjectId) {
  const group = strokeGroupOf(doc, id);
  return group ? { lead: leadOf(group), name: groupName(group), size: group.ids.length } : undefined;
}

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
            stroke={strokeOf(doc, id)}
            note={obj.type === "tiles" ? tileNote(doc, obj) : undefined}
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
