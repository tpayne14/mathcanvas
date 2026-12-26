/**
 * A board drawn small and read-only, fitted to its box (the live wall's tiles): the same drawings and HTML layer as the
 * board's, with no pointer, keyboard or screen reader in them (what the tile says in words stands for it). Nothing
 * here edits, listens or keeps anything.
 */
import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import { QuestionSlotContext, type QuestionSlot } from "../../doc/questionSlot";
import type { WorkspaceDocument } from "../../doc/types";
import { boundsOfObjects } from "./drawing";
import { drawnAboveMath } from "./layers";
import { MathLayer } from "./MathLayer";
import { Objects } from "./ObjectView";
import "./board.css";

/** Room round what is drawn, in pixels. */
const PAD = 4;
const none = () => {};

function fit(doc: WorkspaceDocument, width: number, height: number) {
  const box = boundsOfObjects(doc.order.flatMap((id) => doc.objects[id] ?? []));
  if (!box || !width || !height) return null;
  const w = Math.max(1, box.maxX - box.minX);
  const h = Math.max(1, box.maxY - box.minY);
  const s = Math.min(1, (width - PAD * 2) / w, (height - PAD * 2) / h);
  return { s, tx: (width - w * s) / 2 - box.minX * s, ty: (height - h * s) / 2 - box.minY * s };
}

export default memo(function BoardStill({
  document: doc,
  theme,
  slot,
}: {
  document: WorkspaceDocument;
  theme: "light" | "dark";
  /** What fills this board's question boxes. */
  slot?: QuestionSlot | null;
}) {
  const here = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = here.current;
    if (!el) return;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const inert = useMemo(() => new Set(doc.order), [doc]);
  const above = useMemo(() => drawnAboveMath(doc), [doc]);
  const view = fit(doc, size.width, size.height);
  const transform = view ? `translate(${view.tx} ${view.ty}) scale(${view.s})` : "";
  return (
    <div ref={here} className="mc-board pointer-events-none" data-theme={theme} data-still="" aria-hidden="true" inert>
      {view ? (
        <>
          <svg className="mc-board-svg">
            <g transform={transform}>
              <g className="mc-objects">
                <Objects doc={doc} except={above} inert={inert} />
              </g>
            </g>
          </svg>
          <div
            className="mc-board-html"
            style={{ transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.s})` }}
          >
            <QuestionSlotContext value={slot ?? null}>
              <MathLayer doc={doc} inert={inert} onEdit={none} onSetParameter={none} onTypeParameter={none} />
            </QuestionSlotContext>
          </div>
          <svg className="mc-board-svg mc-board-top">
            <g transform={transform}>
              <g className="mc-objects">
                <Objects doc={doc} only={above} inert={inert} />
              </g>
            </g>
          </svg>
        </>
      ) : null}
    </div>
  );
});
