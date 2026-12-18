import { describe, expect, it } from "vitest";
import { TOOLS } from "../tools";
import { EVERYDAY_TOOLS, OTHER_TOOLS, WORKSPACES, workspaceOf, workspaceTools } from "./workspaces";

describe("course workspaces", () => {
  it("All tools shows every tool once, so nobody loses one", () => {
    expect([...EVERYDAY_TOOLS, ...workspaceTools("all")].sort()).toEqual([...TOOLS].sort());
  });
  it("each course shows only tools that exist, each once", () => {
    for (const w of WORKSPACES) {
      const tools = workspaceTools(w.id);
      expect(new Set(tools).size).toBe(tools.length);
      for (const t of tools) expect(OTHER_TOOLS).toContain(t);
    }
  });
  it("gives the course its tools", () => {
    expect(workspaceTools("algebra")).toEqual(["graph", "table", "numberLine", "gridMath"]);
    expect(workspaceTools("statistics")).toEqual(["table"]);
  });
  it("falls back to All tools for an unknown name", () => {
    expect(workspaceOf("nonsense").id).toBe("all");
    expect(workspaceOf(undefined).id).toBe("all");
  });
});
