import createDOMPurify, { type Config, type DOMPurify } from "dompurify";
import { convertLatexToMarkup } from "mathlive";
import "../../math/mathlive-setup";
import { trustedMath } from "../../security/trustedTypes";

/*
 * Equations come from boards, and boards may come from an imported file or,
 * soon, another person. MathLive's markup for them is set as HTML, so it goes
 * through DOMPurify (an audited sanitizer) with an allowlist of exactly what
 * MathLive's static markup uses: spans, plus SVG for stretchy delimiters,
 * arrows and \enclose. Everything else is removed, links included (their
 * content stays). See docs/security-design.md, section 8.
 */
const CONFIG: Config = {
  ALLOWED_TAGS: ["span", "svg", "path", "line", "polygon"],
  // DOMPurify compares attribute names in lower case (viewbox, preserveaspectratio).
  ALLOWED_ATTR: [
    "class",
    "style",
    "width",
    "height",
    "viewbox",
    "preserveaspectratio",
    "fill",
    "stroke",
    "stroke-width",
    "stroke-linecap",
    "vector-effect",
    "d",
    "x1",
    "y1",
    "x2",
    "y2",
    "points",
  ],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
  ALLOW_UNKNOWN_PROTOCOLS: false,
  KEEP_CONTENT: true,
};

/** The classes MathLive's markup uses. \class{…} can't add others (say, the app's own). */
const MATHLIVE_CLASS =
  /^(?:ML__[\w-]+|col-align-[lcr]|slice-\d+-of-\d+|lcGreek|(?:over|under)line(?:-line)?|delim-size\d)$/;

/**
 * The style properties MathLive lays math out with; it needs inline styles for
 * heights, offsets and colors. \htmlStyle{…} can't add other properties, can't
 * use fixed or sticky positioning to cover the app, and can't load anything.
 */
const STYLE_PROPERTIES = new Set([
  "height",
  "width",
  "min-width",
  "top",
  "left",
  "vertical-align",
  "display",
  "font-size",
  "line-height",
  "margin-left",
  "margin-right",
  "margin-top",
  "padding-left",
  "padding-right",
  "position",
  "box-sizing",
  "overflow",
  "z-index",
  "opacity",
  "color",
  "background-color",
  "--bg-color",
  "border",
  "border-right",
  "border-right-width",
  "border-top-width",
  "border-radius",
]);
const STYLE_VALUE = /^[-\w\s.#%(),*+]*$/;
const RESTRICTED_VALUES: Record<string, RegExp> = {
  position: /^(?:relative|absolute)$/,
  display: /^(?:inline-block|block|inline)$/,
  overflow: /^visible$/,
};
const LOADS_SOMETHING = /url\s*\(|image|expression|javascript|attr\s*\(|var\s*\(/i;

function allowedDeclaration(declaration: string): boolean {
  const colon = declaration.indexOf(":");
  if (colon < 0) return false;
  const property = declaration.slice(0, colon).trim().toLowerCase();
  const value = declaration.slice(colon + 1).trim();
  if (!STYLE_PROPERTIES.has(property) || !STYLE_VALUE.test(value) || LOADS_SOMETHING.test(value)) return false;
  return RESTRICTED_VALUES[property]?.test(value) ?? true;
}

let purifier: DOMPurify | null = null;

function getPurifier(): DOMPurify | null {
  if (purifier) return purifier;
  if (typeof window === "undefined") return null;
  // Its own instance, so these hooks never touch the copy Excalidraw's Mermaid uses.
  const instance = createDOMPurify(window);
  if (!instance.isSupported) return null;
  instance.addHook("uponSanitizeAttribute", (_node, data) => {
    if (LOADS_SOMETHING.test(data.attrValue)) {
      data.keepAttr = false;
    } else if (data.attrName === "class") {
      const kept = data.attrValue.split(/\s+/).filter((name) => MATHLIVE_CLASS.test(name));
      data.attrValue = kept.join(" ");
      data.keepAttr = kept.length > 0;
    } else if (data.attrName === "style") {
      const declarations = data.attrValue.split(";").filter((d) => d.trim() !== "");
      const kept = declarations.filter(allowedDeclaration);
      if (kept.length !== declarations.length) data.attrValue = kept.join(";");
      data.keepAttr = kept.length > 0;
    }
  });
  purifier = instance;
  return purifier;
}

/**
 * The one place equation markup is made safe to set as HTML. Every path that
 * puts equation markup into the page goes through safeMarkup, which calls this.
 * Where there's no DOM to sanitize with, nothing is returned.
 */
export function sanitizeMathMarkup(html: string): string {
  const instance = getPurifier();
  if (!instance) return "";
  return instance.sanitize(html, CONFIG);
}

/**
 * As sanitizeMathMarkup, and how many elements or attributes it removed (DOMPurify's own count), so the
 * Trusted Types default policy can tell what other code writes that the allowlist doesn't let through.
 */
export function sanitizeMathMarkupCounting(html: string): { html: string; removed: number } {
  const instance = getPurifier();
  if (!instance) return { html: "", removed: 0 };
  const clean = instance.sanitize(html, CONFIG);
  // DOMPurify parses into a <body> it then lists as removed; that isn't anything taken out of the markup.
  const removed = instance.removed.filter((r) => !("element" in r) || r.element.nodeName !== "BODY").length;
  return { html: clean, removed };
}

/** MathLive's markup for some LaTeX, sanitized. Empty if it can't be typeset. */
export function safeMarkup(latex: string): string {
  try {
    return sanitizeMathMarkup(convertLatexToMarkup(latex));
  } catch {
    return "";
  }
}

/**
 * The size an equation takes up when typeset, measured off-screen. Used to
 * size its box on the canvas. Falls back to an estimate where there's no layout.
 */
export function measureEquation(latex: string, fontSize: number): { width: number; height: number } {
  const padding = Math.round(fontSize * 0.3);
  if (typeof document === "undefined") {
    return { width: Math.max(1, latex.length) * fontSize * 0.6 + padding * 2, height: fontSize * 1.6 + padding * 2 };
  }
  const probe = document.createElement("span");
  probe.className = "mc-equation";
  probe.style.cssText = `position:absolute;left:-10000px;top:0;visibility:hidden;white-space:nowrap;font-size:${fontSize}px`;
  // Through the Trusted Types policy where the page has one (security/trustedTypes.ts).
  probe.innerHTML = trustedMath(safeMarkup(latex) || "&nbsp;");
  document.body.append(probe);
  const rect = probe.getBoundingClientRect();
  probe.remove();
  const width = rect.width || Math.max(1, latex.length) * fontSize * 0.6;
  const height = rect.height || fontSize * 1.6;
  return { width: Math.ceil(width) + padding * 2, height: Math.ceil(height) + padding * 2 };
}
