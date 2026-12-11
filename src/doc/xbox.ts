/**
 * The X-box (roadmap 2.10, Track B step B3): a guided way to factor a x² + b x + c. The top box holds a × c, the
 * bottom box b, and the left and right boxes two whole numbers that multiply to the top and add to the bottom. Every
 * box is checked, a hint says the next thing to do (never the answer before it is asked for by running out of
 * other help), and the factored form is confirmed by the solver (`checkStep` in src/math/solving.ts) before it is
 * written. Pure functions of plain data.
 */
import { formatNumber } from "../math/format";
import { checkStep, tilePolynomials } from "../math/solving";
import type { XBox, XBoxEntries } from "./types";

export const DEFAULT_XBOX_UNIT = 56;

export type BoxName = "top" | "bottom" | "left" | "right";
export const BOX_NAMES: readonly BoxName[] = ["top", "bottom", "left", "right"];
export type BoxState = "empty" | "right" | "wrong";

type Quadratic = Pick<XBox, "a" | "b" | "c">;

/** What each box is called on the screen and aloud. */
export const BOX_LABELS: Record<BoxName, string> = {
  top: "Top box (the product)",
  bottom: "Bottom box (the sum)",
  left: "Left box (first number)",
  right: "Right box (second number)",
};

/** The quadratic as LaTeX: x^2+5x+6, -x^2+3. */
export function quadraticLatex({ a, b, c }: Quadratic): string {
  const lead = a === 1 ? "x^2" : a === -1 ? "-x^2" : `${formatNumber(a)}x^2`;
  const mid = b === 0 ? "" : `${b < 0 ? "-" : "+"}${Math.abs(b) === 1 ? "" : formatNumber(Math.abs(b))}x`;
  const end = c === 0 ? "" : `${c < 0 ? "-" : "+"}${formatNumber(Math.abs(c))}`;
  return `${lead}${mid}${end}`;
}

/** The quadratic in words: "x squared plus 5 x plus 6". */
export function quadraticSpoken({ a, b, c }: Quadratic): string {
  const term = (n: number, word: string) =>
    Math.abs(n) === 1 && word ? word : `${formatNumber(Math.abs(n))}${word ? ` ${word}` : ""}`;
  let out = `${a < 0 ? "negative " : ""}${term(a, "x squared")}`;
  if (b !== 0) out += ` ${b < 0 ? "minus" : "plus"} ${term(b, "x")}`;
  if (c !== 0) out += ` ${c < 0 ? "minus" : "plus"} ${formatNumber(Math.abs(c))}`;
  return out;
}

/**
 * The numbers of a quadratic, from an equation in x ("x^2+5x+6=0", "x^2+2x=3-3x": everything is moved to the left) or
 * an expression ("x^2+5x+6"), or a plain reason it can't go in an X-box.
 */
export function xboxFromQuadratic(latex: string): Quadratic | { readonly error: string } {
  const text = latex.trim();
  const read = tilePolynomials(text.includes("=") ? text : `${text}=0`);
  if ("error" in read) return { error: read.error.replace("Tiles show", "An X-box shows") };
  const a = read.left.c - read.right.c;
  const b = read.left.a - read.right.a;
  const c = read.left.b - read.right.b;
  if (a === 0) return { error: "An X-box needs an x² term, like x² + 5x + 6." };
  return { a, b, c };
}

/** The two whole numbers that multiply to a × c and add to b, smaller first, or null if there are none. */
export function xboxFactors({ a, b, c }: Quadratic): readonly [number, number] | null {
  const product = a * c;
  const reach = Math.min(Math.abs(product) + Math.abs(b) + 1, 20000);
  for (let p = -reach; p <= reach; p += 1) {
    const q = b - p;
    if (p <= q && p * q === product) return [p, q];
  }
  return null;
}

/** Each whole-number pair that multiplies to `product`, as words, for a hint. */
function pairsFor(product: number): string {
  const pairs: string[] = [];
  const size = Math.abs(product);
  for (let d = 1; d <= size && pairs.length < 12; d += 1) {
    if (size % d) continue;
    const e = size / d;
    if (product > 0 && d <= e) pairs.push(`${d} and ${e}`, `${-d} and ${-e}`);
    else if (product < 0) pairs.push(`${d} and ${-e}`);
  }
  return pairs.join(", ");
}

export interface BoxCheck {
  readonly state: BoxState;
  /** Said in words beside the box (never only a color or mark). */
  readonly note: string;
}

const present = (n: number | undefined): n is number => n !== undefined;

/** Each box's state, and a plain note about it. The top and bottom are checked against the quadratic itself. */
export function xboxChecks(box: Quadratic & { readonly entries: XBoxEntries }): Record<BoxName, BoxCheck> {
  const { a, b, c, entries: e } = box;
  const product = a * c;
  const check = (name: "top" | "bottom"): BoxCheck => {
    const value = e[name];
    if (!present(value)) return { state: "empty", note: "Empty" };
    const right = value === (name === "top" ? product : b);
    if (right) return { state: "right", note: "Right" };
    return {
      state: "wrong",
      note:
        name === "top"
          ? "Not yet. Multiply the number in front of x² by the number on its own."
          : "Not yet. The bottom is the number in front of x.",
    };
  };
  const result = { top: check("top"), bottom: check("bottom") } as Record<BoxName, BoxCheck>;
  const { left, right } = e;
  const both = present(left) && present(right);
  for (const name of ["left", "right"] as const) {
    const value = e[name];
    if (!present(value)) {
      result[name] = { state: "empty", note: "Empty" };
    } else if (both) {
      const multiplies = left * right === product;
      const adds = left + right === b;
      result[name] =
        multiplies && adds
          ? { state: "right", note: "Right" }
          : {
              state: "wrong",
              note: multiplies
                ? "Not yet. The two numbers multiply to the top box but don't add to the bottom box."
                : adds
                  ? "Not yet. The two numbers add to the bottom box but don't multiply to the top box."
                  : "Not yet. The two numbers must multiply to the top box and add to the bottom box.",
            };
    } else {
      // One number alone is right when the other one it needs exists: it is one of the two numbers.
      result[name] =
        value * (b - value) === product
          ? { state: "right", note: "A good start: this is one of the two numbers" }
          : { state: "wrong", note: "Not yet. This is not one of the two numbers." };
    }
  }
  return result;
}

/** Whether every box is filled in and right. */
export function xboxDone(box: Quadratic & { readonly entries: XBoxEntries }): boolean {
  const checks = xboxChecks(box);
  return BOX_NAMES.every((n) => checks[n].state === "right") && present(box.entries.left) && present(box.entries.right);
}

const linear = (m: number, n: number): string => {
  const lead = m === 0 ? "" : m === 1 ? "x" : m === -1 ? "-x" : `${formatNumber(m)}x`;
  if (n === 0) return lead || "0";
  return m === 0 ? formatNumber(n) : `${lead}${n < 0 ? "-" : "+"}${formatNumber(Math.abs(n))}`;
};

const gcd = (x: number, y: number): number => (y === 0 ? Math.abs(x) : gcd(y, x % y));

/**
 * The factored form, by grouping the two numbers in the left and right boxes (a x² + p x + q x + c), as LaTeX
 * like (x+2)(x+3), once the solver agrees it keeps the quadratic's answers. Null when the boxes are not done.
 */
export function xboxFactored(box: Quadratic & { readonly entries: XBoxEntries }): string | null {
  if (!xboxDone(box)) return null;
  const { a, c } = box;
  const p = box.entries.left!;
  const q = box.entries.right!;
  const g1 = gcd(a, p);
  const m = a / g1;
  const n = p / g1;
  // The second group q x + c has the same bracket, taken out with g2.
  const g2 = n !== 0 ? c / n : (q * g1) / a;
  if (!Number.isInteger(g2)) return null;
  const factored = `(${linear(m, n)})(${linear(g1, g2)})`;
  const same = checkStep(`${quadraticLatex(box)}=0`, `${factored}=0`, "x");
  return same.kind === "same" ? factored : null;
}

/** The next thing to do, in a sentence: it asks for the step in turn and only then points at the pairs. */
export function xboxHint(box: Quadratic & { readonly entries: XBoxEntries }): string {
  const { a, b, c, entries: e } = box;
  const checks = xboxChecks(box);
  const product = a * c;
  if (checks.top.state !== "right")
    return `Multiply the number in front of x² (${formatNumber(a)}) by the number on its own (${formatNumber(c)}), and write it in the top box.`;
  if (checks.bottom.state !== "right") return `Write the number in front of x (${formatNumber(b)}) in the bottom box.`;
  if (!xboxFactors(box))
    return `No two whole numbers multiply to ${formatNumber(product)} and add to ${formatNumber(b)}, so this one doesn't factor with whole numbers. Try the quadratic formula or completing the square.`;
  if (xboxDone(box)) {
    const factored = xboxFactored(box);
    return factored
      ? `Done: ${quadraticSpoken(box)} equals ${factored.replace(/\^2/g, "²")}. Write the factored form, then solve each bracket.`
      : "All four boxes are right.";
  }
  const pairs =
    product === 0 ? "" : ` Whole-number pairs that multiply to ${formatNumber(product)}: ${pairsFor(product)}.`;
  const goodSide = (["left", "right"] as const).find((n) => present(e[n]) && checks[n].state === "right");
  const good = goodSide ? e[goodSide] : undefined;
  if (present(good))
    return `${formatNumber(good)} is one of them. What number added to ${formatNumber(good)} makes ${formatNumber(b)}?`;
  if (product === 0) return `Find two numbers that multiply to 0 and add to ${formatNumber(b)}. One of them must be 0.`;
  return `Find two numbers that multiply to ${formatNumber(product)} and add to ${formatNumber(b)}.${pairs}`;
}

/** The X-box read aloud: the quadratic, then each box with what is in it and whether it is right. */
export function describeXbox(obj: XBox, linked?: string): string {
  const checks = xboxChecks(obj);
  const parts = BOX_NAMES.map((name) => {
    const value = obj.entries[name];
    return `${BOX_LABELS[name]}: ${present(value) ? `${formatNumber(value)}, ${checks[name].state === "right" ? "right" : "not yet"}` : "empty"}`;
  });
  return [
    `X-box for ${quadraticSpoken(obj)}`,
    ...parts,
    ...(xboxDone(obj) ? ["All four boxes are right"] : []),
    ...(linked ? [`Linked to ${linked}`] : []),
  ].join(". ");
}

/** The box's size on the board from one box side. */
export const xboxSize = (unit: number) => ({ width: unit * 5, height: unit * 6.4 });

/** Where each of the four boxes sits, in the object's own units. */
export function xboxBoxes(unit: number): Record<BoxName, { x: number; y: number; width: number; height: number }> {
  const width = unit * 1.5;
  const height = unit * 1;
  const at = (cx: number, cy: number) => ({ x: cx - width / 2, y: cy - height / 2, width, height });
  return {
    top: at(unit * 2.5, unit * 0.9),
    bottom: at(unit * 2.5, unit * 4.1),
    left: at(unit * 0.95, unit * 2.5),
    right: at(unit * 4.05, unit * 2.5),
  };
}
