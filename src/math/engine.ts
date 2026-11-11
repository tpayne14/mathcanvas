import { ComputeEngine } from "@cortex-js/compute-engine";

/**
 * The app's single Compute Engine. Used to read LaTeX as MathJSON, find a
 * function's parameters and compile it for plotting. MathLive's fields are
 * given this instance too, so nothing is ever loaded from a CDN.
 */
export const ce = new ComputeEngine();

/** MathJSON for display ("Show LaTeX and MathJSON"). */
export function latexToMathJson(latex: string): string {
  try {
    return JSON.stringify(ce.parse(latex).json);
  } catch {
    return "null";
  }
}
