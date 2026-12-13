import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { safeMarkup } from "../ui/math/equationMarkup";
import { colorTerms, likeTermGroups, termKind, type TermPalette } from "./colorTerms";
import { joinRows } from "./systemRows";

// MathLive's element class isn't defined under jsdom; static markup doesn't need it.
vi.mock("./mathlive-setup", () => ({}));

const P: TermPalette = { kinds: ["#111111", "#222222", "#333333"], left: "#aaaaaa", right: "#bbbbbb" };

/** The colored formula with every color, line and tint taken back off. */
function plain(latex: string): string {
  let text = latex;
  for (let i = 0; i < 20; i++) {
    text = text
      .replace(/\\textcolor\{#[0-9a-f]{6}\}\{((?:[^{}]|\{[^{}]*\})*)\}/g, "$1")
      .replace(/\\bbox\[#[0-9a-f]{6},0\.1em\]\{((?:[^{}]|\{[^{}]*\})*)\}/g, "$1")
      .replace(/\\(?:underline|overline)\{((?:[^{}]|\{[^{}]*\})*)\}/g, "$1");
  }
  return text;
}

describe("termKind", () => {
  it("is the letters and powers, so like terms match", () => {
    expect(termKind("3x")).toBe("x");
    expect(termKind("5x")).toBe("x");
    expect(termKind("x^2")).toBe("x^2");
    expect(termKind("x^{2}")).toBe("x^2");
    expect(termKind("2xy")).toBe("x y");
    expect(termKind("yx")).toBe("x y");
    expect(termKind("7")).toBe("");
    expect(termKind("\\pi")).toBe("");
    expect(termKind("\\frac{x}{2}")).toBe("x");
  });
});

describe("colorTerms", () => {
  it("colors, lines and tints 2x + 3 = 7 and leaves the signs and relation alone", () => {
    expect(colorTerms("2x+3=7", P)).toBe(
      "\\bbox[#aaaaaa,0.1em]{\\textcolor{#111111}{\\underline{2x}}+\\textcolor{#222222}{\\overline{3}}}=\\bbox[#bbbbbb,0.1em]{\\textcolor{#222222}{\\overline{7}}}",
    );
  });
  it("gives like terms on both sides the same look, and a third kind both lines", () => {
    const out = colorTerms("3x+2=x^2-5x", P);
    expect(out.match(/\\textcolor\{#111111\}/g)).toHaveLength(2); // 3x and -5x; x^2 is another kind
    expect(out).toContain("\\textcolor{#333333}{\\overline{\\underline{x^2}}}");
  });
  it("keeps a leading minus, spaces and a minus between terms outside the colored part", () => {
    expect(colorTerms("-3x - 4", P)).toBe(
      "-\\textcolor{#111111}{\\underline{3x}} - \\textcolor{#222222}{\\overline{4}}",
    );
  });
  it("does not split inside parentheses, braces or \\left…\\right, or after ^ and \\cdot", () => {
    expect(likeTermGroups("2(x+1)+3(x+2)")).toEqual([["2(x+1)", "3(x+2)"]]);
    expect(colorTerms("\\frac{a+b}{2}", P)).toBe("\\textcolor{#111111}{\\underline{\\frac{a+b}{2}}}");
    expect(likeTermGroups("\\left|x+1\\right|+\\left|x+2\\right|")).toEqual([
      ["\\left|x+1\\right|", "\\left|x+2\\right|"],
    ]);
    expect(colorTerms("2\\cdot-3", P)).toBe("\\textcolor{#111111}{\\underline{2\\cdot-3}}");
  });
  it("handles inequalities and a lone expression (no tint)", () => {
    expect(colorTerms("x\\ge3", P)).toBe(
      "\\bbox[#aaaaaa,0.1em]{\\textcolor{#111111}{\\underline{x}}}\\ge\\bbox[#bbbbbb,0.1em]{\\textcolor{#222222}{\\overline{3}}}",
    );
    expect(colorTerms("2x+1", P)).toBe("\\textcolor{#111111}{\\underline{2x}}+\\textcolor{#222222}{\\overline{1}}");
  });
  it("leaves terms past the third kind plain", () => {
    const out = colorTerms("x+y+z+w+1", P);
    expect(out).toContain("\\textcolor{#333333}");
    expect(out).toMatch(/\+w\+1$/);
  });
  it("colors a system's rows with one set of kinds", () => {
    const out = colorTerms(joinRows(["y=2x+1", "x+y=7"]), P);
    expect(out.startsWith("\\begin{cases}")).toBe(true);
    expect(plain(out)).toBe("\\begin{cases}y=2x+1\\\\x+y=7\\end{cases}");
    expect(out).toContain("\\textcolor{#111111}{\\underline{y}}");
  });
  it("comes back unchanged for what it can't read, an empty formula, or a bad palette", () => {
    for (const bad of [
      "",
      "  ",
      "\\frac{1",
      "}x{",
      "\\begin{matrix}1&2\\end{matrix}",
      "\\text{hello}+1",
      "\\placeholder{}+1",
    ])
      expect(colorTerms(bad, P)).toBe(bad);
    expect(colorTerms("x+1", { ...P, left: "red" })).toBe("x+1");
  });
  it("says which terms are alike", () => {
    expect(likeTermGroups("3x+5-x+2")).toEqual([
      ["3x", "-x"],
      ["5", "2"],
    ]);
    expect(likeTermGroups("x+y")).toEqual([]);
  });
  it("never throws, and with the colors taken off is the formula it was given", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z0-9+\-=<>^{}() ]{0,30}$/), (text) => {
        const out = colorTerms(text, P);
        expect(typeof out).toBe("string");
        if (out !== text) expect(plain(out).replace(/\s/g, "")).toBe(text.replace(/\s/g, ""));
      }),
      { numRuns: 500 },
    );
  });
});

describe("colored terms through the equation sanitizer", () => {
  it("keep their colors, lines and tints, and nothing else comes in", () => {
    const html = safeMarkup(colorTerms("2x+3=7", P));
    expect(html).toContain("color:#111111");
    expect(html).toContain("color:#222222");
    expect(html).toContain("underline-line");
    expect(html).toContain("overline-line");
    expect(html).toContain("background-color:#aaaaaa");
    expect(html).toContain("background-color:#bbbbbb");
    expect(html).not.toMatch(/<(script|img|a|iframe)\b|on\w+=|javascript:/i);
  });
});
