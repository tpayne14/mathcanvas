import { type ReactNode, type RefObject } from "react";
import { ModePanel } from "../shell/ModePanel";

/**
 * Exact…, the side panel for what needs typing (radius and measures, Scale, turning and flipping, corner coordinates,
 * marks by hand, comparing): docked on the right where Snap and labels opens, so it never covers the shape. Its title
 * is the shape's name; Escape or the Close X closes it and puts focus back on Exact….
 */
export function ExactPanel({
  name,
  children,
  onClose,
  returnFocus,
}: {
  name: string;
  children: ReactNode;
  onClose(): void;
  returnFocus: RefObject<HTMLElement | null>;
}) {
  return (
    <ModePanel
      title={name}
      largeTitle
      testId="figure-exact-panel"
      data-keeps-menu=""
      onClose={onClose}
      returnFocus={returnFocus}
      className="max-h-full overflow-y-auto"
    >
      {children}
    </ModePanel>
  );
}
