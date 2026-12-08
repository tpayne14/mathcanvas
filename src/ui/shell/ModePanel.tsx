import type { KeyboardEvent, ReactNode, RefObject } from "react";
import { ISLAND } from "../base/styles";

/**
 * A small panel in a mode (docs/modes-plan.md, Step 1; the design's Snap and labels and Sliders panels): an
 * island, 300 px wide with 12 px between its parts, its title a caption above. It opens under a toggled
 * top-right button or beside its object; on a phone it is the full width under the top row. Escape closes it and
 * puts focus back on the button that opened it.
 */
export function ModePanel({
  title,
  children,
  onClose,
  returnFocus,
  testId,
  className = "",
  ...rest
}: {
  title: ReactNode;
  children: ReactNode;
  onClose?(): void;
  returnFocus?: RefObject<HTMLElement | null>;
  testId?: string;
  className?: string;
} & Record<`data-${string}`, string | undefined>) {
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Escape" || !onClose) return;
    e.preventDefault();
    e.stopPropagation();
    onClose();
    returnFocus?.current?.focus();
  };
  return (
    // Escape is caught here as it bubbles from whatever inside the panel has focus.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <section
      {...rest}
      data-floating-bar=""
      data-testid={testId}
      onKeyDown={onKeyDown}
      className={`${ISLAND} pointer-events-auto flex-col items-stretch gap-3 p-3 w-full max-w-[300px] max-md:max-w-none ${className}`}
    >
      <h3 className="text-(length:--mc-text-sm) text-muted">{title}</h3>
      {children}
    </section>
  );
}
