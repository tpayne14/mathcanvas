import { STICKER_COLORS } from "../doc/stickers";
import { describe, expect, it } from "vitest";
import classesHtml from "../../docs/prototype/classes-prototype.html?raw";
import prototypeHtml from "../../docs/prototype/ui-prototype.html?raw";
import { NOTE_COLOR_INFO } from "../doc/palette";
import { NOTE_COLORS } from "../doc/types";
import { contrastRatio, parseHex } from "./contrast";
import tokensCss from "./tokens.css?raw";

/** Each rule's custom properties, by its selector. Comments are dropped; nested rules (@media) are read flat. */
function customProperties(css: string): Map<string, Map<string, string>> {
  const rules = new Map<string, Map<string, string>>();
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, selector, body] of plain.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
    const props = new Map<string, string>();
    for (const [, name, value] of (body ?? "").matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
      props.set(name!, value!.trim());
    }
    rules.set(selector!.trim(), props);
  }
  return rules;
}

const rules = customProperties(tokensCss);
const light = rules.get(":root")!;
const THEMES = {
  light,
  // Each theme overrides the light values, so anything it leaves out stays as in light.
  dark: new Map([...light, ...rules.get(':root[data-theme="dark"]')!]),
  "high-contrast": new Map([...light, ...rules.get(':root[data-theme="high-contrast"]')!]),
};
type Theme = keyof typeof THEMES;

const color = (theme: Theme, name: string): string => {
  const value = THEMES[theme].get(`--mc-${name}`);
  if (!value || !parseHex(value)) throw new Error(`--mc-${name} isn't a hex color in the ${theme} theme`);
  return value;
};

/** Text and icons, on the backgrounds they're used on: 4.5:1, or 7:1 in high contrast (WCAG 1.4.3, 1.4.6). */
const TEXT_PAIRS: [string, string][] = [
  ["fg", "bg"],
  ["fg", "surface"],
  ["fg", "surface-2"],
  ["fg", "selected"],
  ["fg", "ok-bg"],
  ["fg", "warn-bg"],
  ["hint", "bg"],
  ["muted", "bg"],
  ["muted", "surface"],
  ["muted", "surface-2"],
  ["accent", "bg"],
  ["accent", "surface"],
  ["accent-fg", "accent"],
  ["danger", "bg"],
  ["danger", "surface"],
  ["ok", "bg"],
  ["ok", "ok-bg"],
  ["warn", "warn-bg"],
  ["term-x", "bg"],
  ["term-c", "bg"],
  ["term-y", "bg"],
  // Color-coded terms sit on the pale fill of their side of the equation, and so does the plain text beside them.
  ...["term-x", "term-c", "term-y", "fg"].flatMap((fg): [string, string][] => [
    [fg, "side-left"],
    [fg, "side-right"],
  ]),
  ["toast-fg", "toast-bg"],
  // The ink of a sticky note on each of its colors.
  ...NOTE_COLORS.map((c): [string, string] => ["note-fg", `note-${c}`]),
];

/** The edges of controls and the focus ring, against what's around them: 3:1 (WCAG 1.4.11, 2.4.13). */
const EDGE_PAIRS: [string, string][] = [
  ["border", "bg"],
  ["border", "surface"],
  ["border", "surface-2"],
  ["accent", "bg"],
  ["accent", "surface"],
  ["focus", "bg"],
  ["focus", "surface"],
  ["focus", "surface-2"],
  ["focus", "selected"],
  ["danger", "bg"],
  // Grid math's box lines (Track P): faint, but a line that shows where each term goes.
  ["box-line", "bg"],
];

const COLOR_NAMES = [...light.keys()].filter((name) => parseHex(light.get(name)!));

describe("design tokens", () => {
  for (const theme of Object.keys(THEMES) as Theme[]) {
    describe(`${theme} theme`, () => {
      const textMinimum = theme === "high-contrast" ? 7 : 4.5;

      it.each(TEXT_PAIRS)(`%s on %s is at least ${textMinimum}:1`, (fg, bg) => {
        expect(contrastRatio(color(theme, fg), color(theme, bg))).toBeGreaterThanOrEqual(textMinimum);
      });

      it.each(EDGE_PAIRS)("%s against %s is at least 3:1", (edge, bg) => {
        expect(contrastRatio(color(theme, edge), color(theme, bg))).toBeGreaterThanOrEqual(3);
      });

      it("sets every color itself, rather than borrowing the light theme's", () => {
        const own = theme === "light" ? light : rules.get(`:root[data-theme="${theme}"]`)!;
        expect(COLOR_NAMES.filter((name) => !own.has(name))).toEqual([]);
      });
    });
  }

  const rem = (value: string | undefined) => Number(/^([\d.]+)rem$/.exec(value ?? "")?.[1] ?? NaN) * 16;

  const SIZES: [string, number, number, number][] = [
    // Button size, the target, the key action and the least space between targets, in pixels.
    ["compact", 40, 44, 4],
    ["accessible", 56, 56, 8],
    ["largest", 64, 64, 16],
  ];

  it.each(SIZES)("sizes buttons for the %s setting", (size, target, key, gap) => {
    const own = size === "compact" ? new Map<string, string>() : rules.get(`:root[data-targets="${size}"]`)!;
    expect(own, `a :root[data-targets="${size}"] rule`).toBeDefined();
    const props = new Map([...light, ...own]);
    expect(rem(props.get("--mc-size-target"))).toBe(target);
    // Done and the main action in a bar are at least 44px in every size.
    expect(rem(props.get("--mc-size-target-key"))).toBe(key);
    expect(rem(props.get("--mc-size-gap"))).toBe(gap);
    // A color swatch is pressed like any button, so it is as big.
    expect(props.get("--mc-size-swatch")).toBe("var(--mc-size-target)");
  });

  it("makes Largest at least 64px, for eye gaze and head pointers (roadmap 2.3)", () => {
    expect(rem(rules.get(':root[data-targets="largest"]')!.get("--mc-size-target"))).toBeGreaterThanOrEqual(64);
  });
});

describe("grid math's box lines", () => {
  // The dark and high-contrast boards draw in an inverted layer (filter: invert(93%)), which turns a grey c into
  // 237.15 - 0.86c, so the layer paints the twin that comes out as the token.
  it.each(["dark", "high-contrast"] as const)(
    "are painted in the %s theme as the twin that inverts to the token",
    (theme) => {
      const drawn = parseHex(color(theme, "box-line-drawn"))!;
      const shown = parseHex(color(theme, "box-line"))!;
      drawn.forEach((d, i) => expect(Math.abs(237.15 - 0.86 * d - shown[i]!)).toBeLessThan(3));
    },
  );
  it("is plainly the same in the light theme", () => {
    expect(color("light", "box-line-drawn")).toBe(color("light", "box-line"));
  });
});

describe("sticky note colors", () => {
  it("are the same in the palette (what the board draws) and the light tokens", () => {
    expect(NOTE_COLOR_INFO.map((c) => c.id)).toEqual([...NOTE_COLORS]);
    for (const c of NOTE_COLOR_INFO) expect(light.get(`--mc-note-${c.id}`)?.toLowerCase()).toBe(c.value.toLowerCase());
  });

  it("have a spoken name each, and the ink on the board is dark enough on every one (4.5:1)", () => {
    for (const c of NOTE_COLOR_INFO) {
      expect(c.name).toMatch(/^[a-z]+$/);
      expect(contrastRatio("#1e1e1e", c.value)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("sticker colors", () => {
  it("are the same on the board (stickers.ts) and the light tokens", () => {
    for (const [name, value] of Object.entries(STICKER_COLORS))
      expect(light.get(`--mc-sticker-${name}`)?.toLowerCase()).toBe(value);
  });

  it("have words and an icon that are plain on the card and its badge, and an edge that shows", () => {
    const { card, ink, edge, badge } = STICKER_COLORS;
    expect(contrastRatio(ink, card)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(ink, badge)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(edge, card)).toBeGreaterThanOrEqual(3);
  });
});

// Both prototypes, so they look like one product. They name the colors without the "mc-" prefix, and call the
// selected fill "accent-soft".
describe.each([
  ["the UI prototype", prototypeHtml],
  ["the classes prototype", classesHtml],
])("%s", (_name, html) => {
  const style = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? "";
  const proto = customProperties(style);
  const PROTOTYPE_THEMES: [Theme, string][] = [
    ["light", ":root"],
    ["dark", ':root[data-theme="dark"]'],
    ["high-contrast", "#app.hc"],
  ];

  it.each(PROTOTYPE_THEMES)("uses the design tokens' %s colors", (theme, selector) => {
    const props = proto.get(selector);
    expect(props, `the prototype's ${selector} rule`).toBeDefined();
    const differences: string[] = [];
    for (const [name, value] of props!) {
      if (!parseHex(value)) continue;
      const token = `--mc-${name === "--accent-soft" ? "selected" : name.slice(2)}`;
      const expected = THEMES[theme].get(token);
      if (expected?.toLowerCase() !== value.toLowerCase()) differences.push(`${name}: ${value} (tokens: ${expected})`);
    }
    expect(differences).toEqual([]);
  });
});
