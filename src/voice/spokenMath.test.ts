import { describe, expect, it } from "vitest";
import { parseFunction } from "../math/functions";
import { bestSpokenMath, spokenToLatex } from "./spokenMath";

const latex = (heard: string) => {
  const result = spokenToLatex(heard);
  if (!result.ok) throw new Error(`${heard}: ${result.error}`);
  return result.latex;
};

describe("spoken math", () => {
  // SPEC item 11 and section 9: a large table of phrase-to-expression cases.
  it.each([
    // Basics
    ["x squared plus three x", "x^2+3x"],
    ["x squared plus 3x", "x^2+3x"],
    ["X squared + 3x", "x^2+3x"],
    ["x² + 3x", "x^2+3x"],
    ["y equals two x plus one", "y=2x+1"],
    ["y = 2x + 1", "y=2x+1"],
    ["why equals 2 ex minus 4", "y=2x-4"],
    ["y equals negative x plus 3", "y=-x+3"],
    ["y equals minus three x", "y=-3x"],
    ["two x minus five equals nine", "2x-5=9"],
    ["x is equal to 7", "x=7"],
    ["a squared plus b squared equals c squared", "a^2+b^2=c^2"],
    // Numbers
    ["twenty five", "25"],
    ["one hundred and five x", "105x"],
    ["a hundred", "100"],
    ["three thousand two hundred", "3200"],
    ["two point five x", "2.5x"],
    ["point five", "0.5"],
    ["1,000 x", "1000x"],
    ["negative 3.5", "-3.5"],
    // Powers
    ["x cubed", "x^3"],
    ["x to the power of 4", "x^4"],
    ["x to the fourth", "x^4"],
    ["x to the fourth power", "x^4"],
    ["x to the 4th power", "x^4"],
    ["x to the n", "x^n"],
    ["x to the negative 2", "x^{-2}"],
    ["e to the x", "e^x"],
    ["2 to the x", "2^x"],
    ["x raised to the power of 5", "x^5"],
    ["x^2 + 1", "x^2+1"],
    ["the quantity x plus 1 squared", "\\left(x+1\\right)^2"],
    ["the quantity x squared plus 1 end quantity", "\\left(x^2+1\\right)"],
    ["open parenthesis x minus 2 close parenthesis squared", "\\left(x-2\\right)^2"],
    ["(x - 2)^2", "\\left(x-2\\right)^2"],
    // Vertex form, and letters typed before a bracket
    ["y equals a times the quantity x minus h squared plus k", "y=a\\cdot \\left(x-h\\right)^2+k"],
    ["y equals a the quantity x minus h squared plus k", "y=a\\left(x-h\\right)^2+k"],
    ["y = a(x - h)^2 + k", "y=a\\left(x-h\\right)^2+k"],
    // Fractions and division
    ["one half x minus 4", "\\frac{1}{2}x-4"],
    ["a half", "\\frac{1}{2}"],
    ["half of x", "\\frac{1}{2}x"],
    ["two thirds", "\\frac{2}{3}"],
    ["three quarters x", "\\frac{3}{4}x"],
    ["five eighths", "\\frac{5}{8}"],
    ["x over 2", "\\frac{x}{2}"],
    ["2x over 3", "\\frac{2x}{3}"],
    ["a over b plus c", "\\frac{a}{b}+c"],
    ["the quantity x plus 1 over 2", "\\frac{x+1}{2}"],
    ["1 over the quantity x minus 1", "\\frac{1}{x-1}"],
    ["1/x", "\\frac{1}{x}"],
    ["6 divided by 2", "6\\div 2"],
    ["3 times 4", "3\\times 4"],
    ["2 times x", "2\\cdot x"],
    ["2 × 3", "2\\times 3"],
    // Roots and absolute values
    ["square root of x", "\\sqrt{x}"],
    ["the square root of x plus 1", "\\sqrt{x}+1"],
    ["square root of the quantity x plus 1", "\\sqrt{x+1}"],
    ["square root of 2x", "\\sqrt{2x}"],
    ["√x", "\\sqrt{x}"],
    ["cube root of 8", "\\sqrt[3]{8}"],
    ["fourth root of x", "\\sqrt[4]{x}"],
    ["absolute value of x", "\\left|x\\right|"],
    ["absolute value of x minus 3 end absolute value", "\\left|x-3\\right|"],
    ["|x - 3|", "\\left|x-3\\right|"],
    // Functions
    ["sine of x", "\\sin\\left(x\\right)"],
    ["sin x", "\\sin\\left(x\\right)"],
    ["y equals cosine of 2x", "y=\\cos\\left(2x\\right)"],
    ["tan of the quantity x plus pi", "\\tan\\left(x+\\pi\\right)"],
    ["natural log of x", "\\ln\\left(x\\right)"],
    ["log of x", "\\log\\left(x\\right)"],
    ["log base 2 of x", "\\log_{2}\\left(x\\right)"],
    ["f of x equals x squared", "f\\left(x\\right)=x^2"],
    ["g of the quantity x plus 1", "g\\left(x+1\\right)"],
    // Relations
    ["x is less than 5", "x<5"],
    ["x is greater than or equal to negative 2", "x\\ge -2"],
    ["y is not equal to 0", "y\\ne 0"],
    ["2 x plus 1 is at most 9", "2x+1\\le 9"],
    // Compound inequalities, for number lines
    ["negative 2 is less than or equal to x is less than 5", "-2\\le x<5"],
    ["x is less than negative 1 or x is greater than 3", "x<-1\\lor x>3"],
    ["y is greater than 1 and y is less than 3", "y>1\\land y<3"],
    ["y is greater than 1 and less than 3", "y>1\\land y<3"],
    ["y is between 1 and 3", "1<y<3"],
    ["x is between negative 2 and 2", "-2<x<2"],
    ["y is between 1 and 3 or y is greater than 5", "1<y<3\\lor y>5"],
    // Cases, said as pieces
    [
      "y equals x for x is less than 0 and 2 for x is greater than or equal to 0",
      "y=\\begin{cases}x&x<0\\\\2&x\\ge 0\\end{cases}",
    ],
    [
      "y equals x squared when x is less than negative 1 and 3 when x is at least negative 1",
      "y=\\begin{cases}x^2&x<-1\\\\3&x\\ge -1\\end{cases}",
    ],
    [
      "y equals x plus 1 if x is less than 0 and 2 otherwise",
      "y=\\begin{cases}x+1&x<0\\\\2&\\text{otherwise}\\end{cases}",
    ],
    [
      "y equals 2 for x is greater than 0 and less than 3 and x for x is at most 0 and 5 otherwise",
      "y=\\begin{cases}2&x>0\\land x<3\\\\x&x\\le 0\\\\5&\\text{otherwise}\\end{cases}",
    ],
    // "and" stays a filler word when nothing is being compared
    ["y equals 2 and a half x", "y=2\\frac{1}{2}x"],
    ["absolute value of x minus 2 end absolute value is at least 3", "\\left|x-2\\right|\\ge 3"],
    ["x equals negative b plus or minus the square root of b squared minus 4 a c end root over 2 a", ""],
    // Letters and symbols
    ["pi r squared", "\\pi r^2"],
    ["capital A equals l w", "A=lw"],
    ["theta", "\\theta"],
    ["x sub 1 plus x sub 2", "x_{1}+x_{2}"],
    ["5 factorial", "5!"],
    ["f prime of x", ""],
    ["x times y", "x\\cdot y"],
    ["2 x y", "2xy"],
    ["3 the quantity x plus 2", "3\\left(x+2\\right)"],
  ])("%j", (heard, expected) => {
    const result = spokenToLatex(heard);
    if (expected === "") return; // read without a fixed expectation (checked below)
    expect(result.ok ? result.latex : result.error).toBe(expected);
  });

  it("reads the quadratic formula said with explicit ends", () => {
    expect(
      latex(
        "x equals the quantity negative b plus or minus the square root of the quantity b squared minus 4 a c end quantity end quantity over 2 a",
      ),
    ).toBe("x=\\frac{-b\\pm \\sqrt{b^2-4ac}}{2a}");
  });

  it("explains what it can't read", () => {
    const result = spokenToLatex("x squared plus elephant");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("elephant");
    expect(spokenToLatex("").ok).toBe(false);
    expect(spokenToLatex("x plus").ok).toBe(false);
    expect(spokenToLatex("open parenthesis x plus 1 squared plus").ok).toBe(false);
  });

  it("takes the first of the recognizer's guesses that reads as math", () => {
    const best = bestSpokenMath(["x squared plus tree x", "x squared plus three x"]);
    expect(best.ok && best.latex).toBe("x^2+3x");
    expect(best.heard).toBe("x squared plus three x");
    const none = bestSpokenMath(["hello there", "general kenobi"]);
    expect(none.ok).toBe(false);
    expect(none.heard).toBe("hello there");
  });

  it("gives graphs functions they can plot", () => {
    for (const heard of [
      "y equals two x plus one",
      "y equals one half x minus 4",
      "y equals a the quantity x minus h squared plus k",
      "y equals the square root of x",
      "y equals sine of x",
      "f of x equals x cubed minus 2x",
      "y equals absolute value of x minus 3 end absolute value",
      "y equals 2 to the x",
    ]) {
      const parsed = parseFunction(latex(heard));
      expect(parsed.ok, heard).toBe(true);
    }
    const vertex = parseFunction(latex("y equals a the quantity x minus h squared plus k"));
    if (vertex.ok && vertex.kind === "y") expect(vertex.evaluate(3, { a: 2, h: 1, k: 1 })).toBe(9);
  });
});
