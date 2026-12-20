import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "../base";
import { ISLAND } from "../base/styles";

/**
 * The top row of a mode (docs/modes-plan.md, Step 1; the design's Done / name / hint / tools row): Done at the
 * left with "Editing {name}" in bold beside it, the mode's key hint centered between, and one island of icon
 * buttons at the right. The `<h2>` keeps the mode's old wording for screen readers (the visible words are the
 * name). `doneProps` carries the mode's own hook (`data-geometry-done`).
 */
export function ModeTop({
  titleId,
  heading,
  name,
  onDone,
  doneProps,
  hint,
  actions,
  actionsLabel,
  phone,
}: {
  titleId: string;
  /** What screen readers hear: "Geometry: Triangle ABC (Escape also goes back)". */
  heading: ReactNode;
  /** What shows: "Editing triangle ABC". */
  name: string;
  onDone(): void;
  doneProps?: Record<`data-${string}`, string>;
  hint: ReactNode;
  /** The island's buttons, at the right. Left out: no island. */
  actions?: ReactNode;
  actionsLabel?: string;
  phone?: boolean;
}) {
  return (
    <div
      data-floating-bar=""
      className="pointer-events-none relative z-[1] flex flex-wrap items-start gap-x-3 gap-y-1 p-3"
    >
      <h2 id={titleId} className="sr-only">
        {heading}
      </h2>
      <div className="pointer-events-auto flex min-w-0 items-center gap-3">
        <Button
          variant="primary"
          icon={<Check size={20} />}
          onClick={onDone}
          className="min-h-(--mc-size-target-key)"
          {...doneProps}
        >
          Done
        </Button>
        <p aria-hidden="true" className="truncate text-(length:--mc-text-base) font-bold text-fg">
          Editing {name}
        </p>
      </div>
      {/* The hint is centered on the row, between the two ends, and gives way to them. */}
      <div className={`flex min-w-0 flex-1 justify-center self-center ${phone ? "order-last basis-full" : ""}`}>
        {/* A solid strip, so the hint is read on the board's own color, not on the dimmed board behind. */}
        <div data-testid="mode-hint-strip" className="max-w-full rounded-(--mc-radius-sm) bg-bg px-3 py-1">
          {hint}
        </div>
      </div>
      {actions ? (
        <div role="group" aria-label={actionsLabel ?? "Tools"} className={`${ISLAND} ms-auto`}>
          {actions}
        </div>
      ) : null}
    </div>
  );
}
