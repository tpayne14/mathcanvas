import { describe, expect, it } from "vitest";
import { calculate } from "../math/calculate";
import { calculatorTextToLatex, latexToCalculatorText } from "./calculatorLatex";

const worked = (latex: string) => {
  const r = calculate(latexToCalculatorText(latex));
  return r.ok ? r.value : r.error;
};

describe("the calculator's math field and its text", () => {
  it("reads what a math field holds as a sum", () => {
    expect(worked("2+3\\cdot4")).toBe(14);
    expect(worked("2+3*4")).toBe(14);
    expect(worked("\\frac{1}{2}+\\frac{3}{4}")).toBe(1.25);
    expect(worked("\\sqrt{16}+2^{3}")).toBe(12);
    expect(worked("2^{1+1}")).toBe(4);
    expect(worked("\\left(1+2\\right)\\times 3")).toBe(9);
    expect(worked("2\\pi")).toBeCloseTo(6.283185307);
    expect(worked("\\sin\\left(30\\right)")).toBeCloseTo(0.5);
    expect(worked("|{-3}|")).toBe(3);
    expect(worked("\\sqrt[3]{27}")).toBeCloseTo(3);
  });

  it("writes the calculator's text as LaTeX the field reads back to the same text", () => {
    for (const text of [
      "2+3×4",
      "2π(3+4)",
      "√(16)+2^3",
      "sin(30)+cos(60)",
      "2^(1+1)",
      "5÷2",
      "3−1",
      "abs(−3)",
      "Ans+1",
    ]) {
      expect(latexToCalculatorText(calculatorTextToLatex(text))).toBe(text);
    }
  });
});
