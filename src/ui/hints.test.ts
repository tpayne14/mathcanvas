import { describe, expect, it } from "vitest";
import { EDITORS, MODES, TOOL_HINTS, hintFor, hintText } from "./hints";
import { TOOLS } from "./tools";

// This test is what makes the rule (docs/design-system.md, principle 5) bite: a new tool, mode or editor
// without a hint in src/ui/hints.ts fails here.
describe("key hints", () => {
  it("has a hint for every tool", () => {
    for (const tool of TOOLS) {
      const hint = hintFor({ kind: "tool", tool });
      expect(hint, `the ${tool} tool needs a hint in src/ui/hints.ts`).not.toBeNull();
      expect(hint!.length).toBeGreaterThan(0);
    }
    expect(Object.keys(TOOL_HINTS).sort()).toEqual([...TOOLS].sort());
  });

  it("has a hint for every editor, mode and a selection", () => {
    for (const editor of EDITORS) expect(hintFor({ kind: "editing", editor }), editor).not.toBeNull();
    for (const mode of MODES) expect(hintFor({ kind: "mode", mode }), mode).not.toBeNull();
    expect(hintFor({ kind: "selection" })).not.toBeNull();
  });

  it("tells the real keys for a table and a selection", () => {
    expect(hintText(hintFor({ kind: "editing", editor: "table" })!)).toBe(
      "Tab next cell · Enter next row · Ctrl+Enter insert row · Esc done",
    );
    expect(hintText(hintFor({ kind: "selection" })!)).toContain("Del to delete");
  });
});
