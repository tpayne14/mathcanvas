import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Every tooltip in the app is the shared dark one (`src/ui/base/Tooltip.tsx`), never the browser's own
 * `title` tooltip (owner list 16 December 2026, items 6 and 18). This reads every component's source and
 * fails when a plain element (`<button title=…>`, `<span title=…>`) carries a `title`, or a component that
 * passes it to the DOM does.
 *
 * Components named here take a `title` that is not a tooltip (a heading, or words the component itself shows
 * in the shared tooltip), so they are fine.
 */
const TITLE_IS_NOT_A_DOM_TITLE = new Set([
  // The base components turn `title` into the shared tooltip's words.
  "Button",
  "BaseButton",
  "ToggleButton",
  "ToolButton",
  "Switch",
  "Menu",
  // Headings and panel names.
  "Dialog",
  "Drawer",
  "ErrorCard",
  "Section",
  "ControlGroup",
  "Column",
  "ModePanel",
  "ContextBar",
  "ContextMenu",
  "LabelEditor",
  "MoreColors",
  "SoundRow",
]);

/** Every component's source, read as text (Vite's glob import, so no file-system types are needed). */
const SOURCES = import.meta.glob<string>(["/src/**/*.tsx", "!/src/**/*.test.tsx"], {
  query: "?raw",
  import: "default",
  eager: true,
});

describe("tooltips", () => {
  it("no control uses the browser's own title tooltip", () => {
    expect(Object.keys(SOURCES).length, "the glob found no source files").toBeGreaterThan(50);
    const bare: string[] = [];
    for (const [file, text] of Object.entries(SOURCES)) {
      const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const visit = (node: ts.Node) => {
        if (ts.isJsxAttribute(node) && node.name.getText() === "title") {
          const opening = node.parent.parent;
          const tag =
            ts.isJsxOpeningElement(opening) || ts.isJsxSelfClosingElement(opening) ? opening.tagName.getText() : "";
          if (!TITLE_IS_NOT_A_DOM_TITLE.has(tag)) {
            const { line } = tree.getLineAndCharacterOfPosition(node.getStart());
            bare.push(`${file}:${line + 1} <${tag} title=…>`);
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(tree);
    }
    expect(bare, "use <Tooltip label=…> from src/ui/base instead of a title attribute").toEqual([]);
  });
});
