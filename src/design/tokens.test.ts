import { describe, expect, it } from "vitest";
import prototypeHtml from "../../docs/prototype/ui-prototype.html?raw";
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
  ["toast-fg", "toast-bg"],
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
    // Button size, the current UI's buttons, the new UI's targets, and the space between them, in pixels.
    ["compact", 36, 44, 8],
    ["standard", 44, 44, 8],
    ["large", 56, 56, 12],
    ["largest", 64, 64, 16],
  ];

  it.each(SIZES)("sizes buttons for the %s setting", (size, current, target, gap) => {
    const own = size === "compact" ? new Map<string, string>() : rules.get(`:root[data-targets="${size}"]`)!;
    expect(own, `a :root[data-targets="${size}"] rule`).toBeDefined();
    const props = new Map([...light, ...own]);
    expect(rem(props.get("--mc-target"))).toBe(current);
    // The new UI: never under 44px, Done and the main action at least 48px, and space between targets.
    expect(rem(props.get("--mc-size-target"))).toBe(target);
    expect(rem(props.get("--mc-size-target-key"))).toBeGreaterThanOrEqual(Math.max(48, target));
    expect(rem(props.get("--mc-size-gap"))).toBe(gap);
  });

  it("makes Largest at least 64px, for eye gaze and head pointers (roadmap 2.3)", () => {
    expect(rem(rules.get(':root[data-targets="largest"]')!.get("--mc-size-target"))).toBeGreaterThanOrEqual(64);
  });
});

describe("the UI prototype", () => {
  // The prototype names its colors without the "mc-" prefix, and calls the selected fill "accent-soft".
  const style = /<style>([\s\S]*?)<\/style>/.exec(prototypeHtml)?.[1] ?? "";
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
