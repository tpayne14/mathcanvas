/**
 * The calculator on the board is typed in a math field (like an equation), but it keeps its line as plain text,
 * the same text its keys, its details field and voice write and `src/math/calculate.ts` reads. These two functions
 * go between the field's LaTeX and that text.
 */

const FUNCTION_NAMES: Record<string, string> = {
  sin: "sin",
  cos: "cos",
  tan: "tan",
  arcsin: "asin",
  arccos: "acos",
  arctan: "atan",
  ln: "ln",
  log: "log",
};

/** The text of a `{…}` group starting at `i` (which must be "{"), and where it ends. */
function group(s: string, i: number): { body: string; end: number } {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === "{") depth++;
    else if (s[j] === "}" && --depth === 0) return { body: s.slice(i + 1, j), end: j + 1 };
  }
  return { body: s.slice(i + 1), end: s.length };
}

/** The argument of a command: a `{group}`, or the single character after it. */
function argument(s: string, i: number): { body: string; end: number } {
  while (s[i] === " ") i++;
  if (s[i] === "{") return group(s, i);
  if (s[i] === "\\") {
    const m = /^\\[a-zA-Z]+/.exec(s.slice(i));
    if (m) return { body: m[0], end: i + m[0].length };
  }
  return { body: s.slice(i, i + 1), end: i + 1 };
}

/** What a math field holds ("\frac{1}{2}+\sqrt{9}") as the calculator's text ("(1)÷(2)+√(9)"). */
export function latexToCalculatorText(latex: string): string {
  let out = "";
  let barOpen = false;
  let i = 0;
  while (i < latex.length) {
    const c = latex[i]!;
    if (c === "\\") {
      const m = /^\\([a-zA-Z]+|.)/.exec(latex.slice(i))!;
      const name = m[1]!;
      i += m[0].length;
      if (name === "frac" || name === "dfrac" || name === "tfrac") {
        const a = argument(latex, i);
        const b = argument(latex, a.end);
        i = b.end;
        out += `(${latexToCalculatorText(a.body)})÷(${latexToCalculatorText(b.body)})`;
      } else if (name === "sqrt") {
        let index = "";
        if (latex[i] === "[") {
          const close = latex.indexOf("]", i);
          index = latex.slice(i + 1, close < 0 ? latex.length : close);
          i = close < 0 ? latex.length : close + 1;
        }
        const a = argument(latex, i);
        i = a.end;
        const inner = latexToCalculatorText(a.body);
        out += index ? `(${inner})^(1÷(${latexToCalculatorText(index)}))` : `√(${inner})`;
      } else if (name === "cdot" || name === "times") out += "×";
      else if (name === "div") out += "÷";
      else if (name === "pi") out += "π";
      else if (name === "left" || name === "right" || name === "," || name === ";" || name === ":" || name === "!") {
        // Only sizing and spacing: the delimiter after it is handled next.
      } else if (name === "operatorname" || name === "mathrm" || name === "text" || name === "mathit") {
        const a = argument(latex, i);
        i = a.end;
        out += a.body.trim().toLowerCase() === "ans" ? "Ans" : a.body.trim();
      } else if (FUNCTION_NAMES[name]) out += FUNCTION_NAMES[name];
      else if (name === "%") out += "%";
    } else if (c === "^") {
      const a = argument(latex, i + 1);
      i = a.end;
      const inner = latexToCalculatorText(a.body);
      out += /^[\w.]+$/.test(inner) ? `^${inner}` : `^(${inner})`;
    } else if (c === "_") {
      i = argument(latex, i + 1).end;
    } else if (c === "|") {
      out += barOpen ? ")" : "abs(";
      barOpen = !barOpen;
      i++;
    } else if (c === "{" || c === "}" || c === " ") {
      i++;
    } else {
      out += c === "-" ? "−" : c === "*" ? "×" : c === "/" ? "÷" : c;
      i++;
    }
  }
  return out;
}

/** The calculator's text ("2π(3+4)") as LaTeX for the math field. */
export function calculatorTextToLatex(text: string): string {
  let out = "";
  let i = 0;
  const closing = (from: number): number => {
    let depth = 0;
    for (let j = from; j < text.length; j++) {
      if (text[j] === "(") depth++;
      else if (text[j] === ")" && --depth === 0) return j;
    }
    return text.length;
  };
  while (i < text.length) {
    const rest = text.slice(i);
    let m: RegExpExecArray | null;
    if (rest.startsWith("√(")) {
      const end = closing(i + 1);
      out += `\\sqrt{${calculatorTextToLatex(text.slice(i + 2, end))}}`;
      i = end + 1;
    } else if (rest.startsWith("^(")) {
      const end = closing(i + 1);
      out += `^{${calculatorTextToLatex(text.slice(i + 2, end))}}`;
      i = end + 1;
    } else if ((m = /^\^(\d+\.?\d*)/.exec(rest))) {
      out += `^{${m[1]}}`;
      i += m[0].length;
    } else if ((m = /^abs\(/.exec(rest))) {
      const end = closing(i + 3);
      out += `\\left|${calculatorTextToLatex(text.slice(i + 4, end))}\\right|`;
      i = end + 1;
    } else if ((m = /^(asin|acos|atan|sin|cos|tan|ln|log)/.exec(rest))) {
      const word = m[1]!;
      out += `\\${word.length === 4 && word[0] === "a" ? `arc${word.slice(1)}` : word}`;
      i += word.length;
    } else if (rest.startsWith("Ans")) {
      out += "\\mathrm{Ans}";
      i += 3;
    } else {
      const c = text[i]!;
      out +=
        c === "×" ? "\\times " : c === "÷" ? "\\div " : c === "π" ? "\\pi " : c === "−" ? "-" : c === "%" ? "\\%" : c;
      i++;
    }
  }
  return out;
}
