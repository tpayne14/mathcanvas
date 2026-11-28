/**
 * Draws an equation or a graph as a picture of exactly what its box shows on
 * the board: a standalone SVG, for "Copy to clipboard as PNG" (and as SVG).
 *
 * On the board they're live DOM (MathLive markup; a JSXGraph board with its
 * shading on a canvas under it, the placed points, lines and shading over it and
 * the sliders below), which Excalidraw can't put in a picture. So each is drawn
 * again off screen, with the same components at its box's size (ones scrolled
 * out of view work too, and none of the editor's border or handles come along),
 * and copied into one SVG: the graph's SVG drawings as they are, its shading as
 * an image, its sliders as the lines and text they look like, and an equation as
 * its markup with MathLive's styles. Fonts from this site that the picture uses
 * go inside it, since a picture can't load anything.
 */
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { ReactNode } from "react";
import { showsNumberLine } from "../../math/numberLine";
import { workedLatex } from "../../math/solving";
import { GeometryView } from "../../ui/geometry/GeometryView";
import { EquationView } from "../../ui/math/EquationView";
import { GraphSliders } from "../../ui/math/GraphSliders";
import { GraphView } from "../../ui/math/GraphView";
import { NumberLineView } from "../../ui/math/NumberLineView";
import type { Equation } from "../../doc/types";
import { embeddedContent, equationScale, type Element, type EmbeddedContent } from "./mapping";

/** A box in the picture, in board units from its top-left corner. */
interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** How long to wait for a graph to finish drawing off screen before taking what's there. */
const DRAW_WAIT_MS = 1500;
/** How long a graph drawn off screen is kept after it's been read. */
const CLEAN_UP_MS = 250;

/**
 * The picture of an equation or graph element, as an SVG data: URL; null for
 * any other element.
 * `parent` is where it's drawn off screen: inside the board, so it's styled as it is there.
 */
export async function mathPicture(element: Element, parent: HTMLElement): Promise<string | null> {
  const content = embeddedContent(element);
  if (!content) return null;
  const { width, height } = element;
  // As EmbeddedObject shows an equation: scaled to fit its box (when resized) and centred.
  const fontSize =
    content.type === "equation" && width > 0 && height > 0
      ? content.fontSize * equationScale(content, width, height)
      : 0;
  return contentPicture(content.type === "equation" ? { ...content, fontSize } : content, width, height, parent);
}

/** What contentPicture draws: an equation (at its font size), a graph or a geometry. */
export type PictureContent =
  | Pick<Equation, "type" | "latex" | "fontSize" | "style" | "solving">
  | Extract<EmbeddedContent, { type: "graph" | "geometry" }>;

/**
 * The picture of an equation, graph or geometry `width` × `height` board units big, as an SVG data: URL
 * (null for an empty box). `svgPlot` draws a graph's plot with MathCanvas's own SVG (as the new board does)
 * rather than JSXGraph.
 */
export async function contentPicture(
  content: PictureContent,
  width: number,
  height: number,
  parent: HTMLElement,
  { svgPlot = false }: { svgPlot?: boolean } = {},
): Promise<string | null> {
  if (!(width > 0 && height > 0)) return null;
  const fonts = new FontsUsed();

  if (content.type === "equation") {
    const fontSize = content.fontSize;
    const body = await drawnOffScreen(
      parent,
      { width, height },
      <div className="mc-embed flex h-full w-full items-center justify-center">
        <EquationView
          latex={workedLatex(content.latex, content.solving)}
          fontSize={fontSize}
          color={content.style.stroke}
          decorative
        />
      </div>,
      (box) => Boolean(box.querySelector(".mc-equation")),
      (box) => equationSvg(box, width, height, fonts),
    );
    return svgDataUrl(width, height, body, (await embeddedFonts(fonts)) + mathLiveCss());
  }

  if (content.type === "geometry") {
    // Already one SVG drawing: copied as it is, with the fonts its letters use.
    const body = await drawnOffScreen(
      parent,
      { width, height },
      <div className="mc-embed relative h-full w-full">
        <GeometryView geometry={{ ...content, size: { width, height } }} board />
      </div>,
      (box) => Boolean(box.querySelector('[data-testid="geometry-view"]')),
      (box) => {
        const svg = box.querySelector<SVGSVGElement>('[data-testid="geometry-view"]');
        return svg ? svgCopy(svg, boxOf(svg, box.getBoundingClientRect()), fonts) : "";
      },
    );
    return svgDataUrl(width, height, body, await embeddedFonts(fonts));
  }

  const graph = content;
  const numberLine = showsNumberLine(graph.display, graph.functions);
  const body = await drawnOffScreen(
    parent,
    { width, height },
    // The same layout as EmbeddedObject: the plot, with its sliders (if any) under it.
    <div className="mc-embed relative flex h-full w-full flex-col">
      <div className="relative min-h-0 flex-1">
        <div className="absolute inset-0">
          {numberLine ? <NumberLineView graph={graph} /> : <GraphView graph={graph} svg={svgPlot} />}
        </div>
      </div>
      {graph.parameters.length ? <GraphSliders parameters={graph.parameters} onChange={noop} onType={noop} /> : null}
    </div>,
    (box) =>
      numberLine
        ? Boolean(box.querySelector('[data-testid="number-line"]'))
        : Boolean(
            (svgPlot ? box.querySelector('[data-plot="svg"]') : box.querySelector(".mc-graph svg")) &&
            box.querySelector('[data-testid="graph-pieces"]'),
          ),
    (box) => graphSvg(box, fonts),
  );
  return svgDataUrl(width, height, body, await embeddedFonts(fonts));
}

function noop() {}

/**
 * Renders `content` into a hidden box `size` big inside `parent`, waits until
 * `ready` says it has drawn (or a moment has passed), reads it, and removes it.
 */
async function drawnOffScreen<T>(
  parent: HTMLElement,
  size: { width: number; height: number },
  content: ReactNode,
  ready: (box: HTMLElement) => boolean,
  read: (box: HTMLElement) => T,
): Promise<T> {
  const box = document.createElement("div");
  box.setAttribute("aria-hidden", "true");
  box.style.cssText =
    `position:fixed;left:-100000px;top:0;width:${size.width}px;height:${size.height}px;` +
    "visibility:hidden;pointer-events:none;overflow:hidden;";
  parent.append(box);
  const root = createRoot(box);
  try {
    flushSync(() => root.render(content));
    // Graphs measure their box and draw on the next render or two.
    const until = performance.now() + DRAW_WAIT_MS;
    while (!ready(box) && performance.now() < until) await new Promise((resolve) => setTimeout(resolve, 16));
    await document.fonts?.ready;
    return read(box);
  } finally {
    // Removed a moment later: JSXGraph checks a new board's size just after it's
    // drawn, and fails noisily if the board is gone by then.
    setTimeout(() => {
      root.unmount();
      box.remove();
    }, CLEAN_UP_MS);
  }
}

/** Where `el` is inside the picture whose top-left corner is at `origin` on screen. */
function boxOf(el: globalThis.Element | Range, origin: DOMRect): Box {
  const r = el.getBoundingClientRect();
  return { x: r.left - origin.left, y: r.top - origin.top, width: r.width, height: r.height };
}

const at = (b: Box) => `x="${num(b.x)}" y="${num(b.y)}" width="${num(b.width)}" height="${num(b.height)}"`;
const num = (n: number) => String(Math.round(n * 100) / 100);

function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * A graph drawn off screen, as SVG: its shading (a canvas) as an image, its
 * plot, placed pieces or number line (SVG already) copied as they are, and its
 * sliders drawn as they look.
 */
function graphSvg(box: HTMLElement, fonts: FontsUsed): string {
  const origin = box.getBoundingClientRect();
  const sliders = box.querySelector<HTMLElement>('[data-testid="graph-sliders"]');
  const parts: string[] = [];
  // In the order they're drawn on the board, bottom first: page order, except
  // that a stylesheet can lift one (Excalidraw's lifts canvases over the plot).
  const layers = [...box.querySelectorAll<HTMLCanvasElement | SVGSVGElement>("canvas, svg")]
    .filter((node) => !node.parentElement?.closest("svg") && !sliders?.contains(node))
    .map((node, order) => ({ node, order, z: Number.parseInt(getComputedStyle(node).zIndex, 10) || 0 }))
    .sort((a, b) => a.z - b.z || a.order - b.order);
  for (const { node } of layers) {
    const place = boxOf(node, origin);
    if (!place.width || !place.height) continue;
    if (node instanceof HTMLCanvasElement) {
      // Stretched to its box as on the board (where Excalidraw's stylesheet keeps its pixels sharp).
      const rendering = getComputedStyle(node).imageRendering;
      if (node.width && node.height) {
        parts.push(
          `<image ${at(place)} preserveAspectRatio="none" style="image-rendering:${rendering}" ` +
            `href="${node.toDataURL("image/png")}"/>`,
        );
      }
    } else {
      parts.push(svgCopy(node, place, fonts));
    }
  }
  if (sliders) parts.push(slidersSvg(sliders, origin, fonts));
  return parts.join("");
}

/** A copy of an SVG drawing placed at `place`, its text given the fonts the page's stylesheets gave it. */
function svgCopy(svg: SVGSVGElement, place: Box, fonts: FontsUsed): string {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copyTextFonts(svg, copy, fonts);
  for (const name of ["class", "style", "aria-hidden", "data-testid"]) copy.removeAttribute(name);
  copy.setAttribute("x", num(place.x));
  copy.setAttribute("y", num(place.y));
  copy.setAttribute("width", num(place.width));
  copy.setAttribute("height", num(place.height));
  copy.setAttribute("overflow", "hidden");
  return new XMLSerializer().serializeToString(copy);
}

/**
 * Gives each `text` in `copy` (a clone of `original`) the font the page's stylesheets gave it in
 * `original`, so it looks the same without them, and notes the fonts in `fonts`.
 */
export function copyTextFonts(original: globalThis.Element, copy: globalThis.Element, fonts: FontsUsed): void {
  const texts = original.querySelectorAll("text");
  copy.querySelectorAll("text").forEach((text, i) => {
    const style = getComputedStyle(texts[i]!);
    text.style.fontFamily = style.fontFamily;
    text.style.fontStyle = style.fontStyle;
    text.style.fontWeight = style.fontWeight;
    fonts.add(style);
  });
}

/** A graph's sliders as they look on the board: each letter and value, and its track and knob. */
function slidersSvg(strip: HTMLElement, origin: DOMRect, fonts: FontsUsed): string {
  const parts: string[] = [];
  const place = boxOf(strip, origin);
  const style = getComputedStyle(strip);
  parts.push(`<rect ${at(place)} fill="${style.backgroundColor}"/>`);
  const border = Number.parseFloat(style.borderTopWidth);
  if (border > 0) parts.push(`<rect ${at({ ...place, height: border })} fill="${style.borderTopColor}"/>`);

  // The letters ("a =").
  const walker = document.createTreeWalker(strip, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = textSvg(node as Text, origin, fonts);
    if (text) parts.push(text);
  }
  for (const input of strip.querySelectorAll<HTMLInputElement>('input[type="text"]')) {
    parts.push(fieldTextSvg(input, origin, fonts));
  }
  for (const input of strip.querySelectorAll<HTMLInputElement>('input[type="range"]')) {
    parts.push(rangeSvg(input, origin));
  }
  return parts.join("");
}

const measuring = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");

/** How far above and below its baseline a font's line of text reaches. */
function fontExtent(style: CSSStyleDeclaration): { ascent: number; descent: number } {
  const size = Number.parseFloat(style.fontSize) || 16;
  if (!measuring) return { ascent: size * 0.8, descent: size * 0.2 };
  measuring.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const m = measuring.measureText("0");
  return { ascent: m.fontBoundingBoxAscent || size * 0.8, descent: m.fontBoundingBoxDescent || size * 0.2 };
}

function textAttrs(style: CSSStyleDeclaration): string {
  return (
    `font-family="${escapeXml(style.fontFamily)}" font-size="${style.fontSize}" font-style="${style.fontStyle}" ` +
    `font-weight="${style.fontWeight}" fill="${style.color}"`
  );
}

/** A run of HTML text as SVG text in the same place, on the same baseline. */
function textSvg(node: Text, origin: DOMRect, fonts: FontsUsed): string | null {
  const parent = node.parentElement;
  const start = node.data.search(/\S/);
  if (!parent || start < 0) return null;
  const end = node.data.trimEnd().length;
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  const place = boxOf(range, origin);
  if (!place.width) return null;
  const style = getComputedStyle(parent);
  fonts.add(style);
  // A text run's box reaches from the font's ascent above the baseline to its descent below.
  const baseline = place.y + fontExtent(style).ascent;
  const words = node.data.slice(start, end).replace(/\s+/g, " ");
  return `<text x="${num(place.x)}" y="${num(baseline)}" ${textAttrs(style)} xml:space="preserve">${escapeXml(words)}</text>`;
}

/** The value written in a slider's number field, where the field shows it. */
function fieldTextSvg(input: HTMLInputElement, origin: DOMRect, fonts: FontsUsed): string {
  const place = boxOf(input, origin);
  const style = getComputedStyle(input);
  fonts.add(style);
  const left = place.x + Number.parseFloat(style.borderLeftWidth) + Number.parseFloat(style.paddingLeft);
  // A field centres its line of text up and down.
  const { ascent, descent } = fontExtent(style);
  const baseline = place.y + place.height / 2 + (ascent - descent) / 2;
  return `<text x="${num(left)}" y="${num(baseline)}" ${textAttrs(style)}>${escapeXml(input.value)}</text>`;
}

/** Chrome's slider: a rounded track 8 pixels high, filled in its accent color up to a knob 16 across. */
const TRACK = 8;
const KNOB = 8; // its radius

/** A slider drawn as the browser draws it, its knob at its value. */
function rangeSvg(input: HTMLInputElement, origin: DOMRect): string {
  const place = boxOf(input, origin);
  const style = getComputedStyle(input);
  const accent = style.accentColor && style.accentColor !== "auto" ? style.accentColor : "#1971c2";
  const min = Number(input.min) || 0;
  const max = Number(input.max) || 100;
  const fraction = max > min ? Math.min(1, Math.max(0, (Number(input.value) - min) / (max - min))) : 0;
  const cy = place.y + place.height / 2;
  const knob = place.x + KNOB + fraction * Math.max(0, place.width - 2 * KNOB);
  const track = { x: place.x + 0.5, y: cy - TRACK / 2 + 0.5, width: place.width - 1, height: TRACK - 1 };
  return (
    `<rect ${at(track)} rx="${TRACK / 2}" fill="#efefef" stroke="#b2b2b2"/>` +
    `<rect ${at({ x: place.x, y: cy - TRACK / 2, width: knob - place.x, height: TRACK })} rx="${TRACK / 2}" fill="${accent}"/>` +
    `<circle cx="${num(knob)}" cy="${num(cy)}" r="${KNOB}" fill="${accent}"/>`
  );
}

/**
 * An equation drawn off screen, as its MathLive markup inside the picture (with
 * the font size, color and line height it has on the board), centred in its box.
 */
function equationSvg(box: HTMLElement, width: number, height: number, fonts: FontsUsed): string {
  const math = box.querySelector<HTMLElement>(".mc-equation");
  if (!math) return "";
  const style = getComputedStyle(math);
  // The math's own font sets its line's height, even with no text of its own.
  fonts.add(style);
  for (const el of math.querySelectorAll<HTMLElement>("*")) {
    if ([...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())) {
      fonts.add(getComputedStyle(el));
    }
  }
  const copy = math.cloneNode(true) as HTMLElement;
  for (const name of ["class", "role", "aria-label", "aria-hidden"]) copy.removeAttribute(name);
  copy.setAttribute(
    "style",
    `display:inline-block;white-space:nowrap;font-size:${style.fontSize};color:${style.color};` +
      `font-family:${style.fontFamily};line-height:${style.lineHeight}`,
  );
  const markup = new XMLSerializer().serializeToString(copy);
  return (
    `<foreignObject x="0" y="0" width="${num(width)}" height="${num(height)}">` +
    `<div xmlns="http://www.w3.org/1999/xhtml" style="display:flex;align-items:center;justify-content:center;` +
    `width:${num(width)}px;height:${num(height)}px;margin:0">${markup}</div></foreignObject>`
  );
}

/** MathLive's styles for typeset math (the ones that lay out its markup; not its keyboard's or editor's). */
function mathLiveCss(): string {
  const css: string[] = [];
  forEachRule((rule) => {
    if (!(rule instanceof CSSStyleRule)) return;
    const selector = rule.selectorText;
    if (
      selector.includes("ML__") &&
      !/keyboard|MLK__|ML__container|ML__virtual|ML__popover|ML__tooltip/.test(selector)
    ) {
      css.push(rule.cssText);
    }
  });
  return css.join("\n");
}

/** Visits every rule in the page's stylesheets, inside @media, @layer and @supports blocks too. */
function forEachRule(visit: (rule: CSSRule) => void) {
  const walk = (rules: CSSRuleList) => {
    for (const rule of rules) {
      if (rule instanceof CSSMediaRule || rule instanceof CSSSupportsRule) continue;
      visit(rule);
      if ("cssRules" in rule && rule.cssRules instanceof CSSRuleList) walk(rule.cssRules);
    }
  };
  for (const sheet of document.styleSheets) {
    try {
      walk(sheet.cssRules);
    } catch {
      // A stylesheet from elsewhere can't be read (none are, under this site's policy).
    }
  }
}

/** The fonts (family, style and weight) the text in a picture is set in. */
export class FontsUsed {
  readonly uses = new Map<string, { families: string[]; style: string; weight: number }>();
  add(style: CSSStyleDeclaration) {
    const key = `${style.fontFamily}|${style.fontStyle}|${style.fontWeight}`;
    if (this.uses.has(key)) return;
    const families = style.fontFamily.split(",").map((f) =>
      f
        .trim()
        .replace(/^["']|["']$/g, "")
        .toLowerCase(),
    );
    this.uses.set(key, { families, style: style.fontStyle, weight: Number.parseInt(style.fontWeight, 10) || 400 });
  }
}

/** The font weights a face covers: "400", "bold", "100 900". */
function weightsOf(value: string): [number, number] {
  const words = value.trim().split(/\s+/);
  const n = (w: string | undefined) =>
    w === "bold" ? 700 : w === "normal" || !w ? 400 : Number.parseInt(w, 10) || 400;
  return [n(words[0]), n(words[1] ?? words[0])];
}

interface Face {
  family: string;
  style: string;
  weights: [number, number];
  rule: CSSFontFaceRule;
}

/**
 * @font-face rules for the fonts used that this site provides, with each font
 * file inside the rule as a data: URL. System fonts (Arial, the serif the
 * slider letters use) need nothing.
 */
export async function embeddedFonts(fonts: FontsUsed): Promise<string> {
  const faces: Face[] = [];
  forEachRule((rule) => {
    if (!(rule instanceof CSSFontFaceRule)) return;
    const family = rule.style
      .getPropertyValue("font-family")
      .trim()
      .replace(/^["']|["']$/g, "")
      .toLowerCase();
    const style = rule.style.getPropertyValue("font-style").trim() || "normal";
    faces.push({ family, style, weights: weightsOf(rule.style.getPropertyValue("font-weight")), rule });
  });
  const wanted = new Set<CSSFontFaceRule>();
  for (const use of fonts.uses.values()) {
    // The first family in the list that the site provides is the one the text is set in.
    const family = use.families.find((f) => faces.some((face) => face.family === f));
    if (!family) continue;
    const ofFamily = faces.filter((face) => face.family === family);
    const exact = ofFamily.filter(
      (face) =>
        (face.style === use.style || (face.style !== "normal") === (use.style !== "normal")) &&
        use.weight >= face.weights[0] &&
        use.weight <= face.weights[1],
    );
    for (const face of exact.length ? exact : ofFamily) wanted.add(face.rule);
  }
  const css = await Promise.all([...wanted].map(embeddedFace));
  return css.join("");
}

/** Font files already read, by address, so copying again doesn't read them again. */
const fontFiles = new Map<string, Promise<string | null>>();

function fontFile(url: string): Promise<string | null> {
  if (url.startsWith("data:")) return Promise.resolve(url);
  let file = fontFiles.get(url);
  if (!file) {
    file = fetch(url)
      .then((response) => (response.ok ? response.blob() : null))
      .then((blob) => (blob ? readAsDataUrl(blob) : null))
      .catch(() => null);
    fontFiles.set(url, file);
  }
  return file;
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** One @font-face rule with its font file inside it; empty if the file can't be read. */
async function embeddedFace(rule: CSSFontFaceRule): Promise<string> {
  const src = rule.style.getPropertyValue("src");
  const url = /url\(\s*(["']?)([^"')]+)\1\s*\)/.exec(src)?.[2];
  if (!url) return "";
  const data = await fontFile(new URL(url, rule.parentStyleSheet?.href ?? document.baseURI).href);
  if (!data) return "";
  const format = /format\(\s*(["']?)([^"')]+)\1\s*\)/.exec(src)?.[2];
  const descriptors = ["font-family", "font-style", "font-weight", "font-stretch", "unicode-range"]
    .map((name) => [name, rule.style.getPropertyValue(name).trim()])
    .filter(([, value]) => value)
    .map(([name, value]) => `${name}:${value};`)
    .join("");
  return `@font-face{${descriptors}src:url(${data})${format ? ` format("${format}")` : ""}}`;
}

/** The finished picture, `width` × `height` board units, as an SVG data: URL. */
function svgDataUrl(width: number, height: number, body: string, css: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(width)}" height="${num(height)}" ` +
    `viewBox="0 0 ${num(width)} ${num(height)}">` +
    (css ? `<style><![CDATA[${css}]]></style>` : "") +
    body +
    "</svg>";
  const bytes = new TextEncoder().encode(svg);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:image/svg+xml;base64,${btoa(binary)}`;
}
