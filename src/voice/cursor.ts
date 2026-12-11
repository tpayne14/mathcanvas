/**
 * Moving the cursor by terms in a math field (roadmap 2.6, Step M7): "next term" goes to just after the next
 * operator (+, −, =, ±, a comparison), "previous term" to the start of the term the cursor is in, or of the one before
 * it if it is already at the start.
 *
 * `atoms[i]` is the LaTeX of the one thing just before cursor place `i` ("" at the start), read from MathLive with
 * `getValue(i - 1, i, "latex")`. Places are counted through the whole formula, so a term inside a fraction counts too.
 */

const OPERATORS = new Set([
  "+",
  "-",
  "=",
  "<",
  ">",
  "\\pm",
  "\\mp",
  "\\le",
  "\\leq",
  "\\ge",
  "\\geq",
  "\\ne",
  "\\neq",
  "\\lt",
  "\\gt",
]);

const isOperator = (atom: string | undefined) => OPERATORS.has((atom ?? "").trim());

/** The place just after the next operator, or the end when there is none left; null when already at the end. */
export function nextTermStop(atoms: readonly string[], position: number): number | null {
  const end = atoms.length - 1;
  if (position >= end) return null;
  for (let i = position + 1; i <= end; i++) if (isOperator(atoms[i])) return i;
  return end;
}

/** The start of the current term, or of the one before when already at a start; null when at the very start. */
export function previousTermStop(atoms: readonly string[], position: number): number | null {
  if (position <= 0) return null;
  for (let i = position - 1; i > 0; i--) if (isOperator(atoms[i])) return i;
  return 0;
}
