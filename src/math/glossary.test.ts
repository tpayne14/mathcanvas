import { convertLatexToMathMl } from "mathlive";
import { describe, expect, it } from "vitest";
import { GLOSSARY, glossaryEntry, glossaryWordsIn, glossaryWordsOf } from "./glossary";
import { speakLatex } from "./speech";

const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).filter(Boolean);
const words = (text: string) => text.split(/\s+/).filter(Boolean);

describe("the glossary", () => {
  it("has about twenty words, each once, with every word of the plan", () => {
    expect(GLOSSARY.length).toBe(20);
    const names = GLOSSARY.map((e) => e.word);
    expect(new Set(names).size).toBe(names.length);
    for (const w of [
      "term",
      "coefficient",
      "constant",
      "variable",
      "like terms",
      "expression",
      "equation",
      "inequality",
      "solution",
      "slope",
      "y-intercept",
      "x-intercept",
      "parabola",
      "vertex",
      "root",
      "function",
      "domain",
      "range",
      "system of equations",
      "factor",
    ]) {
      expect(names).toContain(w);
    }
  });

  it("says each word in plain, short sentences, in at most two of them", () => {
    for (const e of GLOSSARY) {
      const s = sentences(e.definition);
      expect(s.length, e.word).toBeLessThanOrEqual(2);
      expect(words(e.definition).length, e.word).toBeLessThanOrEqual(26);
      for (const one of s) expect(words(one).length, `${e.word}: ${one}`).toBeLessThanOrEqual(16);
    }
  });

  it("gives each an example that typesets and reads aloud, and a picture described in words", () => {
    for (const e of GLOSSARY) {
      expect(e.example.says.length, e.word).toBeGreaterThan(10);
      expect(speakLatex(e.example.latex), e.word).not.toBe("");
      expect(convertLatexToMathMl(e.example.latex), e.word).not.toMatch(/merror|\\\\/);
      expect(e.pictureText.length, e.word).toBeGreaterThan(20);
    }
  });

  it("finds a word as it is typed or said: plurals, a hyphen or a space, 'the', and other names", () => {
    expect(glossaryEntry("Coefficients")?.word).toBe("coefficient");
    expect(glossaryEntry("a coefficient")?.word).toBe("coefficient");
    expect(glossaryEntry("like term")?.word).toBe("like terms");
    expect(glossaryEntry("y intercept")?.word).toBe("y-intercept");
    expect(glossaryEntry("the steepness")?.word).toBe("slope");
    expect(glossaryEntry("systems of equations")?.word).toBe("system of equations");
    expect(glossaryEntry("class")).toBeUndefined();
    expect(glossaryEntry("  ")).toBeUndefined();
  });

  it("cuts a sentence where it says a word, with plurals, and leaves 'square root' alone", () => {
    const pieces = glossaryWordsIn("Divide both sides by the coefficient, then check the roots of the equation.");
    expect(pieces.filter((p) => p.word).map((p) => [p.text, p.word])).toEqual([
      ["coefficient", "coefficient"],
      ["roots", "root"],
      ["equation", "equation"],
    ]);
    expect(pieces.map((p) => p.text).join("")).toBe(
      "Divide both sides by the coefficient, then check the roots of the equation.",
    );
    expect(glossaryWordsIn("Take the square root of both sides.").some((p) => p.word)).toBe(false);
    expect(glossaryWordsIn("Combine like terms first.").find((p) => p.word)?.word).toBe("like terms");
    expect(glossaryWordsIn("Nothing special here.")).toEqual([{ text: "Nothing special here." }]);
  });

  it("names the words that describe a formula", () => {
    // 3 and 7 are both constants, so they are like terms.
    expect(glossaryWordsOf("2x+3=7")).toEqual([
      "equation",
      "variable",
      "coefficient",
      "constant",
      "term",
      "like terms",
    ]);
    expect(glossaryWordsOf("3x+2x+5")).toEqual([
      "expression",
      "variable",
      "coefficient",
      "constant",
      "term",
      "like terms",
    ]);
    expect(glossaryWordsOf("x>1")).toEqual(["inequality", "variable", "constant", "term"]);
    expect(glossaryWordsOf("")).toEqual([]);
  });
});
