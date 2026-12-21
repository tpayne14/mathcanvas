import { ChevronDown, ChevronRight } from "lucide-react";
import { useId, type ReactNode } from "react";
import { FOCUS_RING, TARGET, TRANSITION } from "./styles";

export interface SectionProps {
  /** The section's name, always shown: 16px bold in the text color. */
  title: string;
  /** Open or closed. Controlled: the section only asks for a change, through `onOpenChange`. */
  open: boolean;
  onOpenChange(open: boolean): void;
  children: ReactNode;
  /** The id of the section's body (the header's `aria-controls`). */
  id?: string;
  className?: string;
}

/**
 * A collapsible section of a panel (docs/design-system.md, section 9): a hairline above, then a header button the
 * full width of the panel holding the title and a chevron, and under it the content. The header is the one control:
 * `aria-expanded`, Enter or Space toggles. A closed section's content is not on the page, so nothing in it is
 * reached by Tab, by a screen reader or by switch scanning until it is opened.
 */
export function Section({ title, open, onOpenChange, children, id, className = "" }: SectionProps) {
  const made = useId();
  const bodyId = id ?? `${made}-body`;
  return (
    <section className={`flex min-w-0 flex-col border-0 border-t border-solid border-line ${className}`}>
      <h3 className="m-0">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? bodyId : undefined}
          onClick={() => onOpenChange(!open)}
          className={`flex w-full cursor-pointer items-center justify-between gap-2 border-0 bg-transparent px-5 py-1 text-start font-sans text-base font-bold text-fg hover:bg-surface-2 ${TARGET} ${TRANSITION} ${FOCUS_RING} focus-visible:-outline-offset-(--mc-focus-width)`}
        >
          <span>{title}</span>
          {open ? <ChevronDown size={20} aria-hidden="true" /> : <ChevronRight size={20} aria-hidden="true" />}
        </button>
      </h3>
      {open ? (
        <div id={bodyId} className="flex min-w-0 flex-col gap-3 px-5 pt-1 pb-4 [&>button]:self-start">
          {children}
        </div>
      ) : null}
    </section>
  );
}
