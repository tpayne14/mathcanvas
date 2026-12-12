/**
 * Spoken math to LaTeX (SPEC item 11): a rule-based reader for what a speech
 * recognizer hears, like "x squared plus three x" or "y equals one half x minus
 * 4". Recognizers also type some math themselves ("x² + 3x", "y = 2x + 1"), so
 * symbols are read too. The result always goes into a math field the student is
 * editing, never straight into the document, so it can be checked and fixed.
 *
 * Speech has no brackets, so grouping follows the usual spoken-math habits:
 * - "the quantity … (end quantity)" groups: "the quantity x plus 1 squared" is
 *   (x + 1)², "the quantity x plus 1 over 2" is (x + 1)/2.
 * - "over" divides what was just said by the next thing: "a over b plus c" is
 *   a/b + c, "2x over 3" is 2x/3.
 * - "square root of", "sine of" and the like take the next term: "square root
 *   of 2x plus 1" is √(2x) + 1; say "the quantity" for more.
 */

export type SpokenMath = { readonly ok: true; readonly latex: string } | { readonly ok: false; readonly error: string };

type Rel = "=" | "<" | ">" | "\\le" | "\\ge" | "\\ne";
type FuncName = "sin" | "cos" | "tan" | "sec" | "csc" | "cot" | "ln" | "log";

type Tok =
  | { t: "num"; v: string }
  | { t: "ord"; v: string; plural: boolean }
  | { t: "half" }
  | { t: "var"; v: string }
  | { t: "rel"; v: Rel }
  | { t: "or" }
  | { t: "and" }
  | { t: "between" }
  /** The "and" in "between 1 and 3". */
  | { t: "sep" }
  | { t: "plus" }
  | { t: "minus" }
  | { t: "pm" }
  | { t: "neg" }
  | { t: "times" }
  | { t: "div" }
  | { t: "over" }
  | { t: "squared" }
  | { t: "cubed" }
  | { t: "pow" }
  | { t: "powerWord" }
  | { t: "sqrt" }
  | { t: "cbrt" }
  | { t: "root" }
  | { t: "abs" }
  | { t: "func"; v: FuncName }
  | { t: "base" }
  | { t: "open"; soft: boolean }
  | { t: "close"; of?: "abs" | "root" }
  | { t: "of" }
  | { t: "sub" }
  | { t: "fact" }
  | { t: "prime" };

type Node =
  | { k: "num"; v: string }
  | { k: "var"; v: string }
  | { k: "rel"; op: Rel; a: Node; b: Node }
  /** Two inequalities, either one true: x < −1 or x > 3. */
  | { k: "or"; a: Node; b: Node }
  /** Two inequalities, both true: y > 1 and y < 3. */
  | { k: "and"; a: Node; b: Node }
  /** "y is between 1 and 3": 1 < y < 3. */
  | { k: "between"; v: Node; lo: Node; hi: Node }
  | { k: "add"; op: "+" | "-" | "\\pm"; a: Node; b: Node }
  | { k: "neg"; a: Node }
  | { k: "mul"; a: Node; b: Node }
  | { k: "times"; a: Node; b: Node }
  | { k: "div"; a: Node; b: Node }
  | { k: "frac"; a: Node; b: Node }
  | { k: "pow"; a: Node; b: Node }
  | { k: "group"; a: Node }
  | { k: "sqrt"; a: Node; n?: Node }
  | { k: "abs"; a: Node }
  | { k: "func"; f: FuncName; a: Node; base?: Node }
  | { k: "apply"; f: string; a: Node }
  | { k: "sub"; a: Node; s: Node }
  | { k: "fact"; a: Node }
  | { k: "prime"; a: Node };

class SpokenMathError extends Error {}

// ---------------------------------------------------------------- numbers

const UNITS: Record<string, number> = {
  zero: 0,
  oh: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};
const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};
const SCALES: Record<string, number> = { hundred: 100, thousand: 1000, million: 1_000_000 };

/** Ordinals, as exponents ("to the third"), root indexes ("fourth root") or denominators ("two thirds"). */
const ORDINALS: Record<string, number> = {
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  quarter: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
  eleventh: 11,
  twelfth: 12,
  hundredth: 100,
  thousandth: 1000,
};

const isNumberWord = (w: string) => w in UNITS || w in TENS || w in SCALES;

/**
 * Reads number words from `words[i]` on: "twenty five", "one hundred and five",
 * "two point five", "a hundred". Returns the digits and how many words it used.
 */
function readNumberWords(words: readonly string[], i: number): { v: string; used: number } | null {
  let j = i;
  if (words[j] === "a" && words[j + 1]! in SCALES) {
    words = [...words.slice(0, j), "one", ...words.slice(i + 1)];
  }
  if (!isNumberWord(words[j] ?? "") || words[j] === "oh") return null;
  let total = 0;
  let current = 0;
  // What came last, so "twenty five" joins but "two three" doesn't.
  let last: "none" | "unit" | "teen" | "tens" | "scale" = "none";
  while (j < words.length) {
    const w = words[j]!;
    if (w in UNITS && w !== "oh") {
      const n = UNITS[w]!;
      if (last === "unit" || last === "teen" || (last === "tens" && n >= 10)) break;
      current += n;
      last = n >= 10 ? "teen" : "unit";
    } else if (w in TENS) {
      if (last === "unit" || last === "teen" || last === "tens") break;
      current += TENS[w]!;
      last = "tens";
    } else if (w === "hundred") {
      current = (current || 1) * 100;
      last = "scale";
    } else if (w === "thousand" || w === "million") {
      total += (current || 1) * SCALES[w]!;
      current = 0;
      last = "scale";
    } else if (w === "and" && last === "scale" && isNumberWord(words[j + 1] ?? "")) {
      // "one hundred and five"
    } else break;
    j++;
  }
  let v = String(total + current);
  // "two point five", "point seven five"
  if (words[j] === "point" && (words[j + 1] ?? "") in UNITS) {
    j++;
    let decimals = "";
    while (j < words.length && words[j]! in UNITS && UNITS[words[j]!]! < 10) {
      decimals += String(UNITS[words[j]!]);
      j++;
    }
    v += `.${decimals}`;
  }
  return { v, used: j - i };
}

// ---------------------------------------------------------------- words to tokens

/** Letter names a recognizer may write for a single letter. */
const LETTER_WORDS: Record<string, string> = {
  ex: "x",
  why: "y",
  zee: "z",
  zed: "z",
  bee: "b",
  be: "b",
  see: "c",
  sea: "c",
  dee: "d",
  gee: "g",
  jay: "j",
  kay: "k",
  el: "l",
  em: "m",
  en: "n",
  pee: "p",
  cue: "q",
  queue: "q",
  ess: "s",
  tee: "t",
  tea: "t",
  vee: "v",
};

const GREEK: Record<string, string> = {
  alpha: "\\alpha",
  beta: "\\beta",
  gamma: "\\gamma",
  delta: "\\delta",
  theta: "\\theta",
  lambda: "\\lambda",
  mu: "\\mu",
  sigma: "\\sigma",
  phi: "\\phi",
  omega: "\\omega",
};

/** Multi-word phrases, longest first wins. */
const PHRASES: [string, Tok][] = (
  [
    ["is less than or equal to", { t: "rel", v: "\\le" }],
    ["less than or equal to", { t: "rel", v: "\\le" }],
    ["is greater than or equal to", { t: "rel", v: "\\ge" }],
    ["greater than or equal to", { t: "rel", v: "\\ge" }],
    ["is at most", { t: "rel", v: "\\le" }],
    ["at most", { t: "rel", v: "\\le" }],
    ["at least", { t: "rel", v: "\\ge" }],
    ["is at least", { t: "rel", v: "\\ge" }],
    ["is not equal to", { t: "rel", v: "\\ne" }],
    ["not equal to", { t: "rel", v: "\\ne" }],
    ["does not equal", { t: "rel", v: "\\ne" }],
    ["is less than", { t: "rel", v: "<" }],
    ["less than", { t: "rel", v: "<" }],
    ["is greater than", { t: "rel", v: ">" }],
    ["greater than", { t: "rel", v: ">" }],
    ["is equal to", { t: "rel", v: "=" }],
    ["equal to", { t: "rel", v: "=" }],
    ["equals", { t: "rel", v: "=" }],
    ["equal", { t: "rel", v: "=" }],
    ["is", { t: "rel", v: "=" }],
    ["or", { t: "or" }],
    ["is between", { t: "between" }],
    ["between", { t: "between" }],
    ["plus or minus", { t: "pm" }],
    ["plus minus", { t: "pm" }],
    ["plus", { t: "plus" }],
    ["minus", { t: "minus" }],
    ["negative", { t: "neg" }],
    ["multiplied by", { t: "times" }],
    ["times", { t: "times" }],
    ["divided by", { t: "div" }],
    ["over", { t: "over" }],
    ["squared", { t: "squared" }],
    ["cubed", { t: "cubed" }],
    ["raised to the power of", { t: "pow" }],
    ["raised to the", { t: "pow" }],
    ["raised to", { t: "pow" }],
    ["to the power of", { t: "pow" }],
    ["to the power", { t: "pow" }],
    ["to the", { t: "pow" }],
    ["power", { t: "powerWord" }],
    ["the square root of", { t: "sqrt" }],
    ["square root of", { t: "sqrt" }],
    ["square root", { t: "sqrt" }],
    ["root of", { t: "sqrt" }],
    ["the cube root of", { t: "cbrt" }],
    ["cube root of", { t: "cbrt" }],
    ["cube root", { t: "cbrt" }],
    ["root", { t: "root" }],
    ["the absolute value of", { t: "abs" }],
    ["absolute value of", { t: "abs" }],
    ["absolute value", { t: "abs" }],
    ["end absolute value", { t: "close", of: "abs" }],
    ["the quantity", { t: "open", soft: true }],
    ["quantity", { t: "open", soft: true }],
    ["open parenthesis", { t: "open", soft: false }],
    ["open parentheses", { t: "open", soft: false }],
    ["open paren", { t: "open", soft: false }],
    ["left parenthesis", { t: "open", soft: false }],
    ["left paren", { t: "open", soft: false }],
    ["open bracket", { t: "open", soft: false }],
    ["end quantity", { t: "close" }],
    ["close quantity", { t: "close" }],
    ["close parenthesis", { t: "close" }],
    ["close parentheses", { t: "close" }],
    ["close paren", { t: "close" }],
    ["right parenthesis", { t: "close" }],
    ["right paren", { t: "close" }],
    ["end parenthesis", { t: "close" }],
    ["close bracket", { t: "close" }],
    ["end root", { t: "close", of: "root" }],
    ["end", { t: "close" }],
    ["sine of", { t: "func", v: "sin" }],
    ["sine", { t: "func", v: "sin" }],
    ["sign of", { t: "func", v: "sin" }],
    ["sin", { t: "func", v: "sin" }],
    ["cosine of", { t: "func", v: "cos" }],
    ["cosine", { t: "func", v: "cos" }],
    ["cos", { t: "func", v: "cos" }],
    ["tangent of", { t: "func", v: "tan" }],
    ["tangent", { t: "func", v: "tan" }],
    ["tan", { t: "func", v: "tan" }],
    ["secant of", { t: "func", v: "sec" }],
    ["secant", { t: "func", v: "sec" }],
    ["sec", { t: "func", v: "sec" }],
    ["cosecant of", { t: "func", v: "csc" }],
    ["cosecant", { t: "func", v: "csc" }],
    ["csc", { t: "func", v: "csc" }],
    ["cotangent of", { t: "func", v: "cot" }],
    ["cotangent", { t: "func", v: "cot" }],
    ["cot", { t: "func", v: "cot" }],
    ["the natural log of", { t: "func", v: "ln" }],
    ["natural log of", { t: "func", v: "ln" }],
    ["natural logarithm of", { t: "func", v: "ln" }],
    ["natural log", { t: "func", v: "ln" }],
    ["natural logarithm", { t: "func", v: "ln" }],
    ["ln", { t: "func", v: "ln" }],
    ["the log of", { t: "func", v: "log" }],
    ["log of", { t: "func", v: "log" }],
    ["logarithm of", { t: "func", v: "log" }],
    ["log", { t: "func", v: "log" }],
    ["logarithm", { t: "func", v: "log" }],
    ["base", { t: "base" }],
    ["of", { t: "of" }],
    ["sub", { t: "sub" }],
    ["subscript", { t: "sub" }],
    ["factorial", { t: "fact" }],
    ["prime", { t: "prime" }],
    ["pi", { t: "var", v: "\\pi" }],
    ["pie", { t: "var", v: "\\pi" }],
    ["half", { t: "half" }],
    ["halves", { t: "half" }],
  ] as [string, Tok][]
).sort((p, q) => q[0].split(" ").length - p[0].split(" ").length);

/** Words with no meaning in math, skipped. ("and" and "a" are handled where they matter.) */
/** Words that start a comparison: after an "and" that follows one, it joins two inequalities. */
const RELATION_WORDS = /^(?:less|greater|equal|least|most|<|>|≤|≥)$/;

const FILLER = new Set(["the", "um", "uh", "comma", "then", "and", "so", "okay", "ok"]);

const SYMBOLS: [RegExp, string][] = [
  [/²/g, " squared "],
  [/³/g, " cubed "],
  [/√/g, " square root of "],
  [/π/g, " pi "],
  [/[×*·∙]/g, " times "],
  [/÷/g, " divided by "],
  [/[−–—]/g, "-"],
  [/≤|<=/g, " less than or equal to "],
  [/≥|>=/g, " greater than or equal to "],
  [/≠/g, " not equal to "],
  [/±/g, " plus or minus "],
  [/\|/g, " | "],
];

function normalize(text: string): string {
  let s = text.toLowerCase();
  for (const [re, by] of SYMBOLS) s = s.replace(re, by);
  s = s.replace(/(\d),(\d{3})/g, "$1$2"); // 1,000
  s = s.replace(/(\d)(st|nd|rd|th)\b/g, "$1 th"); // 3rd → "3 th" (an ordinal)
  s = s.replace(/[.,?;:](?=\s|$)/g, " "); // sentence punctuation, not decimal points
  s = s.replace(/([+=<>()^/!'-])/g, " $1 ");
  s = s.replace(/(\d)([a-z])/g, "$1 $2").replace(/([a-z])(\d)/g, "$1 $2"); // 3x, x2
  return s.trim();
}

const SYMBOL_TOKENS: Record<string, Tok> = {
  "+": { t: "plus" },
  "-": { t: "minus" },
  "=": { t: "rel", v: "=" },
  "<": { t: "rel", v: "<" },
  ">": { t: "rel", v: ">" },
  "(": { t: "open", soft: false },
  ")": { t: "close" },
  "^": { t: "pow" },
  "/": { t: "over" },
  "!": { t: "fact" },
  "'": { t: "prime" },
};

function tokenize(text: string): Tok[] {
  const words = normalize(text).split(/\s+/).filter(Boolean);
  const out: Tok[] = [];
  let i = 0;
  const absOpen: boolean[] = [];
  while (i < words.length) {
    const w = words[i]!;
    const next = words[i + 1];
    if (/^\d+(\.\d+)?$/.test(w)) {
      // "3 th" is an ordinal (3rd, 4th); "2.5" a number.
      if (next === "th") {
        out.push({ t: "ord", v: w, plural: false });
        i += 2;
      } else {
        out.push({ t: "num", v: w });
        i++;
      }
      continue;
    }
    if (w === "|") {
      // Bars from the recognizer: the first opens an absolute value, the next closes it.
      if (absOpen.pop()) out.push({ t: "close", of: "abs" });
      else {
        out.push({ t: "abs" });
        absOpen.push(true);
      }
      i++;
      continue;
    }
    if (w in SYMBOL_TOKENS) {
      out.push(SYMBOL_TOKENS[w]!);
      i++;
      continue;
    }
    // "a half", "a third": one half. "a hundred": one hundred.
    if (
      w === "a" &&
      (next === "half" || (next !== undefined && (next in ORDINALS || next.replace(/s$/, "") in ORDINALS)))
    ) {
      out.push({ t: "num", v: "1" });
      i++;
      continue;
    }
    const number = readNumberWords(words, i);
    if (number) {
      out.push({ t: "num", v: number.v });
      i += number.used;
      continue;
    }
    if (w === "point" && next !== undefined && next in UNITS) {
      const decimals = readNumberWords(["zero", ...words.slice(i)], 0);
      if (decimals) {
        out.push({ t: "num", v: decimals.v });
        i += decimals.used - 1;
        continue;
      }
    }
    const ordinal = w in ORDINALS ? w : w.endsWith("s") && w.slice(0, -1) in ORDINALS ? w.slice(0, -1) : null;
    if (ordinal && !(ordinal === "second" && out.at(-1)?.t !== "num" && out.at(-1)?.t !== "pow")) {
      out.push({ t: "ord", v: String(ORDINALS[ordinal]), plural: ordinal !== w });
      i++;
      continue;
    }
    if (w === "nth" || (w === "n" && next === "th")) {
      out.push({ t: "ord", v: "n", plural: false });
      i += w === "nth" ? 1 : 2;
      continue;
    }
    const phrase = PHRASES.find(([p]) => {
      const parts = p.split(" ");
      return parts.every((part, k) => words[i + k] === part);
    });
    if (phrase) {
      out.push(phrase[1]);
      i += phrase[0].split(" ").length;
      continue;
    }
    if (w === "capital" && next !== undefined && /^[a-z]$/.test(LETTER_WORDS[next] ?? next)) {
      out.push({ t: "var", v: (LETTER_WORDS[next] ?? next).toUpperCase() });
      i += 2;
      continue;
    }
    if (/^[a-z]$/.test(w)) {
      out.push({ t: "var", v: w });
      i++;
      continue;
    }
    if (w in LETTER_WORDS) {
      out.push({ t: "var", v: LETTER_WORDS[w]! });
      i++;
      continue;
    }
    if (w in GREEK) {
      out.push({ t: "var", v: GREEK[w]! });
      i++;
      continue;
    }
    if (w === "and") {
      // "between 1 and 3" separates its two numbers; "y > 1 and y < 3" (or "and less than 3") joins two
      // inequalities; anywhere else "and" is a filler word.
      const open = out.findLastIndex((t) => t.t === "between" || t.t === "sep");
      if (open >= 0 && out[open]!.t === "between") out.push({ t: "sep" });
      else if (out.some((t) => t.t === "rel") && words.slice(i + 1).some((later) => RELATION_WORDS.test(later))) {
        out.push({ t: "and" });
      }
      i++;
      continue;
    }
    if (FILLER.has(w)) {
      i++;
      continue;
    }
    throw new SpokenMathError(`"${w}" isn't something MathCanvas can read as math yet`);
  }
  return out;
}

// ---------------------------------------------------------------- parser

/** Where a soft group ("the quantity …") may end without "end quantity". */
interface Limits {
  /** Leave power words and "over" for the group around this one (a soft group's later terms). */
  readonly bare?: boolean;
}

class Parser {
  private i = 0;
  constructor(private readonly toks: readonly Tok[]) {}

  private peek(): Tok | undefined {
    return this.toks[this.i];
  }
  private take(): Tok {
    const tok = this.toks[this.i++];
    if (!tok) throw new SpokenMathError("the math stops too soon");
    return tok;
  }
  private is(t: Tok["t"]): boolean {
    return this.peek()?.t === t;
  }
  /** Whether the group just opened is closed further on ("… end quantity"): then it groups exactly. */
  private closedLater(of?: "abs" | "root"): boolean {
    let depth = 0;
    for (let j = this.i; j < this.toks.length; j++) {
      const tok = this.toks[j]!;
      if (of) {
        if (tok.t === "close" && tok.of === of) return true;
      } else if (tok.t === "open") depth++;
      else if (tok.t === "close" && !tok.of && depth-- === 0) return true;
    }
    return false;
  }
  private isClose(of?: "abs" | "root"): boolean {
    const tok = this.peek();
    return tok?.t === "close" && tok.of === of;
  }

  parse(): Node {
    if (!this.toks.length) throw new SpokenMathError("no math was heard");
    const node = this.either();
    if (this.i < this.toks.length) {
      // A stray "end quantity" with nothing open is harmless at the very end.
      while (this.is("close")) this.i++;
      if (this.i < this.toks.length) throw new SpokenMathError("part of it couldn't be placed");
    }
    return node;
  }

  /** Relations joined by "or". */
  private either(): Node {
    let a = this.both();
    while (this.is("or")) {
      this.i++;
      a = { k: "or", a, b: this.both() };
    }
    return a;
  }

  /** Relations joined by "and": "y > 1 and y < 3", or "y > 1 and less than 3" (the same subject again). */
  private both(): Node {
    let a = this.relation();
    while (this.is("and")) {
      this.i++;
      a = { k: "and", a, b: this.relation(a) };
    }
    return a;
  }

  private relation(previous?: Node): Node {
    // "… and less than 3": the comparison has no left side of its own, so it's the one just said.
    if (previous && this.is("rel")) {
      const op = (this.take() as Extract<Tok, { t: "rel" }>).v;
      return { k: "rel", op, a: subjectOf(previous), b: this.sum() };
    }
    let a = this.sum();
    if (this.is("between")) {
      this.i++;
      const lo = this.sum();
      if (this.is("sep")) this.i++;
      return { k: "between", v: a, lo, hi: this.sum() };
    }
    while (this.is("rel")) {
      const op = (this.take() as Extract<Tok, { t: "rel" }>).v;
      a = { k: "rel", op, a, b: this.sum() };
    }
    return a;
  }

  private sum(limits: Limits = {}, soft = false): Node {
    let a: Node;
    if (this.is("minus") || this.is("neg")) {
      this.i++;
      a = { k: "neg", a: this.term(limits) };
    } else {
      if (this.is("plus")) this.i++;
      a = this.term(limits);
    }
    while (this.is("plus") || this.is("minus") || this.is("pm")) {
      const t = this.take().t;
      const op = t === "plus" ? "+" : t === "minus" ? "-" : "\\pm";
      // In "the quantity x plus 1 squared", "squared" belongs to the quantity.
      const b = this.term(soft ? { bare: true } : limits);
      a = { k: "add", op, a, b };
    }
    return a;
  }

  private term(limits: Limits): Node {
    let a = this.fraction(limits);
    while (this.is("times") || this.is("div")) {
      const k = this.take().t === "times" ? "times" : "div";
      a = { k, a, b: this.fraction(limits) };
    }
    return a;
  }

  private fraction(limits: Limits): Node {
    let a = this.product(limits);
    while (!limits.bare && this.is("over")) {
      this.i++;
      a = { k: "frac", a, b: this.product(limits) };
    }
    return a;
  }

  private startsFactor(): boolean {
    const t = this.peek()?.t;
    return (
      t === "num" ||
      t === "var" ||
      t === "half" ||
      t === "open" ||
      t === "sqrt" ||
      t === "cbrt" ||
      t === "abs" ||
      t === "func" ||
      (t === "ord" && (this.toks[this.i + 1]?.t === "root" || this.toks[this.i + 1]?.t === "sqrt"))
    );
  }

  private product(limits: Limits): Node {
    let a = this.unary(limits);
    while (this.startsFactor()) a = { k: "mul", a, b: this.unary(limits) };
    return a;
  }

  private unary(limits: Limits): Node {
    if (this.is("neg") || this.is("minus")) {
      this.i++;
      return { k: "neg", a: this.unary(limits) };
    }
    return this.power(limits);
  }

  private power(limits: Limits): Node {
    let a = this.postfix();
    for (;;) {
      if (limits.bare && (this.is("squared") || this.is("cubed") || this.is("pow"))) break;
      if (this.is("squared")) {
        this.i++;
        a = { k: "pow", a, b: { k: "num", v: "2" } };
      } else if (this.is("cubed")) {
        this.i++;
        a = { k: "pow", a, b: { k: "num", v: "3" } };
      } else if (this.is("pow")) {
        this.i++;
        a = { k: "pow", a, b: this.exponent() };
        if (this.is("powerWord")) this.i++;
      } else break;
    }
    return a;
  }

  private exponent(): Node {
    if (this.is("neg") || this.is("minus")) {
      this.i++;
      return { k: "neg", a: this.exponent() };
    }
    if (this.is("ord")) {
      const tok = this.take() as Extract<Tok, { t: "ord" }>;
      return /^\d/.test(tok.v) ? { k: "num", v: tok.v } : { k: "var", v: tok.v };
    }
    return this.postfix();
  }

  private postfix(): Node {
    let a = this.atom();
    for (;;) {
      if (this.is("sub")) {
        this.i++;
        a = { k: "sub", a, s: this.atom() };
      } else if (this.is("fact")) {
        this.i++;
        a = { k: "fact", a };
      } else if (this.is("prime")) {
        this.i++;
        a = { k: "prime", a };
      } else break;
    }
    return a;
  }

  /** What a root, absolute value or function applies to: a group, or the next term. */
  private argument(ends?: "abs" | "root"): Node {
    if (this.is("of")) this.i++;
    // Ended by "end root" / "end absolute value" (or a closing bar): everything up to it.
    if (ends && this.closedLater(ends)) {
      const inner = this.sum();
      if (this.isClose(ends)) this.i++;
      return inner;
    }
    if (this.is("open")) {
      const group = this.atom();
      return group.k === "group" ? group.a : group;
    }
    return this.product({});
  }

  private atom(): Node {
    const tok = this.take();
    switch (tok.t) {
      case "num": {
        // "two thirds", "one half", "3 fourths"
        if (this.is("ord") || this.is("half")) {
          const d = this.take();
          const den = d.t === "half" ? "2" : (d as Extract<Tok, { t: "ord" }>).v;
          if (this.is("of")) this.i++; // "one half of x"
          return { k: "frac", a: { k: "num", v: tok.v }, b: { k: "num", v: den } };
        }
        return { k: "num", v: tok.v };
      }
      case "half":
        if (this.is("of")) this.i++; // "half of x"
        return { k: "frac", a: { k: "num", v: "1" }, b: { k: "num", v: "2" } };
      case "var": {
        // "f of x": a function applied to its argument.
        if (this.is("of") && /^[a-zA-Z]$/.test(tok.v)) {
          this.i++;
          const arg = this.is("open") ? this.atom() : this.postfix();
          return { k: "apply", f: tok.v, a: arg.k === "group" ? arg.a : arg };
        }
        return { k: "var", v: tok.v };
      }
      case "open": {
        const inner = this.sum({}, tok.soft && !this.closedLater());
        if (this.isClose()) this.i++;
        else if (!tok.soft && this.i < this.toks.length)
          throw new SpokenMathError("a bracket was opened but not closed");
        return { k: "group", a: inner };
      }
      case "sqrt":
        return { k: "sqrt", a: this.argument("root") };
      case "cbrt":
        return { k: "sqrt", a: this.argument("root"), n: { k: "num", v: "3" } };
      case "ord": {
        // "fourth root of x", "nth root of x"
        // ("root of" reads as a square root, so "fourth root of" ends with one.)
        if (!this.is("root") && !this.is("sqrt")) {
          throw new SpokenMathError(`"${tok.v}th" needs to follow "to the", or come before "root"`);
        }
        this.i++;
        const n: Node = /^\d/.test(tok.v) ? { k: "num", v: tok.v } : { k: "var", v: tok.v };
        return { k: "sqrt", a: this.argument("root"), n };
      }
      case "abs":
        return { k: "abs", a: this.argument("abs") };
      case "func": {
        let base: Node | undefined;
        if (tok.v === "log" && this.is("base")) {
          this.i++;
          base = this.atom();
        }
        return { k: "func", f: tok.v, a: this.argument(), base };
      }
      default:
        throw new SpokenMathError("something is missing between the words");
    }
  }
}

// ---------------------------------------------------------------- LaTeX

const RELATION_LATEX: Record<Rel, string> = {
  "=": "=",
  "<": "<",
  ">": ">",
  "\\le": "\\le ",
  "\\ge": "\\ge ",
  "\\ne": "\\ne ",
};

/** Things that need brackets when raised to a power or multiplied next to something. */
function compound(n: Node): boolean {
  return ["add", "neg", "mul", "times", "div", "frac", "rel", "pow"].includes(n.k);
}

function startsWithDigit(latex: string): boolean {
  return /^\d/.test(latex);
}

function wrap(latex: string): string {
  return `\\left(${latex}\\right)`;
}

/** What a comparison compares (its left side), for "… and less than 3" to compare again. */
function subjectOf(n: Node): Node {
  if (n.k === "and") return subjectOf(n.b);
  if (n.k === "between") return n.v;
  if (n.k === "rel") return n.a.k === "rel" ? n.a.b : n.a;
  return n;
}

function toLatex(n: Node): string {
  switch (n.k) {
    case "num":
    case "var":
      return n.v;
    case "rel":
      return `${toLatex(n.a)}${RELATION_LATEX[n.op]}${toLatex(n.b)}`;
    case "or":
      return `${toLatex(n.a)}\\lor ${toLatex(n.b)}`;
    case "and":
      return `${toLatex(n.a)}\\land ${toLatex(n.b)}`;
    case "between":
      return `${toLatex(n.lo)}<${toLatex(n.v)}<${toLatex(n.hi)}`;
    case "add": {
      const b = toLatex(n.b);
      return `${toLatex(n.a)}${n.op === "\\pm" ? "\\pm " : n.op}${n.b.k === "neg" ? wrap(b) : b}`;
    }
    case "neg":
      return `-${n.a.k === "add" || n.a.k === "neg" ? wrap(toLatex(n.a)) : toLatex(n.a)}`;
    case "mul": {
      const a = n.a.k === "add" || n.a.k === "rel" ? wrap(toLatex(n.a)) : toLatex(n.a);
      const b = n.b.k === "add" || n.b.k === "neg" || n.b.k === "rel" ? wrap(toLatex(n.b)) : toLatex(n.b);
      // Two numbers side by side, or a number after a letter, need a dot.
      const dot = startsWithDigit(b) && (/\d$/.test(a) || /[a-zA-Z}]$/.test(a));
      // A command before a letter needs a space: \pi r, not \pir.
      const space = !dot && /\\[a-zA-Z]+$/.test(a) && /^[a-zA-Z]/.test(b);
      return `${a}${dot ? "\\cdot " : space ? " " : ""}${b}`;
    }
    case "times": {
      const both = n.a.k === "num" && n.b.k === "num";
      return `${toLatex(n.a)}${both ? "\\times " : "\\cdot "}${toLatex(n.b)}`;
    }
    case "div":
      return `${toLatex(n.a)}\\div ${toLatex(n.b)}`;
    case "frac":
      return `\\frac{${toLatex(n.a.k === "group" ? n.a.a : n.a)}}{${toLatex(n.b.k === "group" ? n.b.a : n.b)}}`;
    case "pow": {
      const base = compound(n.a) ? wrap(toLatex(n.a)) : toLatex(n.a);
      const exp = toLatex(n.b.k === "group" ? n.b.a : n.b);
      return `${base}^${exp.length === 1 ? exp : `{${exp}}`}`;
    }
    case "group":
      return wrap(toLatex(n.a));
    case "sqrt":
      return n.n ? `\\sqrt[${toLatex(n.n)}]{${toLatex(n.a)}}` : `\\sqrt{${toLatex(n.a)}}`;
    case "abs":
      return `\\left|${toLatex(n.a)}\\right|`;
    case "func": {
      const base = n.base ? `_{${toLatex(n.base)}}` : "";
      return `\\${n.f}${base}${wrap(toLatex(n.a))}`;
    }
    case "apply":
      return `${n.f}${wrap(toLatex(n.a))}`;
    case "sub":
      return `${toLatex(n.a)}_{${toLatex(n.s)}}`;
    case "fact":
      return `${compound(n.a) ? wrap(toLatex(n.a)) : toLatex(n.a)}!`;
    case "prime":
      return `${toLatex(n.a)}^{\\prime}`;
  }
}

/** Reads one heard phrase as math. */
/**
 * A piecewise function said as cases: "y equals x for x less than 0 and 2 for x at least 0" (also "when" and "if", and
 * "…and 3 otherwise"). Each piece is an expression, then what it holds for. Null when it isn't said that way: it needs
 * two "for"s, or one and an "otherwise" ("for" is also how "four" is heard, so one alone is left to read as a number).
 */
function spokenPiecewise(heard: string): SpokenMath | null {
  const text = heard.toLowerCase().replace(/[,;]/g, " ").replace(/\s+/g, " ").trim();
  const marker = /\b(?:for|when|if)\b/g;
  const found = text.match(marker)?.length ?? 0;
  const otherwise = /\botherwise\s*$/.test(text);
  if (found < 2 && !(found === 1 && otherwise)) return null;
  const segments = text
    .replace(/\s*\botherwise\s*$/, "")
    .split(marker)
    .map((t) => t.trim());
  const join = /^(.*)\s+(?:and then|then|and|else)\s+(.*)$/;
  const first = spokenToLatex(segments[0]!);
  if (!first.ok || !first.latex.includes("=")) return null;
  const [name, firstExpression] = [
    first.latex.slice(0, first.latex.indexOf("=")),
    first.latex.slice(first.latex.indexOf("=") + 1),
  ];
  const rows: [string, string][] = [];
  let expression = firstExpression;
  for (let i = 1; i < segments.length; i++) {
    const last = i === segments.length - 1;
    const [said, next] =
      last && !otherwise ? [segments[i]!, null] : (join.exec(segments[i]!)?.slice(1) ?? [null, null]);
    if (said === null || said === undefined)
      return { ok: false, error: "each piece needs what it holds for, then “and” and the next piece" };
    const condition = spokenToLatex(said);
    if (!condition.ok) return condition;
    rows.push([expression, condition.latex]);
    if (next !== null && next !== undefined) {
      const following = spokenToLatex(next);
      if (!following.ok) return following;
      expression = following.latex;
    }
  }
  if (otherwise) rows.push([expression, "\\text{otherwise}"]);
  return { ok: true, latex: `${name}=\\begin{cases}${rows.map(([e, c]) => `${e}&${c}`).join("\\\\")}\\end{cases}` };
}

export function spokenToLatex(heard: string): SpokenMath {
  const pieces = spokenPiecewise(heard);
  if (pieces) return pieces;
  try {
    const latex = toLatex(new Parser(tokenize(heard)).parse());
    return { ok: true, latex };
  } catch (error) {
    if (error instanceof SpokenMathError) return { ok: false, error: error.message };
    throw error;
  }
}

/**
 * Reads the first of a recognizer's guesses that makes sense as math (they come
 * best first), so a near miss like "x squared plus tree x" can still land.
 */
export function bestSpokenMath(alternatives: readonly string[]): SpokenMath & { heard: string } {
  let first: (SpokenMath & { heard: string }) | null = null;
  for (const heard of alternatives) {
    const result = { ...spokenToLatex(heard), heard };
    if (result.ok) return result;
    first ??= result;
  }
  return first ?? { ok: false, error: "no math was heard", heard: "" };
}
