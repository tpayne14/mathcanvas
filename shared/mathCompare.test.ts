import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { compareMath, type Comparison, type CompareOptions } from "./mathCompare";
import { MATH_TEXT_MAX, readAnswer } from "./mathRead";

const any: CompareOptions = { form: "equal", tolerance: 0 };
const exact: CompareOptions = { form: "exact", tolerance: 0 };
const within = (tolerance: number): CompareOptions => ({ form: "equal", tolerance });

/** [given, key, what, options] */
const CASES: [string, string, Comparison, CompareOptions?][] = [
  ["5", "5", "equal"],
  ["5.0", "5", "equal"],
  ["x = 5", "5", "equal"],
  ["x=5", "x = 5", "equal"],
  ["5", "x = 5", "equal"],
  ["5 = x", "x=5", "equal"],
  ["6", "5", "different"],
  ["x = 9", "x = 4", "different"],
  ["\\frac{1}{2}", "0.5", "equal"],
  ["2/4", "1/2", "equal"],
  ["3\\frac{1}{2}", "3.5", "equal"],
  ["3 1/2", "7/2", "equal"],
  ["-3", "−3", "equal"],
  ["50%", "1/2", "equal"],
  ["90°", "90", "equal"],
  ["90^{\\circ}", "90", "equal"],
  ["\\sin(30^{\\circ})", "0.5", "equal"],
  ["\\sqrt{8}", "2\\sqrt{2}", "equal"],
  ["2\\pi", "6.283185307179586", "equal"],
  ["3.14", "\\pi", "different"],
  ["3.14", "\\pi", "equal", within(0.01)],
  ["0.33", "1/3", "different"],
  ["0.33", "1/3", "equal", within(0.01)],
  ["0.3333333", "1/3", "unsure"],
  ["2x+6", "2(x+3)", "equal"],
  ["2\\left(x+3\\right)", "2x+6", "equal"],
  ["2x+3", "2(x+3)", "different"],
  ["(x+1)(x-1)", "x^2-1", "equal"],
  ["x^{2}+2x+1", "(x+1)^2", "equal"],
  ["\\sqrt{x^2}", "x", "different"],
  ["\\left|x\\right|", "\\sqrt{x^2}", "equal"],
  ["y = 2x + 1", "2x - y + 1 = 0", "equal"],
  ["2y = 4x+2", "y=2x+1", "equal"],
  ["y = 2x + 3", "y=2x+1", "different"],
  ["x = 4", "2x + 5 = 13", "equal"],
  ["2x = 8", "2x + 5 = 13", "equal"],
  ["2x = 18", "2x + 5 = 13", "different"],
  ["x = 400", "x^2 = 160000", "different"],
  ["(x-2)^2 = 0", "x = 2", "unsure"],
  ["x = 2 or x = -2", "x = -2 or x = 2", "equal"],
  ["x=\\pm 2", "x = 2 or x = -2", "equal"],
  ["2, -2", "x = \\pm 2", "equal"],
  ["2", "x = \\pm 2", "different"],
  ["x = \\pm 2", "x^2 = 4", "unsure"],
  ["x > 3", "x > 3", "equal"],
  ["3 < x", "x > 3", "equal"],
  ["2x > 6", "x > 3", "equal"],
  ["-x < -3", "x > 3", "equal"],
  ["x \\ge 3", "x > 3", "different"],
  ["x < 3", "x > 3", "different"],
  ["x > 4", "x > 3", "different"],
  ["x = 3", "x > 3", "different"],
  ["(3, 4)", "(3,4)", "equal"],
  ["(4, 3)", "(3,4)", "different"],
  ["(3, 4)", "3", "unsure"],
  // Can't tell: never "wrong".
  ["five", "5", "unsure"],
  ["5 cm", "5", "unsure"],
  ["12cm", "12", "unsure"],
  ["2y", "2x", "unsure"],
  ["1,000", "1000", "unsure"],
  ["2 3", "23", "unsure"],
  ["", "5", "unsure"],
  ["x = ", "5", "unsure"],
  ["\\int x", "5", "unsure"],
  ["1/0", "5", "unsure"],
  ["5!", "120", "unsure"],
  // The form asked for.
  ["(x+2)(x+1)", "(x+1)(x+2)", "equal", exact],
  ["x^2+3x+2", "(x+1)(x+2)", "form", exact],
  ["2/4", "1/2", "form", exact],
  ["0.5", "1/2", "form", exact],
  ["x = 5", "5", "equal", exact],
  ["3.141", "3.14", "equal", { form: "exact", tolerance: 0.01 }],
  ["3+x", "x+3", "equal", exact],
  ["x+4", "x+3", "different", exact],
  ["y = 1 + 2x", "y = 2x + 1", "equal", exact],
  ["2y = 4x + 2", "y = 2x + 1", "form", exact],
];

describe("comparing answers", () => {
  it.each(CASES)("%s against %s is %s", (given, key, want, options = any) => {
    expect(compareMath(given, key, options)).toBe(want);
  });

  const letter = fc.constantFrom("x", "y");
  const small = fc.integer({ min: -9, max: 9 });
  const linear = fc.tuple(small, letter, small).map(([a, v, b]) => ({ a, v, b }));
  const n = (v: number) => (v < 0 ? `(${v})` : String(v));

  it("counts every way of writing the same line as equal, and another line as not", () => {
    fc.assert(
      fc.property(linear, fc.integer({ min: 2, max: 7 }), fc.integer({ min: 1, max: 5 }), ({ a, v, b }, k, off) => {
        const key = `${n(a)}${v}+${n(b)}`;
        for (const same of [
          `${n(b)}+${n(a)}*${v}`,
          `(${n(a * k)}${v}+${n(b * k)})/${k}`,
          `\\frac{${k * a}${v}}{${k}}+${n(b)}`,
        ]) {
          expect(compareMath(same, key, any)).toBe("equal");
        }
        expect(compareMath(`${key}+${off}`, key, any)).toBe("different");
      }),
      { numRuns: 150 },
    );
  });

  it("counts an equation moved about as equal, and one with another solution as not", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 9 }),
        small,
        fc.integer({ min: -40, max: 40 }),
        fc.integer({ min: 1, max: 30 }),
        (a, b, x, off) => {
          const c = a * x + b;
          const key = `${a}x+${n(b)}=${n(c)}`;
          for (const same of [`x=${x}`, `${a}x=${c - b}`, `${n(c)}=${a}x+${n(b)}`, `${a}x+${n(b - c)}=0`]) {
            expect(compareMath(same, key, any)).toBe("equal");
          }
          expect(compareMath(`x=${x + off}`, key, any)).toBe("different");
          expect(compareMath(`x>${x}`, key, any)).toBe("different");
        },
      ),
      { numRuns: 120 },
    );
  });

  it("reads or refuses any input, quickly, and never throws", () => {
    const piece = fc.constantFrom(
      ..."xyz0123456789+-*/^=<>()[]{}|,._ !%°±√π\\".split(""),
      "\\frac",
      "\\sqrt",
      "sin",
      "log",
      " or ",
      "\\left",
      "\\pm",
      "<=",
    );
    fc.assert(
      fc.property(
        fc.oneof(
          fc.string({ maxLength: 600, unit: "binary" }),
          fc.array(piece, { maxLength: 250 }).map((a) => a.join("")),
        ),
        (text) => {
          const started = performance.now();
          const result = compareMath(text, "2x+1", any);
          compareMath("x=5", text, any);
          expect(["equal", "different", "unsure", "form"]).toContain(result);
          expect(performance.now() - started).toBeLessThan(2_000);
        },
      ),
      { numRuns: 1500 },
    );
  });

  it("is bounded for input made to be hard", () => {
    const fill = (part: string, end = "") => part.repeat(Math.floor((MATH_TEXT_MAX - end.length) / part.length)) + end;
    const hard = [
      fill("("),
      fill("-", "x"),
      fill("\\sqrt", "x"),
      fill("x^", "2"),
      fill("x+", "1=0"),
      fill("x*", "x>0"),
      fill("\\pm", "1"),
      fill("1,"),
      fill("|x|"),
      fill("sin x^x+", "1=y+z+a+b+c"),
      `${"(x+y+z)".repeat(60)}=w`,
      "1".repeat(100_000),
    ];
    for (const text of hard) {
      const started = performance.now();
      compareMath(text, "x+y+z=w", any);
      compareMath(text, text, exact);
      expect(performance.now() - started, text.slice(0, 40)).toBeLessThan(2_000);
    }
    expect(readAnswer("1".repeat(100_000))).toBeNull();
  });
});
