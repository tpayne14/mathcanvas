import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { calculate, formatResult, speakExpression, speakResult, type Angle } from "./calculate";

const val = (text: string, angle: Angle = "degrees", ans = 0) => {
  const r = calculate(text, { angle, ans });
  if (!r.ok) throw new Error(`${text}: ${r.error}`);
  return formatResult(r.value);
};
const err = (text: string) => {
  const r = calculate(text);
  return r.ok ? undefined : r.error;
};

describe("the calculator's evaluator", () => {
  it("does the four operations in the right order", () => {
    expect(val("2+3*4")).toBe("14");
    expect(val("(2+3)*4")).toBe("20");
    expect(val("10-4-3")).toBe("3");
    expect(val("2×3÷4")).toBe("1.5");
    expect(val("8/2/2")).toBe("2");
  });

  it("has no floating-point tails", () => {
    expect(val("0.1+0.2")).toBe("0.3");
    expect(val("1/3")).toBe("0.3333333333");
    expect(val("sin 30")).toBe("0.5");
    expect(val("cos 90")).toBe("0");
  });

  it("takes powers to the right and a leading minus after them", () => {
    expect(val("2^3^2")).toBe("512");
    expect(val("-2^2")).toBe("-4");
    expect(val("(-2)^2")).toBe("4");
    expect(val("2^-1")).toBe("0.5");
  });

  it("multiplies by putting things together", () => {
    expect(val("2π")).toBe("6.283185307");
    expect(val("3(4+1)")).toBe("15");
    expect(val("2sin 30")).toBe("1");
    expect(val("(1+1)(2+2)")).toBe("8");
  });

  it("has roots, logs, absolute value, factorials and percents", () => {
    expect(val("√16")).toBe("4");
    expect(val("sqrt(2)")).toBe("1.414213562");
    expect(val("log 1000")).toBe("3");
    expect(val("ln e")).toBe("1");
    expect(val("abs(-7)")).toBe("7");
    expect(val("5!")).toBe("120");
    expect(val("50%")).toBe("0.5");
    expect(val("200*15%")).toBe("30");
  });

  it("works in degrees or radians", () => {
    expect(val("sin(π/2)", "radians")).toBe("1");
    expect(val("sin 90", "degrees")).toBe("1");
    expect(val("asin 1", "degrees")).toBe("90");
    expect(val("atan 1", "degrees")).toBe("45");
    expect(val("acos 0", "radians")).toBe("1.570796327");
  });

  it("remembers the last answer", () => {
    expect(val("ans*2", "degrees", 21)).toBe("42");
    expect(val("Ans+1", "degrees", 0.5)).toBe("1.5");
  });

  it("says what is wrong in plain words", () => {
    expect(err("1/0")).toBe("Can't divide by zero");
    expect(err("(1+2")).toMatch(/no closing one/);
    expect(err("1+2)")).toMatch(/closing parenthesis/);
    expect(err("√-4")).toMatch(/square root of a negative/);
    expect(err("ln 0")).toMatch(/above 0/);
    expect(err("asin 2")).toMatch(/−1 to 1/);
    expect(err("tan 90")).toMatch(/isn't defined/);
    expect(err("2.5!")).toMatch(/whole number/);
    expect(err("200!")).toMatch(/too big/);
    expect(err("")).toMatch(/Type something/);
    expect(err("3+")).toMatch(/too soon/);
    expect(err("*3")).toMatch(/needs a number/);
    expect(err("2 x")).toMatch(/don't know/);
    expect(err("2 $ 3")).toMatch(/don't know/);
    expect(err("10^400")).toMatch(/too big/);
    expect(err("x".repeat(300))).toMatch(/too long/);
  });

  it("formats big and small results", () => {
    expect(formatResult(1.5e12)).toBe("1.5e12");
    expect(formatResult(0.0000001234)).toBe("1.234e-7");
    expect(formatResult(-2500)).toBe("-2500");
    expect(formatResult(123456789012)).toBe("1.23456789e11");
    expect(formatResult(-0)).toBe("0");
  });

  it("says results and lines in words", () => {
    expect(speakResult("-3")).toBe("negative 3");
    expect(speakResult("1.5e12")).toBe("1.5 times 10 to the 12");
    expect(speakResult("1.234e-7")).toBe("1.234 times 10 to the negative 7");
    expect(speakExpression("3×(4+1)")).toBe("3 times (4 plus 1)");
    expect(speakExpression("2^3/4-1")).toBe("2 to the power of 3 divided by 4 minus 1");
  });

  it("never throws, whatever the text", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 60 }), fc.constantFrom<Angle>("degrees", "radians"), (text, angle) => {
        const r = calculate(text, { angle });
        expect(typeof r.ok).toBe("boolean");
        if (r.ok) expect(Number.isFinite(r.value)).toBe(true);
      }),
      { numRuns: 500 },
    );
    fc.assert(
      fc.property(fc.stringMatching(/^[0-9+\-*/^()!%πe .√]{0,40}$/), (text) => {
        expect(() => calculate(text)).not.toThrow();
      }),
      { numRuns: 500 },
    );
  });
});
