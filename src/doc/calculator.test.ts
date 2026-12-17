import { describe, expect, it } from "vitest";
import { calculatorSize, describeCalculator, lastAnswer, previewOf, speakLine } from "./calculator";
import { createCalculator } from "./factories";
import { displayName } from "./naming";
import { describe as describeOne } from "./describe";
import { patchable } from "./commands";
import { DocumentFormatError, validateObject } from "./validate";
import { fromYDoc, toYDoc } from "./ydoc";
import { emptyDocument } from "./types";

const calc = (extra = {}) => createCalculator({ id: "c", position: { x: 10, y: 20 }, ...extra });

describe("the calculator object", () => {
  it("starts empty, in degrees", () => {
    const c = calc();
    expect(c).toMatchObject({ type: "calculator", angle: "degrees", lines: [], input: "" });
    expect(displayName(c)).toBe("Calculator");
    expect(calculatorSize(28).width).toBeGreaterThan(calculatorSize(28).height);
  });

  it("is read aloud with its last line and what is being typed", () => {
    expect(describeCalculator(calc())).toBe("Calculator, no lines yet, in degrees");
    const c = calc({ lines: [{ expr: "3×4", result: "12" }], input: "2+", angle: "radians" });
    expect(describeCalculator(c)).toBe("Calculator, 1 line, last: 3 times 4 equals 12, typing: 2 plus, in radians");
    expect(speakLine({ expr: "5-8", result: "-3" })).toBe("5 minus 8 equals negative 3");
    expect(describeOne(c)).toContain("Calculator, 1 line");
  });

  it("gives the last result back as a number, for Ans", () => {
    expect(lastAnswer(calc())).toBe(0);
    expect(lastAnswer(calc({ lines: [{ expr: "1/4", result: "0.25" }] }))).toBe(0.25);
    expect(lastAnswer(calc({ lines: [{ expr: "10^12", result: "1e12" }] }))).toBe(1e12);
  });

  it("is saved, merged and read back whole", () => {
    const c = calc({ lines: [{ expr: "2π", result: "6.283185307" }], input: "sin 30", angle: "radians" });
    expect(validateObject(JSON.parse(JSON.stringify(c)), "c")).toEqual(c);
    const doc = { ...emptyDocument(), objects: { c }, order: ["c"] };
    expect(fromYDoc(toYDoc(doc)).objects["c"]).toEqual(c);
  });

  it("refuses a damaged one", () => {
    const c = calc();
    expect(() => validateObject({ ...c, angle: "grads" }, "c")).toThrow(DocumentFormatError);
    expect(() => validateObject({ ...c, lines: [{ expr: 3, result: "1" }] }, "c")).toThrow(DocumentFormatError);
    expect(() => validateObject({ ...c, lines: "no" }, "c")).toThrow(DocumentFormatError);
    expect(() => validateObject({ ...c, unit: -1 }, "c")).toThrow(DocumentFormatError);
    const many = Array.from({ length: 31 }, () => ({ expr: "1", result: "1" }));
    expect(() => validateObject({ ...c, lines: many }, "c")).toThrow(DocumentFormatError);
  });

  it("keeps an over-long line short, and allows only its own fields to change", () => {
    expect(validateObject({ ...calc(), input: "1".repeat(500) }, "c")).toMatchObject({ input: "1".repeat(200) });
    for (const key of ["lines", "input", "angle", "unit", "position"]) expect(patchable("calculator", key)).toBe(true);
    expect(patchable("calculator", "a")).toBe(false);
  });
});

describe("previewOf", () => {
  it("shows the answer as a sum is typed, and nothing while it is half written", () => {
    const calc = { angle: "degrees", lines: [] } as const;
    expect(previewOf(calc, "2+3×4")).toBe("= 14");
    expect(previewOf(calc, "(1+2")).toBe("= 3");
    expect(previewOf(calc, "2+")).toBe("");
    expect(previewOf(calc, "")).toBe("");
    expect(previewOf(calc, "0−5")).toBe("= −5");
  });
});
