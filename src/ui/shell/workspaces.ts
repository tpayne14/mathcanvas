import type { AppTool } from "../tools";

/**
 * Course workspaces (Phase 1, 1.6): the tool dock shows the everyday tools always, then the tools of the course
 * chosen. "All tools" is the default, so nobody loses a tool; every tool stays reachable from the command box
 * and by its shortcut in any workspace.
 */
export const WORKSPACE_IDS = ["all", "elementary", "middle", "algebra", "geometry", "calculus", "statistics"] as const;
export type WorkspaceId = (typeof WORKSPACE_IDS)[number];

export interface Workspace {
  readonly id: WorkspaceId;
  readonly label: string;
  /** The tools that exist today for this course, in order. Undefined for "All tools": every tool. */
  readonly tools?: readonly AppTool[];
}

export const WORKSPACES: readonly Workspace[] = [
  { id: "all", label: "All tools" },
  { id: "elementary", label: "Elementary", tools: ["numberLine", "table", "gridMath"] },
  { id: "middle", label: "Middle school", tools: ["numberLine", "graph", "table", "geometry", "gridMath"] },
  { id: "algebra", label: "Algebra", tools: ["graph", "table", "numberLine", "gridMath"] },
  { id: "geometry", label: "Geometry", tools: ["geometry", "rectangle", "ellipse", "diamond", "line", "arrow"] },
  { id: "calculus", label: "Precalculus and calculus", tools: ["graph", "table"] },
  { id: "statistics", label: "Statistics", tools: ["table"] },
];

export const workspaceOf = (id: string | undefined): Workspace => WORKSPACES.find((w) => w.id === id) ?? WORKSPACES[0]!;

/** The tools always in the dock, whatever the workspace: the everyday ones and Move and Eraser. */
export const EVERYDAY_TOOLS: readonly AppTool[] = [
  "select",
  "freehand",
  "highlighter",
  "text",
  "note",
  "formula",
  "hand",
  "eraser",
];

/** Every tool the dock can show after the everyday ones, in the order "All tools" shows them. */
export const OTHER_TOOLS: readonly AppTool[] = [
  "rectangle",
  "ellipse",
  "diamond",
  "line",
  "arrow",
  "graph",
  "numberLine",
  "geometry",
  "table",
  "gridMath",
];

/** The tools the dock shows after the everyday ones for this workspace. */
export function workspaceTools(id: string | undefined): readonly AppTool[] {
  return workspaceOf(id).tools ?? OTHER_TOOLS;
}

export type ViewMode = "simple" | "advanced";
