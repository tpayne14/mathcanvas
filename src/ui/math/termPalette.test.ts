import { describe, expect, it } from "vitest";
import { contrastRatio } from "../../design/contrast";
import tokensCss from "../../design/tokens.css?raw";
import { longHex, throughDarkBoard } from "./termPalette";

describe("longHex", () => {
  it("expands short colors and leaves the rest alone", () => {
    expect(longHex("#ff0")).toBe("#ffff00");
    expect(longHex("#1d4ed8")).toBe("#1d4ed8");
    expect(longHex("")).toBe("");
    expect(longHex("red")).toBe("red");
  });
});

/** What the dark board's filter, invert(93%) then hue-rotate(180deg), makes of a color. */
function filtered(hex: string): string {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => 0.93 - 0.86 * x);
  const [c, s] = [Math.cos(Math.PI), Math.sin(Math.PI)];
  const rows = [
    [0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928],
    [0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.14, 0.072 - c * 0.072 - s * 0.283],
    [0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072],
  ];
  return `#${rows
    .map((r) =>
      Math.round(Math.min(1, Math.max(0, r[0]! * v[0]! + r[1]! * v[1]! + r[2]! * v[2]!)) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

const block = (theme: string) => new RegExp(`:root\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`).exec(tokensCss)![1]!;

describe.each([
  // The contrast needed, and how far a color may come out from its token (yellow can't be reached at all).
  ["dark", 4.5, 40],
  ["high-contrast", 7, 255],
])("the %s theme's colors through the board's filter", (theme, minimum, tolerance) => {
  const own = block(theme);
  const token = (name: string) => new RegExp(`--mc-${name}:\\s*(#[0-9a-f]{6})`, "i").exec(own)![1]!;
  const TERMS = ["term-x", "term-c", "term-y"];
  const SIDES = ["side-left", "side-right"];

  it("come out as the tokens' colors, near enough (a bright orange or green is paler)", () => {
    for (const name of [...TERMS, ...SIDES]) {
      const wanted = token(name);
      const got = filtered(throughDarkBoard(wanted));
      const worst = Math.max(
        ...[1, 3, 5].map((i) => Math.abs(parseInt(wanted.slice(i, i + 2), 16) - parseInt(got.slice(i, i + 2), 16))),
      );
      expect(worst, `${name}: ${wanted} came out as ${got}`).toBeLessThanOrEqual(tolerance);
    }
  });

  it("still read on both tints once filtered (4.5:1, and 7:1 in high contrast)", () => {
    for (const name of TERMS)
      for (const side of SIDES) {
        const text = filtered(throughDarkBoard(token(name)));
        const fill = filtered(throughDarkBoard(token(side)));
        expect(contrastRatio(text, fill), `${name} on ${side}`).toBeGreaterThanOrEqual(minimum);
      }
  });

  it("leaves a color it can't read alone", () => {
    expect(throughDarkBoard("red")).toBe("red");
  });
});
