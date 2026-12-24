/**
 * Reads a typed or math-field answer (plain text or LaTeX) into a small tree, for checking it (mathCompare.ts). Hand
 * written and bounded: the length, the number of symbols, the depth and the size of the tree are capped, so a hostile
 * answer can't hang or crash anything. Nothing is ever run as code. What it can't read for certain is null, which the
 * checking calls "needs a look", never "wrong".
 */

export const MATH_TEXT_MAX = 500;
const TOKENS_MAX = 250;
const DEPTH_MAX = 30;
const ALTERNATIVES_MAX = 16;

export type FunctionName = "sqrt" | "abs" | "sin" | "cos" | "tan" | "ln" | "log" | "root";

export type MathNode =
  | { t: "num"; v: number }
  | { t: "var"; n: string }
  | { t: "const"; n: "pi" | "e" }
  | { t: "add" | "mul"; a: MathNode[] }
  | { t: "div" | "pow"; a: [MathNode, MathNode] }
  | { t: "neg" | "deg"; a: [MathNode] }
  | { t: "fn"; n: FunctionName; a: MathNode[] };

export type Relation = "=" | "<" | "<=" | ">" | ">=" | "!=";

export type Statement = { kind: "expr"; e: MathNode } | { kind: "rel"; op: Relation; l: MathNode; r: MathNode };

export type Answer =
  | { kind: "one"; s: Statement }
  /** "x = 2 or x = -2", "2, -2", "±2". */
  | { kind: "list"; items: Statement[] }
  /** "(3, 4)". */
  | { kind: "tuple"; items: MathNode[] };

type Token =
  | { t: "num"; v: number; int: boolean; space: boolean }
  | { t: "letter"; v: string; space: boolean }
  | { t: "word"; v: string; space: boolean }
  | { t: "op"; v: string; space: boolean };

class Unreadable extends Error {}
const fail = (): never => {
  throw new Unreadable();
};

const SYMBOLS: Record<string, string> = {
  "×": "*",
  "·": "*",
  "⋅": "*",
  "÷": "/",
  "−": "-",
  "–": "-",
  "≤": "<=",
  "≥": ">=",
  "≠": "!=",
  "±": "±",
  "°": "deg",
  "%": "%",
  "√": "sqrt",
  π: "pi",
  "²": "^2",
  "³": "^3",
};

const COMMANDS: Record<string, string> = {
  cdot: "*",
  times: "*",
  ast: "*",
  div: "/",
  le: "<=",
  leq: "<=",
  leqslant: "<=",
  ge: ">=",
  geq: ">=",
  geqslant: ">=",
  ne: "!=",
  neq: "!=",
  lt: "<",
  gt: ">",
  pm: "±",
  pi: "pi",
  sqrt: "sqrt",
  frac: "frac",
  dfrac: "frac",
  tfrac: "frac",
  circ: "deg",
  degree: "deg",
  sin: "sin",
  cos: "cos",
  tan: "tan",
  ln: "ln",
  log: "log",
  lvert: "|",
  rvert: "|",
  vert: "|",
  lor: "or",
  lbrack: "[",
  rbrack: "]",
  lparen: "(",
  rparen: ")",
};

const SKIPPED = new Set(["left", "right", "quad", "qquad", "displaystyle", "mleft", "mright", "exponentialE"]);
const WORDS = ["sqrt", "sin", "cos", "tan", "log", "ln", "abs", "pi", "or"];
const GREEK = new Set(["theta", "alpha", "beta", "gamma"]);

function tokens(text: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  let space = false;
  const push = (token: Omit<Token, "space">) => {
    out.push({ ...token, space } as Token);
    space = false;
    if (out.length > TOKENS_MAX) fail();
  };
  const op = (v: string) => push({ t: "op", v } as Token);
  const word = (v: string) => push({ t: "word", v } as Token);
  const symbol = (v: string) => {
    if (v === "sqrt" || v === "pi") word(v);
    else if (v === "^2" || v === "^3") {
      op("^");
      push({ t: "num", v: Number(v[1]), int: true } as Token);
    } else op(v);
  };
  while (i < text.length) {
    const c = text[i]!;
    if (/\s/.test(c) || c === "~" || c === "$") {
      space = true;
      i++;
    } else if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < text.length && /[0-9.]/.test(text[j]!)) j++;
      const raw = text.slice(i, j);
      if (!/^(\d+(\.\d*)?|\.\d+)$/.test(raw)) fail();
      const v = Number(raw);
      if (!Number.isFinite(v)) fail();
      push({ t: "num", v, int: !raw.includes(".") } as Token);
      i = j;
    } else if (c === "\\") {
      let j = i + 1;
      while (j < text.length && /[a-zA-Z]/.test(text[j]!)) j++;
      const name = text.slice(i + 1, j);
      if (!name) {
        const next = text[j] ?? "";
        if (next === "%") op("%");
        else if (!",;:! {}".includes(next)) fail();
        space = true;
        i = j + 1;
        continue;
      }
      i = j;
      if (SKIPPED.has(name)) {
        if (name === "exponentialE") push({ t: "letter", v: "e" } as Token);
        continue;
      }
      if (name === "text" || name === "mathrm" || name === "operatorname" || name === "textrm" || name === "mbox") {
        const close = text.indexOf("}", i);
        if (text[i] !== "{" || close < 0 || close - i > 12) fail();
        const inner = text.slice(i + 1, close).trim();
        if (WORDS.includes(inner)) word(inner);
        else if (inner === "and" || inner === "e") fail();
        else fail();
        i = close + 1;
        continue;
      }
      if (GREEK.has(name)) push({ t: "letter", v: name } as Token);
      else if (name === "exp") fail();
      else {
        const meaning = COMMANDS[name] ?? fail();
        if (["sqrt", "pi", "frac", "sin", "cos", "tan", "ln", "log", "or"].includes(meaning)) word(meaning);
        else op(meaning);
      }
    } else if (/[a-zA-Z]/.test(c)) {
      let j = i;
      while (j < text.length && /[a-zA-Z]/.test(text[j]!)) j++;
      let run = text.slice(i, j);
      i = j;
      // Known words first; what is left is letters multiplied together, but never three or more (that is a word).
      let letters = 0;
      while (run) {
        const found = WORDS.find((w) => run.toLowerCase().startsWith(w));
        if (found) {
          word(found);
          run = run.slice(found.length);
          letters = 0;
        } else {
          if (++letters > 2) fail();
          push({ t: "letter", v: run[0]! } as Token);
          run = run.slice(1);
        }
      }
    } else if (SYMBOLS[c] !== undefined) {
      symbol(SYMBOLS[c]!);
      i++;
    } else if (c === "<" || c === ">" || c === "!") {
      if (text[i + 1] === "=") {
        op(`${c}=`);
        i += 2;
      } else {
        if (c === "!") fail();
        op(c);
        i++;
      }
    } else if ("+-*/^=()[]{}|,_".includes(c)) {
      // "**" and "=<" style slips are not guessed at.
      op(c);
      i++;
    } else if (c === ";") {
      op(",");
      i++;
    } else fail();
  }
  return out;
}

const num = (v: number): MathNode => ({ t: "num", v });

class Parser {
  private at = 0;
  private depth = 0;
  private bars = 0;

  constructor(private readonly list: Token[]) {}

  get done() {
    return this.at >= this.list.length;
  }

  private peek(ahead = 0): Token | undefined {
    return this.list[this.at + ahead];
  }

  isOp(v: string, ahead = 0): boolean {
    const token = this.peek(ahead);
    return token?.t === "op" && token.v === v;
  }

  take(): Token {
    return this.list[this.at++] ?? fail();
  }

  private expect(v: string): void {
    if (!this.isOp(v)) fail();
    this.at++;
  }

  private deeper<T>(run: () => T): T {
    if (++this.depth > DEPTH_MAX) fail();
    const result = run();
    this.depth--;
    return result;
  }

  expression(): MathNode {
    return this.deeper(() => {
      const terms = [this.term()];
      while (this.isOp("+") || this.isOp("-")) {
        const minus = this.take().v === "-";
        const term = this.term();
        terms.push(minus ? { t: "neg", a: [term] } : term);
      }
      return terms.length === 1 ? terms[0]! : { t: "add", a: terms };
    });
  }

  private startsFactor(): boolean {
    const token = this.peek();
    if (!token) return false;
    if (token.t === "num" || token.t === "letter") return true;
    if (token.t === "word") return token.v !== "or";
    if (token.v === "|") return this.bars === 0;
    return token.v === "(" || token.v === "{";
  }

  private term(): MathNode {
    let factors = [this.signed()];
    const product = (): MathNode => (factors.length === 1 ? factors[0]! : { t: "mul", a: factors });
    for (;;) {
      if (this.isOp("*")) {
        this.at++;
        factors.push(this.signed());
      } else if (this.isOp("/")) {
        this.at++;
        factors = [{ t: "div", a: [product(), this.signed()] }];
      } else if (this.startsFactor()) {
        const next = this.peek()!;
        const last = factors.at(-1)!;
        // "2 3" or "x 3" is not read as a product; "3 1/2" and "3\frac{1}{2}" are mixed numbers.
        const mixed = this.mixed(last);
        if (mixed) factors[factors.length - 1] = mixed;
        else {
          if (next.t === "num") fail();
          factors.push(this.power());
        }
      } else return product();
    }
  }

  /** A whole number followed by a fraction of whole numbers: their sum. */
  private mixed(last: MathNode): MathNode | null {
    if (last.t !== "num" || !Number.isInteger(last.v)) return null;
    const whole = (token: Token | undefined) => token?.t === "num" && token.int;
    const next = this.peek();
    if (next?.t === "num" && next.space && next.int && this.isOp("/", 1) && whole(this.peek(2))) {
      this.at += 2;
      const bottom = this.take() as { v: number };
      return { t: "add", a: [last, { t: "div", a: [num(next.v), num(bottom.v)] }] };
    }
    if (next?.t === "word" && next.v === "frac") {
      const inGroup = (i: number) => this.isOp("{", i) && whole(this.peek(i + 1)) && this.isOp("}", i + 2);
      if (inGroup(1) && inGroup(4)) return { t: "add", a: [last, this.power()] };
    }
    return null;
  }

  private signed(): MathNode {
    return this.deeper((): MathNode => {
      if (this.isOp("+")) {
        this.at++;
        return this.signed();
      }
      if (this.isOp("-")) {
        this.at++;
        return { t: "neg", a: [this.signed()] };
      }
      return this.power();
    });
  }

  private power(): MathNode {
    let base = this.primary();
    for (;;) {
      if (this.isOp("^")) {
        this.at++;
        // "90^\circ" and "90^{\circ}".
        if (this.isOp("deg")) {
          this.at++;
          base = { t: "deg", a: [base] };
        } else if (this.isOp("{") && this.isOp("deg", 1)) {
          this.at += 2;
          this.expect("}");
          base = { t: "deg", a: [base] };
        } else base = { t: "pow", a: [base, this.deeper(() => this.signed())] };
      } else if (this.isOp("deg")) {
        this.at++;
        base = { t: "deg", a: [base] };
      } else if (this.isOp("%")) {
        this.at++;
        base = { t: "div", a: [base, num(100)] };
      } else return base;
    }
  }

  private group(close: string): MathNode {
    const inner = this.expression();
    this.expect(close);
    return inner;
  }

  /** A "{…}" group, as LaTeX writes an argument; else one factor. */
  private argument(): MathNode {
    if (this.isOp("{")) {
      this.at++;
      return this.group("}");
    }
    return this.signed();
  }

  private primary(): MathNode {
    return this.deeper((): MathNode => {
      const token = this.take();
      if (token.t === "num") return num(token.v);
      if (token.t === "letter") {
        if (token.v === "i") fail();
        if (token.v === "e") return { t: "const", n: "e" };
        if (this.isOp("_")) fail();
        return { t: "var", n: token.v };
      }
      if (token.t === "word") return this.named(token.v);
      if (token.v === "(") return this.group(")");
      if (token.v === "[") return this.group("]");
      if (token.v === "{") return this.group("}");
      if (token.v === "|") {
        this.bars++;
        const inner = this.expression();
        this.bars--;
        this.expect("|");
        return { t: "fn", n: "abs", a: [inner] };
      }
      return fail();
    });
  }

  private named(name: string): MathNode {
    if (name === "pi") return { t: "const", n: "pi" };
    if (name === "frac") {
      const top = this.argument();
      return { t: "div", a: [top, this.argument()] };
    }
    if (name === "sqrt") {
      if (this.isOp("[")) {
        this.at++;
        const degree = this.group("]");
        return { t: "fn", n: "root", a: [this.argument(), degree] };
      }
      return { t: "fn", n: "sqrt", a: [this.argument()] };
    }
    if (name === "abs" || name === "sin" || name === "cos" || name === "tan" || name === "ln" || name === "log") {
      let base: MathNode | undefined;
      let exponent: MathNode | undefined;
      if (name === "log" && this.isOp("_")) {
        this.at++;
        base = this.argument();
      }
      if (this.isOp("^")) {
        this.at++;
        exponent = this.argument();
      }
      // "sin x", "sin(x)", "log 100".
      const inner = this.isOp("(") || this.isOp("{") ? this.argument() : this.term();
      const call: MathNode = { t: "fn", n: name, a: base ? [inner, base] : [inner] };
      return exponent ? { t: "pow", a: [call, exponent] } : call;
    }
    return fail();
  }

  statement(): Statement {
    const l = this.expression();
    const token = this.peek();
    if (token?.t !== "op" || !["=", "<", "<=", ">", ">=", "!="].includes(token.v)) return { kind: "expr", e: l };
    this.at++;
    return { kind: "rel", op: token.v as Relation, l, r: this.expression() };
  }
}

/** The parts between top-level commas and "or". */
function split(list: Token[]): { parts: Token[][]; commas: boolean } {
  const parts: Token[][] = [[]];
  let depth = 0;
  let commas = false;
  for (let i = 0; i < list.length; i++) {
    const token = list[i]!;
    if (token.t === "op" && "([{".includes(token.v)) depth++;
    if (token.t === "op" && ")]}".includes(token.v)) depth--;
    const comma = token.t === "op" && token.v === ",";
    if (depth === 0 && (comma || (token.t === "word" && token.v === "or"))) {
      // "1,000" may be a thousand or a list: not guessed at.
      const next = list[i + 1];
      if (comma && next?.t === "num" && !next.space && next.int && list[i - 1]?.t === "num") fail();
      commas ||= comma;
      parts.push([]);
    } else parts.at(-1)!.push(token);
  }
  return { parts, commas };
}

/** "±" as both signs. */
function signs(part: Token[]): Token[][] {
  let all: Token[][] = [part];
  for (let i = 0; i < part.length; i++) {
    const token = part[i]!;
    if (token.t !== "op" || token.v !== "±") continue;
    all = all.flatMap((one) =>
      ["+", "-"].map((v) => one.map((t, j) => (j === i ? ({ t: "op", v, space: token.space } as Token) : t))),
    );
    if (all.length > ALTERNATIVES_MAX) fail();
  }
  return all;
}

function statementOf(list: Token[]): Statement {
  const parser = new Parser(list);
  const statement = parser.statement();
  if (!parser.done) fail();
  return statement;
}

/** "(a, b)" and nothing else around it. */
function tupleOf(list: Token[]): MathNode[] | null {
  const first = list[0];
  const last = list.at(-1);
  if (first?.t !== "op" || first.v !== "(" || last?.t !== "op" || last.v !== ")") return null;
  const inner: Token[][] = [[]];
  let depth = 0;
  for (const token of list.slice(1, -1)) {
    if (token.t === "op" && "([{".includes(token.v)) depth++;
    if (token.t === "op" && ")]}".includes(token.v) && --depth < 0) return null;
    if (depth === 0 && token.t === "op" && token.v === ",") inner.push([]);
    else inner.at(-1)!.push(token);
  }
  if (inner.length < 2 || inner.length > 4) return null;
  return inner.map((part) => {
    const statement = statementOf(part);
    return statement.kind === "expr" ? statement.e : fail();
  });
}

/** Null when it can't be read for certain. */
export function readAnswer(text: string): Answer | null {
  if (text.length > MATH_TEXT_MAX) return null;
  try {
    const list = tokens(text.trim());
    if (list.length === 0) return null;
    const tuple = tupleOf(list);
    if (tuple) return { kind: "tuple", items: tuple };
    const items = split(list).parts.flatMap(signs).map(statementOf);
    if (items.length > ALTERNATIVES_MAX) return null;
    return items.length === 1 ? { kind: "one", s: items[0]! } : { kind: "list", items };
  } catch (error) {
    if (error instanceof Unreadable) return null;
    throw error;
  }
}
