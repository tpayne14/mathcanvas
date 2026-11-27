/**
 * Laying out text on the new board (docs/canvas-plan.md, section 3, step 13): the lines text inside a shape
 * is wrapped to, as the Excalidraw board wraps a shape's label. Widths are measured with a canvas in the
 * board's font (cached), or estimated where there's no canvas (jsdom).
 */

export type Measure = (text: string, fontSize: number) => number;

const widths = new Map<string, number>();
let context: CanvasRenderingContext2D | null | undefined;

/** The font text on the board is written in: the student's font setting (--mc-font). */
function boardFont(): string {
  if (typeof document === "undefined") return "sans-serif";
  return getComputedStyle(document.documentElement).getPropertyValue("--mc-font").trim() || "sans-serif";
}

/** How wide `text` is at `fontSize` in the board's font, in canvas units. */
export const measureText: Measure = (text, fontSize) => {
  const font = boardFont();
  const key = `${font}|${fontSize}|${text}`;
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
    context.font = `${fontSize}px ${font}`;
    width = context.measureText(text).width;
  } else width = text.length * fontSize * 0.6;
  if (widths.size > 5000) widths.clear();
  widths.set(key, width);
  return width;
};

/**
 * `text` in lines no wider than `maxWidth`: its own lines, each wrapped at spaces, a word longer than the
 * width broken where it must be. An empty line stays a line.
 */
export function wrapText(text: string, fontSize: number, maxWidth: number, measure: Measure = measureText): string[] {
  const out: string[] = [];
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (line === "" || measure(line, fontSize) <= maxWidth) {
      out.push(line);
      continue;
    }
    let current = "";
    for (const word of line.split(/(?<= )/)) {
      const tried = current + word;
      if (measure(tried.trimEnd(), fontSize) <= maxWidth) {
        current = tried;
        continue;
      }
      if (current) out.push(current.trimEnd());
      current = "";
      // A word too long for the width on its own is broken where it must be.
      let rest = word;
      while (measure(rest.trimEnd(), fontSize) > maxWidth && rest.length > 1) {
        let cut = rest.length - 1;
        while (cut > 1 && measure(rest.slice(0, cut), fontSize) > maxWidth) cut--;
        out.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      current = rest;
    }
    out.push(current.trimEnd());
  }
  return out;
}
