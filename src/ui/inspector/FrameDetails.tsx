import { Frame as FrameIcon, LogOut, SquareDashedMousePointer } from "lucide-react";
import type { WorkspaceActions } from "../../doc/actions";
import { frameContents, frameOf, framesOf } from "../../doc/frames";
import { displayName } from "../../doc/naming";
import type { DocObject, Frame, ObjectId, WorkspaceDocument } from "../../doc/types";
import { Button } from "../base";
import { ChoiceField } from "./ChoiceField";

/**
 * What's in a frame, each with a button to take it out, and a button to select
 * them all (Excalidraw's "Select all elements in frame"). The keyboard way to
 * see and change what a frame holds; on the board, things are dragged in and out.
 */
export function FrameContents({
  frame,
  doc,
  actions,
}: {
  frame: Frame;
  doc: WorkspaceDocument;
  actions: WorkspaceActions;
}) {
  const inside = frameContents(doc, frame.id);
  return (
    <section aria-labelledby="frame-contents-heading" className="flex flex-col gap-2">
      <h3 id="frame-contents-heading" className="font-semibold">
        In this frame
      </h3>
      {inside.length === 0 ? (
        <p className="text-sm text-muted">
          Nothing yet. Drag objects onto it on the board, or choose this frame under “Frame” in an object’s details.
        </p>
      ) : (
        <>
          <ul className="flex flex-col gap-1">
            {inside.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate">{displayName(o)}</span>
                <Button icon={<LogOut size={18} />} onClick={() => actions.putInFrame([o.id], null)}>
                  {/* "Take out Rectangle 1": the visible words first, then which one (WCAG 2.5.3). */}
                  Take out<span className="sr-only"> {displayName(o)}</span>
                </Button>
              </li>
            ))}
          </ul>
          <div>
            <Button
              icon={<SquareDashedMousePointer size={20} />}
              onClick={() => actions.select(inside.map((o) => o.id))}
            >
              Select what’s in it
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

const NO_FRAME = "none";

/** Which frame an object is in, chosen from the frames on the board. Shown only when there are frames. */
export function FrameChoice({
  obj,
  doc,
  actions,
}: {
  obj: DocObject;
  doc: WorkspaceDocument;
  actions: WorkspaceActions;
}) {
  const frames = framesOf(doc);
  if (frames.length === 0) return null;
  return (
    <ChoiceField<string>
      label="Frame"
      value={frameOf(doc, obj)?.id ?? NO_FRAME}
      options={[
        { value: NO_FRAME, label: "Not in a frame" },
        ...frames.map((f) => ({ value: f.id, label: displayName(f) })),
      ]}
      hint="The frame it’s in moves it along and keeps it together with what else is in it."
      onChange={(frameId) => actions.putInFrame([obj.id], frameId === NO_FRAME ? null : frameId)}
    />
  );
}

/** A new frame around these objects, with them in it: the keyboard way to "Wrap selection in frame". */
export function WrapInFrameButton({
  ids,
  onWrap,
}: {
  ids: readonly ObjectId[];
  onWrap(ids: readonly ObjectId[]): void;
}) {
  return (
    <Button icon={<FrameIcon size={20} />} onClick={() => onWrap(ids)}>
      Put in a new frame
    </Button>
  );
}
