import { useMemo, useSyncExternalStore } from "react";
import type { TermPalette } from "../../math/colorTerms";

/**
 * The colors of color-coded terms (roadmap 2.19) for the theme on the page now. MathLive's LaTeX needs literal colors
 * (the equation sanitizer refuses `var()`), so they are read from the design tokens when an equation is drawn, and
 * read again when the theme changes (its `data-theme`, or the device's own light and dark).
 */

const NAMES = ["term-x", "term-c", "term-y", "side-left", "side-right"] as const;

/** `#ff0` as `#ffff00`: the build's CSS minifier shortens colors, and the LaTeX colors are always six digits. */
export function longHex(value: string): string {
  const short = /^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/.exec(value);
  return short ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}` : value;
}

/**
 * The dark and high contrast themes draw the board's math through `invert(93%) hue-rotate(180deg)` (board.css), which would turn
 * these colors into others. So in those themes each color is worked back through that filter: the color that
 * the filter turns into the token's color. Some can't be reached exactly (a bright orange or green comes back a
 * little paler); they are clamped to the nearest, and the tests check the contrast of what comes out.
 */
export function throughDarkBoard(color: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!m) return color;
  const wanted = [m[1]!, m[2]!, m[3]!].map((h) => parseInt(h, 16) / 255);
  // hue-rotate(180deg), which is its own inverse, then undo invert(93%): v = 0.93 - 0.86 * c.
  const [c, s] = [Math.cos(Math.PI), Math.sin(Math.PI)];
  const rows = [
    [0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928],
    [0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.14, 0.072 - c * 0.072 - s * 0.283],
    [0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072],
  ];
  const rotated = rows.map((r) => r[0]! * wanted[0]! + r[1]! * wanted[1]! + r[2]! * wanted[2]!);
  return `#${rotated
    .map((v) =>
      Math.round(Math.min(1, Math.max(0, (0.93 - v) / 0.86)) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** The five token values as one string, "" when the page has no tokens (tests, a server). */
function snapshot(): string {
  if (typeof document === "undefined") return "";
  const root = document.documentElement;
  const style = getComputedStyle(root);
  const values = NAMES.map((name) => longHex(style.getPropertyValue(`--mc-${name}`).trim()));
  if (!values.every((v) => /^#[0-9a-fA-F]{6}$/.test(v))) return "";
  return (root.dataset.theme !== "light" ? values.map(throughDarkBoard) : values).join(",");
}

function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", onChange);
  return () => {
    observer.disconnect();
    media.removeEventListener("change", onChange);
  };
}

/** The palette for the page's theme, or null when it can't be read. */
export function useTermPalette(): TermPalette | null {
  const values = useSyncExternalStore(subscribe, snapshot, () => "");
  return useMemo(() => {
    if (!values) return null;
    const [x, c, y, left, right] = values.split(",") as [string, string, string, string, string];
    return { kinds: [x, c, y], left, right };
  }, [values]);
}
