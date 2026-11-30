/**
 * Laying out text on the new board (docs/canvas-plan.md, section 3, step 13): the lines text inside a shape
 * is wrapped to, as the Excalidraw board wraps a shape's label. Widths are measured with a canvas in the
 * board's font (cached), or estimated where there's no canvas (jsdom).
 */

/** How wide text is, in canvas units; `style` is a CSS font's style and weight ("italic bold"), if any. */
export type Measure = (text: string, fontSize: number, style?: string) => number;

const widths = new Map<string, number>();
let context: CanvasRenderingContext2D | null | undefined;

/** The font text on the board is written in: the student's font setting (--mc-font). */
function boardFont(): string {
  if (typeof document === "undefined") return "sans-serif";
  return getComputedStyle(document.documentElement).getPropertyValue("--mc-font").trim() || "sans-serif";
}

/** How wide `text` is at `fontSize` in the board's font, in canvas units. */
export const measureText: Measure = (text, fontSize, style = "") => {
  const font = boardFont();
  const key = `${style}|${font}|${fontSize}|${text}`;
  const known = widths.get(key);
  if (known !== undefined) return known;
  if (context === undefined) {
    try {
      context = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
    } catch {
      context = null;
    }
  }
  let width: number;
  if (context) {
    context.font = `${style ? `${style} ` : ""}${fontSize}px ${font}`;
    width = context.measureText(text).width;
  } else width = text.length * fontSize * 0.6;
  // Not kept until the fonts have loaded: a fallback font measures differently.
  if (typeof document === "undefined" || !document.fonts || document.fonts.status === "loaded") {
    if (widths.size > 5000) widths.clear();
    widths.set(key, width);
  }
  return width;
};

/**
 * `text` in lines no wider than `maxWidth`: its own lines, each wrapped at spaces, a word longer than the
 * width broken where it must be. An empty line stays a line.
 */
export function wrapText(
  text: string,
  fontSize: number,
  maxWidth: number,
  measure: Measure = measureText,
  style = "",
): string[] {
  const m = (t: string, size: number) => measure(t, size, style);
  const out: string[] = [];
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (line === "" || m(line, fontSize) <= maxWidth) {
      out.push(line);
      continue;
    }
    let current = "";
    for (const word of line.split(/(?<= )/)) {
      const tried = current + word;
      if (m(tried.trimEnd(), fontSize) <= maxWidth) {
        current = tried;
        continue;
      }
      if (current) out.push(current.trimEnd());
      current = "";
      // A word too long for the width on its own is broken where it must be.
      let rest = word;
      while (m(rest.trimEnd(), fontSize) > maxWidth && rest.length > 1) {
        let cut = rest.length - 1;
        while (cut > 1 && m(rest.slice(0, cut), fontSize) > maxWidth) cut--;
        out.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      current = rest;
    }
    out.push(current.trimEnd());
  }
  return out;
}

/** A text object's style, as a CSS font prefix for measuring ("italic bold"), or "". */
export function fontStyleOf(obj: { bold?: boolean; italic?: boolean }): string {
  return [obj.italic ? "italic" : "", obj.bold ? "bold" : ""].filter(Boolean).join(" ");
}

/**
 * A text object's lines and box (the owner's request, 30 November 2026: the box is the text's own size, as in
 * Excalidraw): wrapped at its width when it has one, else its own lines, as wide as the longest; each line
 * `lineHeight` font sizes tall.
 */
export function layoutText(
  obj: { text: string; fontSize: number; width?: number; bold?: boolean; italic?: boolean },
  lineHeight: number,
  measure: Measure = measureText,
): { lines: string[]; width: number; height: number } {
  const style = fontStyleOf(obj);
  const lines = obj.width
    ? wrapText(obj.text, obj.fontSize, obj.width, measure, style)
    : obj.text.replace(/\r\n?/g, "\n").split("\n");
  const widest = Math.max(0, ...lines.map((l) => measure(l, obj.fontSize, style)));
  // An empty text still has room for the caret.
  const width = obj.width ?? Math.max(widest, obj.fontSize * 0.5);
  return { lines, width, height: Math.max(1, lines.length) * obj.fontSize * lineHeight };
}
