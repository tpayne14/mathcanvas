/**
 * A question box's place in the board's HTML layer: what whoever opened the board fills it with (questionSlot.ts), at
 * the box's own size, scrolling inside it when the writing needs more room. The box's `<g>` in the SVG keeps the Tab
 * stop, name and ring; Enter there comes into what is here, and Escape goes back.
 */
import { useEffect, useRef, type CSSProperties } from "react";
import { displayName } from "../../doc/naming";
import { useQuestionSlot } from "../../doc/questionSlot";
import type { QuestionBox } from "../../doc/types";

/** The first control in a question box, to move to. */
export const QUESTION_CONTROLS = "button, input, textarea, select, math-field, [tabindex]:not([tabindex='-1'])";

/** Escape goes back to the box. A menu or dialog open over it takes its own Escape first. */
function backToBox(here: HTMLElement, id: string) {
  const key = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    if (event.target instanceof Element && event.target.closest("dialog, [role=menu]")) return;
    const box = here
      .closest(".mc-board")
      ?.querySelector<SVGGElement>(`.mc-objects > [data-object-id="${CSS.escape(id)}"]`);
    if (!box) return;
    event.preventDefault();
    event.stopPropagation();
    box.focus({ preventScroll: true });
  };
  here.addEventListener("keydown", key);
  return () => here.removeEventListener("keydown", key);
}

export function QuestionBoxView({ obj, style }: { obj: QuestionBox; style: CSSProperties }) {
  const slot = useQuestionSlot();
  const here = useRef<HTMLDivElement>(null);
  const filled = Boolean(slot);
  useEffect(() => (here.current ? backToBox(here.current, obj.id) : undefined), [filled, obj.id]);
  if (!slot) return null;
  return (
    <div ref={here} data-object-id={obj.id} data-math="question" className="mc-question" style={style}>
      <slot.Card object={obj} name={displayName(obj)} where="board" />
    </div>
  );
}
