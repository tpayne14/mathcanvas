/**
 * A system of equations as one piece of LaTeX (roadmap 2.8, Step A3): two
 * equations in one equation object, one above the other, kept as a brace
 * environment, `\begin{cases}y=2x+1\\x+y=7\end{cases}`, which MathLive draws
 * and edits as it is. A line of a system solved on the board holds one or two
 * equations the same way. An "and" between two equations, `y=2x+1\land x+y=7`,
 * says the same.
 *
 * This file has no imports, so the speech, the solver and the editor can all use it.
 */

/** Stored when a system is made with nothing typed yet: two empty rows. */
export const EMPTY_SYSTEM = "\\begin{cases}\\placeholder{}\\\\\\placeholder{}\\end{cases}";

const ENVIRONMENT = /^\\begin\{(?:cases|aligned|gathered)\}([\s\S]*)\\end\{(?:cases|aligned|gathered)\}$/;
/** An empty box left in a row of the editor's template: no equation yet. */
const PLACEHOLDER = /\\placeholder(?:\[[^\]]*\])?\{\}/g;
const AND = /\\land(?![a-zA-Z])|\\wedge(?![a-zA-Z])|\\text\{\s*and\s*\}|\\mathrm\{\s*and\s*\}/;

/**
 * The equations of a line written as a system, in order, or null when it is
 * not written as one (an ordinary equation, or any other math). One row of an
 * environment is a system of one.
 */
export function systemRows(latex: string): string[] | null {
  const text = latex.trim();
  const env = ENVIRONMENT.exec(text);
  if (env) {
    // A row ends at \\ (a LaTeX line break); & only lines the rows up, so it carries no meaning here.
    return env[1]!.split("\\\\").map((row) => row.replace(/&/g, "").replace(PLACEHOLDER, "").trim());
  }
  if (AND.test(text)) {
    const rows = text.split(new RegExp(AND.source, "g")).map((row) => row.trim());
    if (rows.length >= 2) return rows;
  }
  return null;
}

/** A line is a system when it holds two or more rows. */
export function isSystemLatex(latex: string): boolean {
  const rows = systemRows(latex);
  return rows !== null && rows.length >= 2;
}

/** The equations of a line, whether or not it is written as a system: a plain equation is one row. */
export function rowsOf(latex: string): string[] {
  return systemRows(latex) ?? [latex.trim()];
}

/** Rows as one line: two or more in braces, one just as it is. */
export function joinRows(rows: readonly string[]): string {
  const filled = rows.map((r) => r.trim());
  // An empty row is an empty box, which MathLive needs to keep the row.
  const kept = filled.map((r) => r || "\\placeholder{}");
  return filled.length === 1 ? filled[0]! : `\\begin{cases}${kept.join("\\\\")}\\end{cases}`;
}
