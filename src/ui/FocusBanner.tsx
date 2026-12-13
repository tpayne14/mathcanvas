import { ChevronLeft, ChevronRight, Focus, X } from "lucide-react";
import { useEffect } from "react";
import { announce } from "../a11y/announcer";
import type { ObjectId, WorkspaceDocument } from "../doc/types";
import { Button } from "./base";
import { describeFocus, endFocus, moveFocus, useFocusMode, type FocusOutcome } from "./focusMode";

/**
 * The focus mode banner (roadmap 2.18, Track I step I2): where you are ("Focus: Text 1, problem 2 of 5") with
 * Previous, Next and Exit as real buttons, so a switch scans them and dwell presses them. Escape leaves too.
 * It is a polite live region, so moving on is said.
 */
export function FocusBanner({ doc, select }: { doc: WorkspaceDocument; select(ids: ObjectId[]): void }) {
  const { on, id } = useFocusMode();
  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, math-field, dialog, [contenteditable='true'], [role='dialog']")) return;
      endFocus();
      announce("Focus mode off", "polite");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on]);
  if (!on || !id) return null;
  const go = (by: 1 | -1) => {
    const out: FocusOutcome = moveFocus(doc, by);
    if (out.id) select([out.id]);
    announce(out.message, out.ok ? "polite" : "assertive");
  };
  return (
    <section
      aria-label="Focus mode"
      data-testid="focus-banner"
      data-scan-region="reading"
      className="pointer-events-auto mx-auto flex w-fit max-w-3xl items-center gap-2 rounded-(--mc-radius-lg) border border-solid border-line bg-bg py-1 ps-3.5 pe-1 shadow-(--mc-shadow)"
    >
      <Focus size={20} aria-hidden="true" className="shrink-0 text-accent" />
      <span className="min-w-0 flex-1 px-1 font-semibold" data-testid="focus-text">
        {doc.objects[id] ? describeFocus(doc, id) : "Focus: that problem is gone"}
      </span>
      <Button
        variant="quiet"
        iconOnly
        icon={<ChevronLeft size={20} />}
        aria-label="Previous problem"
        onClick={() => go(-1)}
      />
      <Button
        variant="quiet"
        iconOnly
        icon={<ChevronRight size={20} />}
        aria-label="Next problem"
        onClick={() => go(1)}
      />
      <Button variant="quiet" iconOnly icon={<X size={20} />} aria-label="Exit focus mode" onClick={() => endFocus()} />
    </section>
  );
}
