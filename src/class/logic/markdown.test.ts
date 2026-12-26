import { describe, expect, it } from "vitest";
import document from "../../../docs/admin-review.md?raw";
import { parseMarkdown } from "./markdown";

describe("parseMarkdown", () => {
  it("reads headings, paragraphs and lists", () => {
    expect(parseMarkdown("# A\n\none\ntwo\n\n- x\n- y\n  more\n## B\nz")).toEqual([
      { type: "heading", level: 1, text: "A" },
      { type: "paragraph", text: "one two" },
      { type: "list", items: ["x", "y more"] },
      { type: "heading", level: 2, text: "B" },
      { type: "paragraph", text: "z" },
    ]);
  });

  it("keeps anything else as words", () => {
    expect(parseMarkdown("<img src=x onerror=alert(1)>")).toEqual([
      { type: "paragraph", text: "<img src=x onerror=alert(1)>" },
    ]);
  });

  it("reads the whole document for schools: nothing in it that would show as raw markup", () => {
    const blocks = parseMarkdown(document);
    expect(blocks[0]).toMatchObject({ type: "heading", level: 1 });
    expect(blocks.filter((b) => b.type === "heading" && b.level === 1)).toHaveLength(1);
    for (const block of blocks) {
      const words = block.type === "list" ? block.items : [block.text];
      for (const text of words) expect(text).not.toMatch(/[[\]`*<>|]|^#|^\d+\. /);
    }
  });
});
