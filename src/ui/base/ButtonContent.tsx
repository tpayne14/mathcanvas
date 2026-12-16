import type { ReactNode } from "react";
import { ICON } from "./styles";

/** The icon (hidden from assistive technology) and the words. */
export function ButtonContent({ icon, children }: { icon?: ReactNode; children?: ReactNode }) {
  return (
    <>
      {icon ? (
        <span aria-hidden="true" className={ICON}>
          {icon}
        </span>
      ) : null}
      {children}
    </>
  );
}

/**
 * The classes that keep a label's width the same whether or not it is bold: an invisible bold copy of the
 * words (from `data-reserve`, a pseudo-element, so it is not in the text a screen reader or a test reads) holds
 * the room, so a pressed or open button never takes more room than it did off (the owner's report).
 */
export const RESERVE_BOLD =
  "inline-flex flex-col items-center after:invisible after:block after:h-0 after:overflow-hidden after:font-bold after:whitespace-nowrap after:content-[attr(data-reserve)]";

/** A label that doesn't change its width when its button is pressed and its text goes bold. */
export function BoldReserve({ children }: { children?: ReactNode }) {
  if (typeof children !== "string" && typeof children !== "number") return <>{children}</>;
  return (
    <span data-reserve={String(children)} className={RESERVE_BOLD}>
      {children}
    </span>
  );
}
