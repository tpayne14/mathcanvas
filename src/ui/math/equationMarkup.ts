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

/** Which allowlist the sanitizer is applying: equations' (strict) or MathLive's editor's. */
let editorMode = false;
/** In the editor's mode, what was taken out, as "element attribute" or "style declaration". */
let editorLost: string[] = [];

let purifier: DOMPurify | null = null;

function getPurifier(): DOMPurify | null {
  if (purifier) return purifier;
  if (typeof window === "undefined") return null;
  // Its own instance, so these hooks never touch the copy Excalidraw's Mermaid uses. One instance for both
  // allowlists: each instance makes its own Trusted Types policy, and the page allows only one "dompurify".
  const instance = createDOMPurify(window);
  if (!instance.isSupported) return null;
  instance.addHook("uponSanitizeAttribute", (node, data) => {
    const before = data.attrValue;
    const href = data.attrName === "xlink:href" || data.attrName === "href";
    if (editorMode && href) {
      // Only a `use` pointing at an icon in the page's own sprite.
      data.keepAttr = node.nodeName.toLowerCase() === "use" && /^#[\w-]+$/.test(data.attrValue);
    } else if (LOADS_SOMETHING.test(data.attrValue)) {
      data.keepAttr = false;
    } else if (data.attrName === "class") {
      const allowed = (name: string) =>
        MATHLIVE_CLASS.test(name) || (editorMode && (EDITOR_CLASS.test(name) || EDITOR_WORDS.has(name)));
      const names = data.attrValue.split(/\s+/).filter((name) => name !== "");
      const kept = names.filter(allowed);
      data.attrValue = kept.join(" ");
      data.keepAttr = kept.length > 0 || (editorMode && names.length === 0);
    } else if (data.attrName === "style") {
      const declarations = data.attrValue.split(";").filter((d) => d.trim() !== "");
      const allowed = editorMode ? allowedEditorDeclaration : allowedDeclaration;
      const kept = declarations.filter(allowed);
      if (kept.length !== declarations.length) data.attrValue = kept.join(";");
      data.keepAttr = kept.length > 0;
    }
    if (editorMode && (!data.keepAttr || data.attrValue !== before))
      editorLost.push(`${node.nodeName.toLowerCase()} ${data.attrName}="${before.slice(0, 80)}"`);
  });
  instance.addHook("uponSanitizeElement", (node, data) => {
    // DOMPurify parses into a <body> it then removes; that isn't anything taken out of the markup.
    if (editorMode && node.nodeType === 1 && data.tagName !== "body" && !data.allowedTags[data.tagName])
      editorLost.push(`<${data.tagName}>`);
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

/*
 * MathLive's own editor (the math field and its keyboard) writes more than the static markup: its
 * container, keyboard keys, ARIA live regions and an SVG sprite of icons. With Trusted Types required on
 * the board, what it writes goes through the default policy, and this second allowlist (the owner's
 * decision of 27 November 2026, D3) lets through exactly the elements and attributes it was seen to write,
 * still with no scripts, event handlers, links, forms or frames, the same limits on style and classes
 * limited to MathLive's (ML__, MLK__ and the static markup's). A `use` may only point into the page (#id).
 */
const EDITOR_CONFIG: Config = {
  ALLOWED_TAGS: ["span", "div", "aside", "i", "ul", "li", "br", "svg", "path", "line", "polygon", "symbol", "use"],
  ALLOWED_ATTR: [
    ...(CONFIG.ALLOWED_ATTR as string[]),
    "id",
    "part",
    "role",
    "dir",
    "tabindex",
    "translate",
    "spellcheck",
    "inputmode",
    "contenteditable",
    "autocapitalize",
    "autocomplete",
    "autocorrect",
    "xmlns",
    "xlink:href",
    "href",
    "aria-label",
    "aria-hidden",
    "aria-live",
    "aria-atomic",
    "aria-autocomplete",
    "aria-multiline",
    "data-command",
    "data-keycap-value",
    "data-l10n-tooltip",
    "data-layer",
    "data-tooltip",
    "data-atom-id",
  ],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
  ALLOW_UNKNOWN_PROTOCOLS: false,
  KEEP_CONTENT: true,
};

const EDITOR_CLASS = /^MLK?__[\w-]+$/;
/** The plain class names MathLive's keyboard and menus use beside their MLK__ ones (none is one of the app's). */
const EDITOR_WORDS = new Set([
  "action",
  "big-op",
  "bottom",
  "box",
  "caps-lock-indicator",
  "disabled",
  "hide-shift",
  "layer-switch",
  "left",
  "right",
  "selected",
  "separator",
  "shift",
  "small",
  "svg-glyph",
  "w5",
  "w15",
  "w20",
]);

/** The editor also hides and shows its parts (display: none too); still nothing fixed, nothing loaded. */
const EDITOR_STYLE_PROPERTIES = new Set(["visibility"]);

function allowedEditorDeclaration(declaration: string): boolean {
  if (allowedDeclaration(declaration)) return true;
  if (/^\s*display\s*:\s*none\s*$/i.test(declaration)) return true;
  const colon = declaration.indexOf(":");
  const property = declaration.slice(0, colon).trim().toLowerCase();
  const value = declaration.slice(colon + 1).trim();
  return colon > 0 && EDITOR_STYLE_PROPERTIES.has(property) && STYLE_VALUE.test(value) && !LOADS_SOMETHING.test(value);
}

/**
 * Markup MathLive's editor writes, made safe with the editor's allowlist, and how many elements or
 * attributes were removed. Used only by the Trusted Types default policy; equations' own markup keeps
 * the stricter allowlist (sanitizeMathMarkup).
 */
export function sanitizeEditorMarkupCounting(html: string): { html: string; removed: string[] } {
  const instance = getPurifier();
  if (!instance) return { html: "", removed: [] };
  editorMode = true;
  editorLost = [];
  try {
    const clean = instance.sanitize(html, EDITOR_CONFIG);
    // Attributes outside the allowlist, which DOMPurify drops after the hooks.
    for (const r of instance.removed)
      if ("attribute" in r && r.attribute) editorLost.push(`${r.from.nodeName.toLowerCase()} ${r.attribute.name}`);
    return { html: clean, removed: editorLost };
  } finally {
    editorMode = false;
    editorLost = [];
  }
}

/** As sanitizeEditorMarkupCounting, the markup only. */
export function sanitizeEditorMarkup(html: string): string {
  return sanitizeEditorMarkupCounting(html).html;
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
