import { useMemo } from "react";
import "../../math/mathlive-setup";
import { speakLatex } from "../../math/speech";
import { trustedMath } from "../../security/trustedTypes";
import { safeMarkup } from "./equationMarkup";

export interface EquationViewProps {
  latex: string;
  fontSize: number;
  color?: string;
  /** Hide from assistive tech when a nearby element already speaks the equation. */
  decorative?: boolean;
  /** What it's called for screen readers, when its spoken form isn't enough (an equation with its steps). */
  spoken?: string;
  className?: string;
  /** The LaTeX, on the element for code that reads the board (copy as picture). */
  "data-latex"?: string;
}

/** Static, typeset math (no editing). Spoken form is its accessible name. */
export function EquationView({
  latex,
  fontSize,
  color,
  decorative,
  spoken: name,
  className = "",
  "data-latex": dataLatex,
}: EquationViewProps) {
  const markup = useMemo(() => safeMarkup(latex), [latex]);
  const spoken = name ?? speakLatex(latex);
  return (
    <span
      className={`mc-equation inline-block whitespace-nowrap ${className}`}
      style={{ fontSize, color }}
      data-latex={dataLatex}
      {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": spoken || "Empty equation" })}
      dangerouslySetInnerHTML={{ __html: trustedMath(markup || "&nbsp;") }}
    />
  );
}
