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
