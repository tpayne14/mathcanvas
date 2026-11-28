/**
 * How thick Excalidraw draws each kind of element for the board's line widths.
 *
 * Excalidraw draws a pen stroke (freedraw) as an inked outline 4.25 times its
 * strokeWidth across, thinned and thickened as if by pressure, but a shape's
 * outline, a line or an arrow just strokeWidth pixels wide: at the same
 * "Medium", a pen stroke came out about 8 pixels thick and a rectangle 2. So
 * the document keeps the board's line widths as they are (thin 1, medium 2,
 * thick 4: what the style bar, descriptions and saved boards use), and shapes,
 * lines and arrows are drawn this much thicker in Excalidraw, to match what the
 * pen draws at the same width (measured in the app: about 2.5, 8 and 24 pixels).
 */

/** The board's line width, and how thick Excalidraw draws a shape's outline, line or arrow for it. */
const OUTLINE: readonly (readonly [number, number])[] = [
  [0, 0],
  [1, 2.5],
  [2, 8],
  [4, 24],
];

/** The kinds of element whose strokeWidth is drawn as a plain stroke, unlike the pen's. */
const OUTLINED = new Set(["rectangle", "ellipse", "diamond", "line", "arrow"]);

/** Whether an element (or a tool that draws one) of this type is drawn thicker to match the pen. */
export const isOutlined = (type: string) => OUTLINED.has(type);

const tidy = (n: number) => Number(n.toPrecision(12));

/** Straight between the measured widths, and on past the last at the same slope. */
function along(points: readonly (readonly [number, number])[], value: number, from: 0 | 1, to: 0 | 1): number {
  if (!(value > 0)) return 0;
  for (let i = 1; i < points.length; i++) {
    const [p, q] = [points[i - 1]!, points[i]!];
    if (value <= q[from] || i === points.length - 1) {
      return tidy(p[to] + ((value - p[from]) / (q[from] - p[from])) * (q[to] - p[to]));
    }
  }
  return value;
}

/** The strokeWidth to give an Excalidraw element of `type` drawn at the board's line width `width`. */
export function toExcalidrawWidth(type: string, width: number): number {
  return isOutlined(type) ? along(OUTLINE, width, 0, 1) : width;
}

/** The board's line width for an Excalidraw element of `type` drawn with `strokeWidth`. */
export function fromExcalidrawWidth(type: string, strokeWidth: number): number {
  return isOutlined(type) ? along(OUTLINE, strokeWidth, 1, 0) : strokeWidth;
}
