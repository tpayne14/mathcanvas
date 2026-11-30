/**
 * Math written inside text, as in Word (the owner's request, 30 November 2026): Alt + = while typing text
 * starts a formula in the line. It's only for looking at (no graphing, solving or sliders). In the
 * document a text object's `text` keeps each formula as LaTeX between `\(` and `\)`, LaTeX's own inline
 * math marks, so a board file stays plain text and any other reader shows something sensible.
 */

/** A piece of a text's line: plain words, or a formula's LaTeX. */
export type TextPiece =
  { readonly kind: "text"; readonly value: string } | { readonly kind: "math"; readonly latex: string };

export const MATH_OPEN = "\\(";
export const MATH_CLOSE = "\\)";

/** Whether a text has any formula in it. */
export function hasInlineMath(text: string): boolean {
  return splitInlineMath(text).some((p) => p.kind === "math");
}

/**
 * A text's pieces, in order. A `\(` with no `\)` after it is plain text, so nothing typed is ever lost;
 * an empty formula is left out.
 */
export function splitInlineMath(text: string): TextPiece[] {
  const pieces: TextPiece[] = [];
  let rest = text;
  let plain = "";
  while (rest) {
    const open = rest.indexOf(MATH_OPEN);
    const close = open < 0 ? -1 : rest.indexOf(MATH_CLOSE, open + MATH_OPEN.length);
    if (open < 0 || close < 0) {
      plain += rest;
      break;
    }
    plain += rest.slice(0, open);
    const latex = rest.slice(open + MATH_OPEN.length, close);
    if (latex.trim()) {
      if (plain) pieces.push({ kind: "text", value: plain });
      plain = "";
      pieces.push({ kind: "math", latex });
    }
    rest = rest.slice(close + MATH_CLOSE.length);
  }
  if (plain) pieces.push({ kind: "text", value: plain });
  return pieces;
}

/** The text again from its pieces. */
export function joinInlineMath(pieces: readonly TextPiece[]): string {
  return pieces.map((p) => (p.kind === "text" ? p.value : `${MATH_OPEN}${p.latex}${MATH_CLOSE}`)).join("");
}

/** The text with each formula put another way (said aloud, say), for descriptions and read-aloud. */
export function withMathAs(text: string, say: (latex: string) => string): string {
  return splitInlineMath(text)
    .map((p) => (p.kind === "text" ? p.value : say(p.latex)))
    .join("");
}
