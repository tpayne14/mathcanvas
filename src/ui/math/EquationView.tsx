import { useMemo } from "react";
import "../../math/mathlive-setup";
import { speakLatex } from "../../math/speech";
import { trustedMath } from "../../security/trustedTypes";
import { colorTerms } from "../../math/colorTerms";
import { useSettings } from "../../settings/settings";
import { safeMarkup } from "./equationMarkup";
import { useTermPalette } from "./termPalette";

export interface EquationViewProps {
  latex: string;
  fontSize: number;
  color?: string;
  /** Hide from assistive tech when a nearby element already speaks the equation. */
  decorative?: boolean;
  /** What it's called for screen readers, when its spoken form isn't enough (an equation with its steps). */
  spoken?: string;
  className?: string;
  /** Color its terms and tint its sides when Settings → Color-coded terms is on (an equation on the board). */
  terms?: boolean;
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
  terms = false,
  "data-latex": dataLatex,
}: EquationViewProps) {
  const colored = useSettings((s) => s.colorTerms) && terms;
  const palette = useTermPalette();
  const markup = useMemo(
    () => safeMarkup(colored && palette ? colorTerms(latex, palette) : latex),
    [latex, colored, palette],
  );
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
