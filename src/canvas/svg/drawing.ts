import { calculatorSize } from "../../doc/calculator";
import { xboxSize } from "../../doc/xbox";
import { gridMathSize } from "../../doc/gridMath";
import { layoutText } from "./textLayout";
import { hasInlineMath } from "../../doc/inlineMath";
import { getStroke } from "perfect-freehand";
import { estimatedBounds } from "../../doc/frameActions";
import { boundsOfPoints, type Bounds } from "../../doc/geometry";
import { systemDrawnLatex } from "../../doc/system";
import type {
  DocObject,
  Equation,
  Freehand,
  GlossaryCard,
  Note,
  Point,
  System,
  WorkspaceDocument,
} from "../../doc/types";
import { glossaryEntry, type GlossaryEntry } from "../../math/glossary";
import { workedLatex } from "../../math/solving";
import { toExcalidrawWidth } from "./strokeWidths";

/**
 * Pure geometry for drawing document objects on the new board (docs/canvas-plan.md, step 4). It follows
 * the Excalidraw board's rules (build.ts and Excalidraw's own renderer) so objects are the same size, in
 * the same place and as thick on both boards: positions are the object's `position`, rotation turns about
 * the middle of its box, shapes are drawn as thick as the pen at the same line width, and pen strokes are
 * outlined by `perfect-freehand` with Excalidraw's settings.
 */

/** Board text's line height, in font sizes (Excalidraw's for its board font). */
export const LINE_HEIGHT = 1.25;
/** The size of the text written inside a shape or on an arrow (Excalidraw's default). */
export const LABEL_FONT_SIZE = 20;
/** The longest an arrowhead's sides are, and their angle to the line (Excalidraw's "arrow" head). */
export const ARROWHEAD_SIZE = 25;
export const ARROWHEAD_ANGLE = 20;
/** A rounded rectangle's corner: a quarter of its shorter side, at most this (Excalidraw's adaptive radius). */
export const MAX_CORNER_RADIUS = 32;
/** A pen stroke's outline is this many times its line width across (Excalidraw's freedraw). */
export const PEN_SIZE_PER_WIDTH = 4.25;
/** A highlighter stroke is this many times its line width across: wide, as a marker is. */
export const HIGHLIGHTER_SIZE_PER_WIDTH = 10;
/** How see-through a highlighter stroke is drawn: what's under it shows through. */
export const HIGHLIGHTER_OPACITY = 0.4;

/**
 * The color to draw a highlighter band in so that the dark theme's inversion of the whole drawing (board.css:
 * invert 93% and hue-rotate 180) brings back about the color that was picked. Without it a light marker comes
 * out dark on the dark board (the owner's report from an iPhone). It's worked out here, not by a CSS filter on
 * the band, which Safari doesn't apply to an SVG shape. The steps are invert, hue-rotate 190 and saturate 1.5,
 * fitted over the five quick picks so each keeps its hue; a yellow can't be reached exactly and comes out pale.
 * A color it can't read is returned as it was.
 */
export function darkHighlighterColor(color: string): string {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return color;
  const hex = m[1]!.length === 3 ? m[1]!.replace(/./g, (c) => c + c) : m[1]!;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  let rgb = [0, 2, 4].map((i) => 1 - parseInt(hex.slice(i, i + 2), 16) / 255);
  const apply = (rows: number[][]) =>
    (rgb = rows.map((r) => clamp(r[0]! * rgb[0]! + r[1]! * rgb[1]! + r[2]! * rgb[2]!)));
  const angle = (190 * Math.PI) / 180;
  const [c, sn] = [Math.cos(angle), Math.sin(angle)];
  apply([
    [0.213 + c * 0.787 - sn * 0.213, 0.715 - c * 0.715 - sn * 0.715, 0.072 - c * 0.072 + sn * 0.928],
    [0.213 - c * 0.213 + sn * 0.143, 0.715 + c * 0.285 + sn * 0.14, 0.072 - c * 0.072 - sn * 0.283],
    [0.213 - c * 0.213 - sn * 0.787, 0.715 - c * 0.715 + sn * 0.715, 0.072 + c * 0.928 + sn * 0.072],
  ]);
  const k = 1.5;
  apply([
    [0.213 + 0.787 * k, 0.715 - 0.715 * k, 0.072 - 0.072 * k],
    [0.213 - 0.213 * k, 0.715 + 0.285 * k, 0.072 - 0.072 * k],
    [0.213 - 0.213 * k, 0.715 - 0.715 * k, 0.072 + 0.928 * k],
  ]);
  return `#${rgb
    .map((v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** How wide a pen or highlighter stroke is drawn, in canvas units. */
export function freehandSize(obj: Pick<Freehand, "style" | "highlighter">): number {
  return obj.style.strokeWidth * (obj.highlighter ? HIGHLIGHTER_SIZE_PER_WIDTH : PEN_SIZE_PER_WIDTH);
}

/**
 * How thick a shape's outline, a line or an arrow is drawn for the board's line width: thicker than the
 * width itself, to match the pen (strokeWidths.ts, shared with the Excalidraw board until 1.8).
 */
export function drawnStrokeWidth(kind: string, width: number): number {
  return toExcalidrawWidth(kind, width);
}

type Measure = (latex: string, fontSize: number) => { width: number; height: number };

/** Until the math layer brings in MathLive's measuring (MathLayer.tsx), an equation's box is estimated. */
let measureEquation: Measure = (latex, fontSize) => {
  const padding = Math.round(fontSize * 0.3);
  return { width: Math.max(1, latex.length) * fontSize * 0.6 + padding * 2, height: fontSize * 1.6 + padding * 2 };
};

/**
 * Sets how equations are measured. MathLayer.tsx sets `measureEquation` from equationMarkup.ts, so this
 * module's pure geometry doesn't load MathLive itself.
 */
export function setEquationMeasure(measure: Measure): void {
  measureEquation = measure;
  equationSizes.clear();
}

const equationSizes = new Map<string, { width: number; height: number }>();

type TextMeasure = (text: string, fontSize: number) => { width: number; height: number } | null;
let measureTextMath: TextMeasure = () => null;
const textMathSizes = new Map<string, { width: number; height: number }>();

/**
 * Sets how text with formulas in it is measured: laid out as the HTML layer lays it out (MathLayer.tsx
 * sets it), so its box, ring and handles match what's drawn. Returns null where there's no page to lay
 * it out in, and the box is guessed instead.
 */
export function setTextMathMeasure(measure: TextMeasure): void {
  measureTextMath = measure;
  textMathSizes.clear();
}

/** Forgets measured sizes (the fonts finished loading, so what was measured in a fallback is wrong). */
export function forgetMeasuredBoxes(): void {
  equationSizes.clear();
  textMathSizes.clear();
}

function textMathSize(obj: { text: string; fontSize: number }): { width: number; height: number } | null {
  const key = `${obj.fontSize}|${obj.text}`;
  let size = textMathSizes.get(key) ?? null;
  if (!size) {
    size = measureTextMath(obj.text, obj.fontSize);
    if (size && (typeof document === "undefined" || !document.fonts || document.fonts.status === "loaded")) {
      if (textMathSizes.size > 2000) textMathSizes.clear();
      textMathSizes.set(key, size);
    }
  }
  return size;
}

/**
 * An equation's box: its typeset size (with its worked steps) plus padding, measured as the Excalidraw
 * board measures it (`measureEquation`), so its glyphs, focus ring and bounds agree on both boards. Kept
 * per LaTeX and size, since measuring lays the markup out in the page.
 */
export function equationSize(obj: Equation | System): { width: number; height: number } {
  const latex = obj.type === "system" ? systemDrawnLatex(obj) : workedLatex(obj.latex, obj.solving);
  const key = `${obj.fontSize}|${latex}`;
  let size = equationSizes.get(key);
  if (!size) {
    size = measureEquation(latex, obj.fontSize);
    // Not kept until the math fonts have loaded, since a fallback font measures a different size.
    if (typeof document === "undefined" || !document.fonts || document.fonts.status === "loaded") {
      if (equationSizes.size > 2000) equationSizes.clear();
      equationSizes.set(key, size);
    }
  }
  return size;
}

/** The room round a sticky note's writing, for its font size. */
export const notePadding = (fontSize: number) => Math.round(Math.max(10, fontSize * 0.6));

/**
 * A sticky note's card: its size, or taller when its writing needs more room (it grows downward as text is
 * added), and the lines of its text wrapped inside the padding.
 */
export function noteLayout(obj: Note): { width: number; height: number; lines: string[]; padding: number } {
  const padding = notePadding(obj.fontSize);
  const width = Math.max(1, obj.size.width);
  const laid = layoutText(
    { text: obj.text, fontSize: obj.fontSize, width: Math.max(1, width - padding * 2) },
    LINE_HEIGHT,
  );
  return { width, height: Math.max(obj.size.height, laid.height + padding * 2), lines: laid.lines, padding };
}

/** The size a glossary picture is drawn at (src/ui/glossary/GlossaryPicture.tsx), and the line height on a card. */
export const GLOSSARY_PICTURE_SIZE = { width: 280, height: 170 };
export const GLOSSARY_LINE_HEIGHT = 1.4;

/** One run of lines on a glossary card, from `y` down. */
export interface CardBlock {
  readonly kind: "heading" | "body" | "label" | "missing";
  readonly lines: string[];
  readonly size: number;
  readonly y: number;
}

/**
 * A glossary card laid out: the word as a heading, its meaning, an "Example" label and the example in a sentence,
 * then the picture, in one column with room round everything. Its height follows its content. A word the glossary
 * no longer has gets a message instead (and the card stays editable).
 */
export function glossaryCardLayout(obj: GlossaryCard): {
  width: number;
  height: number;
  padding: number;
  entry: GlossaryEntry | undefined;
  blocks: CardBlock[];
  picture: { x: number; y: number; width: number; height: number } | null;
} {
  const entry = glossaryEntry(obj.term);
  const padding = Math.round(Math.max(16, obj.fontSize * 1.1));
  const gap = Math.round(obj.fontSize * 0.7);
  const width = Math.max(1, obj.width);
  const inner = Math.max(1, width - padding * 2);
  const blocks: CardBlock[] = [];
  let y = padding;
  const add = (kind: CardBlock["kind"], text: string, size: number, bold: boolean, after = gap) => {
    const laid = layoutText({ text, fontSize: size, width: inner, bold }, GLOSSARY_LINE_HEIGHT);
    blocks.push({ kind, lines: laid.lines, size, y });
    y += laid.height + after;
  };
  const headSize = Math.round(obj.fontSize * 1.4 * 10) / 10;
  if (!entry) {
    add("heading", obj.term || "Glossary card", headSize, true);
    add(
      "missing",
      "This word isn't in the glossary any more. Use Change word to pick another.",
      obj.fontSize,
      false,
      0,
    );
    return { width, height: y + padding, padding, entry, blocks, picture: null };
  }
  // The rule under the heading takes a little room of its own.
  add("heading", entry.word, headSize, true, gap + 6);
  add("body", entry.definition, obj.fontSize, Boolean(obj.bold));
  add("label", "Example", Math.max(14, Math.round(obj.fontSize * 0.85)), true, Math.round(gap / 3));
  add("body", entry.example.says, obj.fontSize, Boolean(obj.bold));
  const scale = Math.min(1, inner / GLOSSARY_PICTURE_SIZE.width);
  const picture = {
    x: padding,
    y,
    width: GLOSSARY_PICTURE_SIZE.width * scale,
    height: GLOSSARY_PICTURE_SIZE.height * scale,
  };
  return { width, height: y + picture.height + padding, padding, entry, blocks, picture };
}

/** An object's box before rotation, relative to its `position`. Text is estimated until step 13. */
export function localBox(obj: DocObject): Bounds {
  switch (obj.type) {
    case "equation":
    case "system": {
      const { width, height } = equationSize(obj);
      return { minX: 0, minY: 0, maxX: width, maxY: height };
    }
    case "text": {
      // Its own size, measured in its font (text with formulas in it is laid out by the HTML layer, so it's
      // estimated).
      if (!hasInlineMath(obj.text)) {
        const { width, height } = layoutText(obj, LINE_HEIGHT);
        return { minX: 0, minY: 0, maxX: width, maxY: height };
      }
      const measured = textMathSize(obj);
      if (measured) return { minX: 0, minY: 0, maxX: measured.width, maxY: measured.height };
      const b = estimatedBounds([obj])!;
      return { minX: 0, minY: 0, maxX: b.maxX - obj.position.x, maxY: b.maxY - obj.position.y };
    }
    case "note": {
      const { width, height } = noteLayout(obj);
      return { minX: 0, minY: 0, maxX: width, maxY: height };
    }
    case "glossaryCard": {
      const { width, height } = glossaryCardLayout(obj);
      return { minX: 0, minY: 0, maxX: width, maxY: height };
    }
    case "xbox": {
      const { width, height } = xboxSize(obj.unit);
      return { minX: 0, minY: 0, maxX: width, maxY: height };
    }
    case "calculator": {
      const { width, height } = calculatorSize(obj.unit);
      return { minX: 0, minY: 0, maxX: width, maxY: height };
    }
    case "tiles":
      return { minX: 0, minY: 0, maxX: obj.size.width, maxY: obj.size.height };
    case "gridMath": {
      const { width, height } = gridMathSize(obj);
      return { minX: 0, minY: 0, maxX: width, maxY: height };
    }
    case "freehand":
    case "shape":
      if (obj.points.length) return boundsOfPoints(obj.points);
      return { minX: 0, minY: 0, maxX: obj.size.width, maxY: obj.size.height };
    default:
      return { minX: 0, minY: 0, maxX: obj.size.width, maxY: obj.size.height };
  }
}

/** The point an object turns about, relative to its `position`: the middle of its box. */
export function rotationCenter(obj: DocObject): Point {
  const b = localBox(obj);
  return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
}

const tidy = (n: number) => Number(n.toFixed(3));

/** The `transform` that places an object's own drawing (made from (0, 0)) on the board. */
export function objectTransform(obj: DocObject): string {
  const move = `translate(${tidy(obj.position.x)} ${tidy(obj.position.y)})`;
  if (!obj.rotation) return move;
  const c = rotationCenter(obj);
  return `${move} rotate(${tidy(obj.rotation)} ${tidy(c.x)} ${tidy(c.y)})`;
}

/** Turns a point about a center by `degrees` clockwise on screen (y down). */
export function rotatePoint(p: Point, center: Point, degrees: number): Point {
  if (!degrees) return p;
  const a = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(a), Math.sin(a)];
  const dx = p.x - center.x;
  const dy = p.y - center.y;
  return { x: center.x + dx * cos - dy * sin, y: center.y + dx * sin + dy * cos };
}

/** The object's box as it sits on the board, unrotated, in canvas units (Excalidraw's element box). */
export function placedBox(obj: DocObject): Bounds {
  const b = localBox(obj);
  const { x, y } = obj.position;
  return { minX: x + b.minX, minY: y + b.minY, maxX: x + b.maxX, maxY: y + b.maxY };
}

/** The box an object takes up as drawn, rotation included, in canvas units. */
export function drawnBounds(obj: DocObject): Bounds {
  const b = localBox(obj);
  const c = rotationCenter(obj);
  const corners = [
    { x: b.minX, y: b.minY },
    { x: b.maxX, y: b.minY },
    { x: b.maxX, y: b.maxY },
    { x: b.minX, y: b.maxY },
  ].map((p) => rotatePoint(p, c, obj.rotation));
  const r = boundsOfPoints(corners);
  const { x, y } = obj.position;
  return { minX: x + r.minX, minY: y + r.minY, maxX: x + r.maxX, maxY: y + r.maxY };
}

/** The box all these objects take up as drawn; null for none. */
export function boundsOfObjects(objects: readonly DocObject[]): Bounds | null {
  if (objects.length === 0) return null;
  const all = objects.map(drawnBounds);
  return {
    minX: Math.min(...all.map((b) => b.minX)),
    minY: Math.min(...all.map((b) => b.minY)),
    maxX: Math.max(...all.map((b) => b.maxX)),
    maxY: Math.max(...all.map((b) => b.maxY)),
  };
}

/** A rectangle's corner radius, as Excalidraw rounds it. */
export function cornerRadius(width: number, height: number): number {
  const side = Math.min(Math.abs(width), Math.abs(height));
  return Math.min(MAX_CORNER_RADIUS, side * 0.25);
}

/** A diamond with its corners at the middles of a width by height box's sides. */
export function diamondPoints(width: number, height: number): string {
  const [w, h] = [tidy(width), tidy(height)];
  return `${tidy(w / 2)},0 ${w},${tidy(h / 2)} ${tidy(w / 2)},${h} 0,${tidy(h / 2)}`;
}

export function pointsAttribute(points: readonly Point[]): string {
  return points.map((p) => `${tidy(p.x)},${tidy(p.y)}`).join(" ");
}

/**
 * An arrowhead's two sides at the last point of a line: [one side's end, the tip, the other side's end],
 * or null when there's no last segment to point along. As Excalidraw draws its "arrow" head: sides
 * ARROWHEAD_SIZE long (at most half the last segment), ARROWHEAD_ANGLE degrees from the line.
 */
export function arrowheadPoints(points: readonly Point[]): [Point, Point, Point] | null {
  if (points.length < 2) return null;
  const tip = points[points.length - 1]!;
  const before = points[points.length - 2]!;
  const length = Math.hypot(tip.x - before.x, tip.y - before.y);
  if (length === 0) return null;
  const size = Math.min(ARROWHEAD_SIZE, length * 0.5);
  const back = { x: tip.x - ((tip.x - before.x) / length) * size, y: tip.y - ((tip.y - before.y) / length) * size };
  return [rotatePoint(back, tip, -ARROWHEAD_ANGLE), tip, rotatePoint(back, tip, ARROWHEAD_ANGLE)];
}

/** The point halfway along a line's length, where its text is written. */
export function midpointAlong(points: readonly Point[]): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i]!.x, p.y - points[i]!.y));
  let rest = lengths.reduce((a, b) => a + b, 0) / 2;
  for (let i = 0; i < lengths.length; i++) {
    const l = lengths[i]!;
    if (rest <= l && l > 0) {
      const [a, b] = [points[i]!, points[i + 1]!];
      return { x: a.x + ((b.x - a.x) * rest) / l, y: a.y + ((b.y - a.y) * rest) / l };
    }
    rest -= l;
  }
  return points[points.length - 1]!;
}

/**
 * A pen stroke as a filled outline path: `perfect-freehand`, the same thickness all along, however fast or
 * slow it was drawn (the owner's request, 30 November 2026: simulated pressure made slow strokes thicker),
 * smoothed, the stroke finished.
 */
export function freehandPath(points: readonly Point[], width: number, perWidth = PEN_SIZE_PER_WIDTH): string {
  const input = points.length ? points.map((p) => [p.x, p.y]) : [[0, 0]];
  const outline = getStroke(input, {
    simulatePressure: false,
    size: width * perWidth,
    thinning: 0,
    smoothing: 0.5,
    streamline: 0.5,
    last: true,
  });
  if (outline.length === 0) return "";
  // Quadratic curves through the midpoints between outline points, closed (Excalidraw's getSvgPathFromStroke).
  const mid = (a: number[], b: number[]) => [(a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2];
  const fmt = (p: number[]) => `${tidy(p[0]!)} ${tidy(p[1]!)}`;
  const parts = [`M ${fmt(outline[0]!)} Q`];
  outline.forEach((p, i) => {
    const next = outline[(i + 1) % outline.length]!;
    parts.push(fmt(p), fmt(mid(p, next)));
  });
  return `${parts.join(" ")} Z`;
}

/** Text's lines, each drawn as its own `<tspan>`. */
export function textLines(text: string): string[] {
  return text.split(/\r?\n/);
}

/**
 * An element id made from an object's id, usable in `url(#…)` and `aria-describedby`. Object ids can be
 * any string in a saved file, so anything but letters, digits, - and _ is spelled out as its code.
 */
export function elementIdFor(prefix: string, objectId: string): string {
  return `${prefix}-${objectId.replace(/[^A-Za-z0-9_-]/g, (c) => `_${c.codePointAt(0)!.toString(16)}_`)}`;
}

/** The id of a frame's clip path. */
export function clipIdFor(frameId: string): string {
  return elementIdFor("mc-clip", frameId);
}

/** The frame an object is cut off by: its own frame's id, when that frame is on the board. */
export function clipFrameOf(doc: WorkspaceDocument, obj: DocObject): string | undefined {
  if (obj.type === "frame" || !obj.frameId) return undefined;
  return doc.objects[obj.frameId]?.type === "frame" ? obj.frameId : undefined;
}
