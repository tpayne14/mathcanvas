import type { MathfieldElement } from "mathlive";
import { announce } from "../../a11y/announcer";
import { readClipboard } from "../../doc/clipboard";
import { ADD_FUNCTION_EVENT } from "../../voice/voice";

/** What Excalidraw puts on the clipboard when something on the board is copied: its elements, as JSON. */
const BOARD_CLIPBOARD = "excalidraw/clipboard";

interface CopiedElement {
  readonly type?: unknown;
  readonly isDeleted?: unknown;
  readonly customData?: { readonly mathcanvas?: unknown };
}

/**
 * The math in what was copied from the board, in the board's order: each
 * equation's LaTeX, and each graph's functions. Empty for anything else
 * (text copied from somewhere, or shapes and drawings).
 */
export function copiedMath(text: string): string[] {
  // MathCanvas's own board: its objects, each checked.
  const own = readClipboard(text);
  if (own.length) {
    return own.flatMap((o) =>
      o.type === "equation"
        ? o.latex.trim()
          ? [o.latex]
          : []
        : o.type === "graph"
          ? o.functions.map((f) => f.latex).filter((l) => l.trim())
          : [],
    );
  }
  if (!text.includes(BOARD_CLIPBOARD)) return [];
  let data: { type?: unknown; elements?: unknown };
  try {
    data = JSON.parse(text) as typeof data;
  } catch {
    return [];
  }
  if (data?.type !== BOARD_CLIPBOARD || !Array.isArray(data.elements)) return [];
  const math: string[] = [];
  for (const el of data.elements as CopiedElement[]) {
    if (el?.type !== "embeddable" || el.isDeleted) continue;
    const content = el.customData?.mathcanvas as
      { type: "equation"; latex?: unknown } | { type: "graph"; functions?: unknown } | undefined;
    if (content?.type === "equation" && typeof content.latex === "string") {
      if (content.latex.trim()) math.push(content.latex);
    } else if (content?.type === "graph" && Array.isArray(content.functions)) {
      for (const fn of content.functions as { latex?: unknown }[]) {
        if (typeof fn?.latex === "string" && fn.latex.trim()) math.push(fn.latex);
      }
    }
  }
  return math;
}

/**
 * Pasting an equation or graph copied from the board into a math field (a
 * graph's function, a formula, the Add object dialog's math) puts in its math.
 * Excalidraw copies objects as JSON, which would otherwise land in the field
 * as a jumble of symbols. Several copied at once: in a graph's editor, the
 * first goes in the field and each other one becomes a function of its own;
 * anywhere else, only the first goes in. Returns a function that stops it.
 */
export function pasteMathIntoFields(): () => void {
  const onPaste = (e: ClipboardEvent) => {
    const field = e
      .composedPath()
      .find((node): node is MathfieldElement => node instanceof HTMLElement && node.tagName === "MATH-FIELD");
    if (!field || field.readOnly) return;
    const math = copiedMath(e.clipboardData?.getData("text/plain") ?? "");
    if (!math.length) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    field.insert(math[0]!, { insertionMode: "replaceSelection", selectionMode: "after", format: "latex" });
    const rest = math.slice(1);
    if (!rest.length) return;
    const editor = field.closest<HTMLElement>("[data-testid=graph-edit]");
    if (editor) {
      for (const latex of rest) editor.dispatchEvent(new CustomEvent(ADD_FUNCTION_EVENT, { detail: latex }));
      announce(`Pasted ${math.length} functions, each on its own row`);
    } else {
      announce(`Pasted the first of ${math.length} formulas`);
    }
  };
  document.addEventListener("paste", onPaste, true);
  return () => document.removeEventListener("paste", onPaste, true);
}
