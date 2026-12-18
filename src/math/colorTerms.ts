import { joinRows, systemRows } from "./systemRows";

/**
 * Color-coded terms (roadmap 2.19, Track J step J1): like terms look alike, and each side of an equation has its own
 * tint. It works on the LaTeX, so MathLive typesets the result and its markup (a color, a line, a pale box) already
 * passes the equation sanitizer; nothing is loosened. Color is never the only cue: each kind of term also has a
 * line (kind 1 under, kind 2 over, kind 3 both). A formula it can't read comes back unchanged, and it never throws.
 */

export interface TermPalette {
  /** The text colors of the first three kinds of term, as `#rrggbb`. More kinds are left plain. */
  readonly kinds: readonly [string, string, string];
  /** The pale fill behind the left side of an equation, and behind the right. */
  readonly left: string;
  readonly right: string;
}

/** One term: the sign before it (with its spaces), and the term itself. */
interface Term {
  readonly sign: string;
  readonly body: string;
}

const RELATIONS = new Set(["le", "leq", "ge", "geq", "ne", "neq", "lt", "gt", "leqslant", "geqslant"]);
/** After one of these a + or − is a sign of what follows, not a term boundary. */
const OPERATOR_END = /(?:\\cdot|\\times|\\div|\\pm|\\mp|\^|_)\s*$/;
/** A tint's padding: small, so the equation's own box (measured without the tint) still holds it. */
const TINT_PADDING = "0.1em";
const HEX = /^#[0-9a-fA-F]{6}$/;

/** A formula that is a plain run of terms: braces balanced, nothing that needs its own layout. */
function readable(latex: string): boolean {
  if (/\\begin|\\end|\\\\|\\placeholder|\\text|\\mathrm|\\operatorname/.test(latex)) return false;
  let depth = 0;
  for (const ch of latex) {
    if (ch === "{") depth++;
    else if (ch === "}" && --depth < 0) return false;
  }
  return depth === 0;
}

/**
 * Splits at the top level (not inside braces, parentheses or \left…\right) at relations and at + and −.
 * Returns the sides, each a list of terms, and the relation text between sides.
 */
function split(latex: string): { sides: Term[][]; relations: string[] } {
  const sides: Term[][] = [[]];
  const relations: string[] = [];
  let depth = 0;
  let sign = "";
  let current = "";
  const endTerm = () => {
    if (current.trim() !== "") sides[sides.length - 1]!.push({ sign, body: current.trim() });
    else if (sign.trim() !== "") sides[sides.length - 1]!.push({ sign: "", body: sign.trim() });
    sign = "";
    current = "";
  };
  for (let i = 0; i < latex.length; i++) {
    const ch = latex[i]!;
    if (ch === "\\") {
      const name = /^\\([a-zA-Z]+)/.exec(latex.slice(i))?.[1];
      if (name === "left" || name === "right") {
        // The delimiter after \left or \right belongs to the pair, not to the depth count.
        const next = latex[i + 1 + name.length] === "\\" ? 2 : 1;
        const stop = i + 1 + name.length;
        const delimiter = latex.slice(stop, stop + (latex[stop] === "\\" ? 2 : next));
        current += `\\${name}${delimiter}`;
        depth += name === "left" ? 1 : -1;
        i = stop + delimiter.length - 1;
        continue;
      }
      if (name && depth === 0 && RELATIONS.has(name)) {
        endTerm();
        relations.push(`\\${name}`);
        sides.push([]);
        i += name.length;
        continue;
      }
      if (name) {
        current += `\\${name}`;
        i += name.length;
      } else {
        current += latex.slice(i, i + 2);
        i += 1;
      }
      continue;
    }
    if (ch === "{" || ch === "(" || ch === "[") depth++;
    else if (ch === "}" || ch === ")" || ch === "]") depth--;
    if (depth === 0 && (ch === "=" || ch === "<" || ch === ">")) {
      endTerm();
      relations.push(ch);
      sides.push([]);
      continue;
    }
    if (depth === 0 && (ch === "+" || ch === "-") && !OPERATOR_END.test(current)) {
      if (current.trim() === "") {
        // A sign at the start (or after another sign): it belongs to the term that follows.
        sign += ch;
        continue;
      }
      const spaces = /\s*$/.exec(current)?.[0] ?? "";
      endTerm();
      sign = spaces + ch;
      continue;
    }
    if (current === "" && /\s/.test(ch)) {
      // Spaces before a term go with its sign (or are dropped at the start of a side).
      if (sign !== "") sign += ch;
      continue;
    }
    current += ch;
  }
  endTerm();
  return { sides, relations };
}

/** The letters (and their powers) a term has, so 3x and −5x are alike and x² is another kind. "" is a constant. */
export function termKind(body: string): string {
  const parts = new Map<string, string>();
  const text = body.replace(/\\[a-zA-Z]+/g, " ");
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (!/[a-zA-Z]/.test(ch)) continue;
    let power = "1";
    if (text[i + 1] === "^") {
      const braced = /^\^\{([^{}]*)\}/.exec(text.slice(i + 1));
      power = braced ? braced[1]!.trim() : (text[i + 2] ?? "1");
      i += braced ? braced[0].length : 2;
    }
    parts.set(ch, power);
  }
  return [...parts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([letter, power]) => (power === "1" ? letter : `${letter}^${power}`))
    .join(" ");
}

/** The terms of a formula, each as its body and its kind ("" is a constant). Empty when it can't be read. */
export function termsOfFormula(latex: string): { body: string; kind: string }[] {
  const out: { body: string; kind: string }[] = [];
  try {
    for (const row of systemRows(latex) ?? [latex]) {
      if (!readable(row)) continue;
      for (const side of split(row).sides)
        for (const term of side) out.push({ body: term.body, kind: termKind(term.body) });
    }
  } catch {
    return [];
  }
  return out;
}

/** The terms of a formula, grouped by kind, in order of first appearance. Only groups of two or more are alike. */
export function likeTermGroups(latex: string): string[][] {
  const rows = systemRows(latex) ?? [latex];
  const groups = new Map<string, string[]>();
  try {
    for (const row of rows) {
      if (!readable(row)) continue;
      for (const side of split(row).sides)
        for (const term of side) {
          const kind = termKind(term.body);
          groups.set(kind, [...(groups.get(kind) ?? []), `${term.sign.trim() === "-" ? "-" : ""}${term.body}`]);
        }
    }
  } catch {
    return [];
  }
  return [...groups.values()].filter((g) => g.length >= 2);
}

/** One term colored and lined by its kind (0, 1 or 2); a later kind is left plain. */
export function colorTerm(body: string, kind: number, palette: TermPalette): string {
  return wrap(body, kind, palette);
}

function wrap(body: string, kind: number, palette: TermPalette): string {
  const color = palette.kinds[kind];
  if (color === undefined) return body;
  const lined =
    kind === 0 ? `\\underline{${body}}` : kind === 1 ? `\\overline{${body}}` : `\\overline{\\underline{${body}}}`;
  return `\\textcolor{${color}}{${lined}}`;
}

function colorRow(row: string, palette: TermPalette, kinds: Map<string, number>): string {
  if (!readable(row)) return row;
  const { sides, relations } = split(row);
  if (!sides.some((s) => s.length)) return row;
  const tint = sides.length > 1;
  const out = sides.map((side, index) => {
    const text = side
      .map((term) => {
        const kind = termKind(term.body);
        if (!kinds.has(kind)) kinds.set(kind, kinds.size);
        return `${term.sign}${wrap(term.body, kinds.get(kind)!, palette)}`;
      })
      .join("");
    return tint && index < 2 && text
      ? `\\bbox[${index === 0 ? palette.left : palette.right},${TINT_PADDING}]{${text}}`
      : text;
  });
  return out.map((side, i) => (i === 0 ? side : `${relations[i - 1]}${side}`)).join("");
}

/** The formula with its terms colored and lined and its sides tinted; unchanged when it can't be read. */
export function colorTerms(latex: string, palette: TermPalette): string {
  const colors = [...palette.kinds, palette.left, palette.right];
  if (!latex.trim() || !colors.every((c) => HEX.test(c))) return latex;
  try {
    const kinds = new Map<string, number>();
    const rows = systemRows(latex);
    if (rows) {
      const colored = rows.map((row) => colorRow(row, palette, kinds));
      return colored.every((row, i) => row === rows[i]) ? latex : joinRows(colored);
    }
    return colorRow(latex, palette, kinds);
  } catch {
    return latex;
  }
}
