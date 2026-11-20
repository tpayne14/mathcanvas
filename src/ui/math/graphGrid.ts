import type JXG from "jsxgraph";
import { axisSteps, gridLines, type AxisSteps } from "./gridSteps";

const GRID = "#c0c0c0";

/**
 * A graph's gridlines and the ticks on its axes, at steps that keep up with
 * zooming (see gridSteps): numbered lines a little darker, light lines between
 * them. The numbers themselves are written by AxisNumbers, at the same steps.
 * Drawn here rather than by JSXGraph's grid and tick spacing, which let the
 * space between gridlines grow to several times what's needed before filling
 * in, and let numbers crowd together at some zooms.
 *
 * `screenScale` says how many pixels on screen a board pixel takes. Returns a
 * function to call when that may have changed (the board was zoomed, or the
 * enlarged graph resized): it redraws the gridlines if they'd change.
 */
export function addGrid(board: JXG.Board, textSize: number, screenScale: () => number): () => void {
  let scale = screenScale() || 1;
  const steps = (): { x: AxisSteps; y: AxisSteps } => ({
    x: axisSteps(board.unitX, textSize, scale, board.canvasWidth),
    y: axisSteps(board.unitY, textSize, scale, board.canvasHeight),
  });

  // Each axis ticked at its own step (JSXGraph asks for it whenever the view changes).
  const axes = board.defaultAxes as unknown as Record<"x" | "y", JXG.Axis | undefined>;
  for (const key of ["x", "y"] as const) {
    const ticks = axes[key]?.defaultTicks as unknown as { getDistanceMajorTicks(): number } | undefined;
    if (ticks) ticks.getDistanceMajorTicks = () => steps()[key].label;
  }

  const lines = (numbered: boolean) => {
    const curve = board.create("curve", [[], []], {
      strokeColor: GRID,
      strokeOpacity: numbered ? 1 : 0.5,
      strokeWidth: 1,
      highlight: false,
      fixed: true,
      // Under the axes and everything plotted, like JSXGraph's own grid.
      layer: 1,
    }) as JXG.Curve & { updateDataArray(): void; rendNode?: Element };
    curve.rendNode?.setAttribute("data-gridlines", numbered ? "numbered" : "between");
    curve.updateDataArray = function (this: JXG.Curve) {
      const [left, top, right, bottom] = board.getBoundingBox() as [number, number, number, number];
      const { x, y } = steps();
      const xs: number[] = [];
      const ys: number[] = [];
      for (const at of numbered ? gridLines(left, right, x.label) : gridLines(left, right, x.line, x.label)) {
        xs.push(at, at, Number.NaN);
        ys.push(top, bottom, Number.NaN);
      }
      for (const at of numbered ? gridLines(bottom, top, y.label) : gridLines(bottom, top, y.line, y.label)) {
        xs.push(left, right, Number.NaN);
        ys.push(at, at, Number.NaN);
      }
      this.dataX = xs;
      this.dataY = ys;
    };
  };
  lines(false);
  lines(true);

  return () => {
    const next = screenScale();
    if (!(next > 0) || Math.abs(next - scale) <= scale * 1e-3) return;
    const before = steps();
    scale = next;
    const after = steps();
    if (after.x.line !== before.x.line || after.y.line !== before.y.line) board.update();
  };
}
