import { useMemo } from "react";
import "../../math/mathlive-setup";
import { speakLatex } from "../../math/speech";
import { safeMarkup } from "./equationMarkup";

export interface EquationViewProps {
  latex: string;
  fontSize: number;
  color?: string;
  /** Hide from assistive tech when a nearby element already speaks the equation. */
  decorative?: boolean;
  className?: string;
}

/** Static, typeset math (no editing). Spoken form is its accessible name. */
export function EquationView({ latex, fontSize, color, decorative, className = "" }: EquationViewProps) {
  const markup = useMemo(() => safeMarkup(latex), [latex]);
  const spoken = speakLatex(latex);
  return (
    <span
      className={`mc-equation inline-block whitespace-nowrap ${className}`}
      style={{ fontSize, color }}
      {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": spoken || "Empty equation" })}
      dangerouslySetInnerHTML={{ __html: markup || "&nbsp;" }}
    />
  );
}
