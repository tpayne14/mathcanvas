/**
 * The scientific calculator's evaluator (roadmap 2.15, Track F step F1).
 *
 * Reads plain text such as "2π(3 + 4)^2 / 5" and gives a number, or an error in plain words. It is a small
 * recursive-descent parser over its own tokens: nothing is ever passed to `eval` or `new Function` (the CSP forbids
 * both), and nothing here throws for any text.
 *
 * Precedence, from loosest: + -, then × ÷ and implicit multiplication (2π, 3(4+1)), then a leading minus, then ^
 * (to the right: 2^3^2 is 2^9), then ! and %. So −2^2 is −4, as on a school calculator.
 */

export type Angle = "degrees" | "radians";
export type Calculation =
  { readonly ok: true; readonly value: number } | { readonly ok: false; readonly error: string };

/** The longest line the calculator reads. */
export const CALCULATOR_MAX_INPUT = 200;

const FUNCTIONS = ["asin", "acos", "atan", "sin", "cos", "tan", "sqrt", "ln", "log", "abs"] as const;
const CONSTANTS = ["pi", "ans", "e"] as const;
type Name = (typeof FUNCTIONS)[number] | (typeof CONSTANTS)[number];
const NAMES: readonly string[] = [...FUNCTIONS, ...CONSTANTS];

type Token =
  | { readonly kind: "num"; readonly value: number }
  | { readonly kind: "name"; readonly name: Name }
  | { readonly kind: "op"; readonly op: string };

class Problem extends Error {}
const fail = (message: string): never => {
  throw new Problem(message);
};

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i]!;
    if (/\s/.test(c)) {
      i++;
    } else if (/[0-9.]/.test(c)) {
      const m = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i.exec(text.slice(i));
      // "2e" is 2 times e, not the start of an exponent: the exponent needs digits, which the pattern requires.
      if (!m) return fail(`"${c}" is not a number`);
      tokens.push({ kind: "num", value: Number(m[0]) });
      i += m[0].length;
    } else if (c === "π") {
      tokens.push({ kind: "name", name: "pi" });
      i++;
    } else if (c === "√") {
      tokens.push({ kind: "name", name: "sqrt" });
      i++;
    } else if (/[a-z]/i.test(c)) {
      const run = /^[a-z]+/i.exec(text.slice(i))![0].toLowerCase();
      let rest = run;
      while (rest) {
        const known = NAMES.filter((n) => rest.startsWith(n)).sort((a, b) => b.length - a.length)[0];
        if (!known) return fail(`I don't know "${run}"`);
        tokens.push({ kind: "name", name: known as Name });
        rest = rest.slice(known.length);
      }
      i += run.length;
    } else {
      const op =
        (
          { "×": "*", "·": "*", "÷": "/", "−": "-", "–": "-", "*": "*", "/": "/", "+": "+", "-": "-" } as Record<
            string,
            string
          >
        )[c] ?? c;
      if (!"+-*/^()!%".includes(op)) return fail(`I don't know "${c}"`);
      tokens.push({ kind: "op", op });
      i++;
    }
  }
  return tokens;
}

const toRadians = (x: number, angle: Angle) => (angle === "degrees" ? (x * Math.PI) / 180 : x);
const fromRadians = (x: number, angle: Angle) => (angle === "degrees" ? (x * 180) / Math.PI : x);

function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0) return fail("A factorial needs a whole number, 0 or more");
  if (n > 170) return fail("That number is too big");
  let r = 1;
  for (let k = 2; k <= n; k++) r *= k;
  return r;
}

/** The rounding left by π turns cos 90° into 6e-17, not 0: anything that small is 0. */
const tidy = (v: number) => (Math.abs(v) < 1e-14 ? 0 : v);

function apply(name: Name, x: number, angle: Angle): number {
  switch (name) {
    case "sin":
      return tidy(Math.sin(toRadians(x, angle)));
    case "cos":
      return tidy(Math.cos(toRadians(x, angle)));
    case "tan": {
      const odd = angle === "degrees" ? Math.abs(x % 180) === 90 : Math.abs(Math.cos(x)) < 1e-15;
      return odd ? fail("The tangent isn't defined there") : tidy(Math.tan(toRadians(x, angle)));
    }
    case "asin":
    case "acos":
      if (x < -1 || x > 1) return fail(`The ${name === "asin" ? "arcsine" : "arccosine"} needs a number from −1 to 1`);
      return fromRadians(name === "asin" ? Math.asin(x) : Math.acos(x), angle);
    case "atan":
      return fromRadians(Math.atan(x), angle);
    case "sqrt":
      return x < 0 ? fail("Can't take the square root of a negative number") : Math.sqrt(x);
    case "ln":
      return x <= 0 ? fail("The logarithm needs a number above 0") : Math.log(x);
    case "log":
      return x <= 0 ? fail("The logarithm needs a number above 0") : Math.log10(x);
    case "abs":
      return Math.abs(x);
    default:
      return fail(`${name} isn't a function`);
  }
}

class Parser {
  private at = 0;
  constructor(
    private readonly tokens: readonly Token[],
    private readonly angle: Angle,
    private readonly ans: number,
  ) {}

  private peek(): Token | undefined {
    return this.tokens[this.at];
  }
  private isOp(op: string): boolean {
    const t = this.peek();
    return t?.kind === "op" && t.op === op;
  }

  run(): number {
    if (this.tokens.length === 0) fail("Type something to calculate");
    const value = this.sum();
    const t = this.peek();
    if (t)
      fail(t.kind === "op" && t.op === ")" ? "There's a closing parenthesis with no opening one" : "I can't read that");
    return value;
  }

  private sum(): number {
    let v = this.product();
    while (this.isOp("+") || this.isOp("-")) {
      const op = (this.tokens[this.at++] as { op: string }).op;
      const r = this.product();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  }

  /** Whether the next token starts a factor, so that two in a row multiply: 2π, 3(4 + 1), 2sin 30. */
  private startsFactor(): boolean {
    const t = this.peek();
    return t !== undefined && (t.kind === "num" || t.kind === "name" || (t.kind === "op" && t.op === "("));
  }

  private product(): number {
    let v = this.unary();
    for (;;) {
      if (this.isOp("*") || this.isOp("/")) {
        const op = (this.tokens[this.at++] as { op: string }).op;
        const r = this.unary();
        if (op === "/" && r === 0) fail("Can't divide by zero");
        v = op === "*" ? v * r : v / r;
      } else if (this.startsFactor()) {
        v *= this.unary();
      } else return v;
    }
  }

  private unary(): number {
    if (this.isOp("-")) {
      this.at++;
      return -this.unary();
    }
    if (this.isOp("+")) {
      this.at++;
      return this.unary();
    }
    return this.power();
  }

  private power(): number {
    const base = this.postfix();
    if (!this.isOp("^")) return base;
    this.at++;
    const exponent = this.unary();
    if (base === 0 && exponent < 0) return fail("Can't divide by zero");
    const v = Math.pow(base, exponent);
    return Number.isNaN(v) ? fail("That power isn't a real number") : v;
  }

  private postfix(): number {
    let v = this.primary();
    for (;;) {
      if (this.isOp("!")) {
        this.at++;
        v = factorial(v);
      } else if (this.isOp("%")) {
        this.at++;
        v /= 100;
      } else return v;
    }
  }

  private primary(): number {
    const t = this.tokens[this.at++];
    if (!t) return fail("The line ends too soon");
    if (t.kind === "num") return t.value;
    if (t.kind === "op") {
      if (t.op === "(") {
        const v = this.sum();
        if (!this.isOp(")")) return fail("There's an opening parenthesis with no closing one");
        this.at++;
        return v;
      }
      return fail(
        t.op === ")" ? "There's a closing parenthesis with no opening one" : `"${t.op}" needs a number after it`,
      );
    }
    if (t.name === "pi") return Math.PI;
    if (t.name === "e") return Math.E;
    if (t.name === "ans") return this.ans;
    // A function: its argument is in parentheses, or is the next factor ("sin 30", "√9").
    const x = this.isOp("(") ? this.primary() : this.unary();
    return apply(t.name, x, this.angle);
  }
}

/** Calculates a line of text. `ans` is the last result (0 before there is one). Never throws. */
export function calculate(text: string, options: { angle?: Angle; ans?: number } = {}): Calculation {
  if (text.length > CALCULATOR_MAX_INPUT) return { ok: false, error: "That line is too long" };
  try {
    const value = new Parser(tokenize(text), options.angle ?? "degrees", options.ans ?? 0).run();
    if (!Number.isFinite(value)) return { ok: false, error: "That number is too big" };
    return { ok: true, value };
  } catch (error) {
    if (error instanceof Problem) return { ok: false, error: error.message };
    return { ok: false, error: "I can't work that out" };
  }
}

/** A result as shown: up to 10 significant digits with no floating-point tails; very large or small in e-notation. */
export function formatResult(value: number): string {
  if (value === 0 || Object.is(value, -0)) return "0";
  const abs = Math.abs(value);
  if (abs >= 1e10 || abs < 1e-6) {
    const [mantissa, exponent] = value.toExponential(9).split("e") as [string, string];
    const m = mantissa.includes(".") ? mantissa.replace(/0+$/, "").replace(/\.$/, "") : mantissa;
    return `${m}e${Number(exponent)}`;
  }
  return String(Number(value.toPrecision(10)));
}

/** A formatted result said in words: "-3" is "negative 3", "1.5e12" is "1.5 times 10 to the 12". */
export function speakResult(result: string): string {
  const negative = result.startsWith("-");
  const body = negative ? result.slice(1) : result;
  const [mantissa, exponent] = body.split("e") as [string, string | undefined];
  const said = exponent === undefined ? mantissa : `${mantissa} times 10 to the ${exponent.replace("-", "negative ")}`;
  return negative ? `negative ${said}` : said;
}

/** A line of the calculator said in words: "3×(4+1)" is "3 times (4 plus 1)". */
export function speakExpression(text: string): string {
  return text
    .replace(/[*×·]/g, " times ")
    .replace(/[/÷]/g, " divided by ")
    .replace(/\^/g, " to the power of ")
    .replace(/[−–-]/g, " minus ")
    .replace(/\+/g, " plus ")
    .replace(/π/g, " pi ")
    .replace(/√/g, " square root of ")
    .replace(/!/g, " factorial ")
    .replace(/%/g, " percent ")
    .replace(/\s+/g, " ")
    .trim();
}
