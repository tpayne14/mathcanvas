import { convertLatexToMarkup } from "mathlive";
import "../../math/mathlive-setup";

/**
 * MathLive's markup is generated from LaTeX, which may come from an imported
 * file. Links are the only way it could point anywhere, so they're removed.
 */
export function safeMarkup(latex: string): string {
  try {
    return convertLatexToMarkup(latex)
      .replace(/<a\b[^>]*>/gi, "")
      .replace(/<\/a>/gi, "");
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
  probe.innerHTML = safeMarkup(latex) || "&nbsp;";
  document.body.append(probe);
  const rect = probe.getBoundingClientRect();
  probe.remove();
  const width = rect.width || Math.max(1, latex.length) * fontSize * 0.6;
  const height = rect.height || fontSize * 1.6;
  return { width: Math.ceil(width) + padding * 2, height: Math.ceil(height) + padding * 2 };
}
