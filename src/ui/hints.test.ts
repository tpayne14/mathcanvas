import { describe, expect, it } from "vitest";
import { EDITORS, MODES, TOOL_HINTS, hintFor, hintText, touchHintFor, type HintContext } from "./hints";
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
    expect(hintFor({ kind: "list" })).not.toBeNull();
  });

  it("tells the list's keys, which its footer used to print", () => {
    expect(hintText(hintFor({ kind: "list" })!)).toBe(
      "Arrows move · Enter edit · F2 rename · Del delete · Alt + arrows move on the board",
    );
  });

  it("tells the real keys for a table and a selection", () => {
    expect(hintText(hintFor({ kind: "editing", editor: "table" })!)).toBe(
      "Tab next cell · Enter next row · Ctrl+Enter insert row · Esc done",
    );
    expect(hintText(hintFor({ kind: "selection" })!)).toContain("Del to delete");
  });

  it("names Alt+= for a function or formula in a text object", () => {
    expect(hintText(hintFor({ kind: "editing", editor: "text" })!)).toBe(
      "Enter new line · Alt+= a function or formula · Esc done",
    );
  });

  it("tells how algebra tiles are edited, with no keys on a touch device", () => {
    const hint = hintFor({ kind: "editing", editor: "tiles" })!;
    expect(hintText(hint)).toBe("Enter to move the tiles by hand · or say “add two x tiles” · Arrows to nudge");
    expect(hintText(touchHintFor({ kind: "editing", editor: "tiles" })!)).not.toContain("Arrows");
    expect(hintText(hintFor({ kind: "mode", mode: "tiles" })!)).toContain("tray");
  });

  it("has a touch hint with no keys and no clicking for everything that has a hint", () => {
    const contexts: HintContext[] = [
      ...TOOLS.map((tool) => ({ kind: "tool", tool }) as const),
      ...EDITORS.map((editor) => ({ kind: "editing", editor }) as const),
      ...MODES.map((mode) => ({ kind: "mode", mode }) as const),
      { kind: "selection" },
      { kind: "list" },
    ];
    for (const context of contexts) {
      const hint = touchHintFor(context);
      expect(hint, JSON.stringify(context)).not.toBeNull();
      expect(hint!.some((p) => p.key)).toBe(false);
      expect(hintText(hint!)).not.toMatch(/click|esc\b|shift|enter|ctrl/i);
    }
  });
});
