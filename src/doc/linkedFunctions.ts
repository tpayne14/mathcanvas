import { createGraphFunction } from "./factories";
import type { Equation, Graph, GraphFunction, ObjectId, WorkspaceDocument } from "./types";
import { objectOf } from "./types";

/**
 * An equation linked to a graph (the owner's request of 1 December 2026; Phase 2, step G4): the graph shows
 * the equation as one of its functions, and follows it as it is typed. Like a table's points, the function is
 * worked out from the equation whenever the graph is drawn and never stored in the graph, so it can't go
 * stale, and unlinking or deleting either end simply stops showing it.
 */

/** Linked functions' ids start with this, so they can be told from the graph's own. */
export const LINKED_FUNCTION_PREFIX = "equation:";

export const isLinkedFunctionId = (id: string) => id.startsWith(LINKED_FUNCTION_PREFIX);

/** The equations in the document linked to this graph, in the board's order. */
export function equationsLinkedTo(doc: WorkspaceDocument, graphId: ObjectId): Equation[] {
  return doc.order.flatMap((id) => {
    const obj = objectOf(doc, id);
    return obj?.type === "equation" && obj.graphLink === graphId ? [obj] : [];
  });
}

/**
 * The functions the equations linked to this graph add to its own: each equation with something written in
 * it, in a color after the graph's own functions'.
 */
export function linkedFunctions(
  doc: WorkspaceDocument,
  graph: Pick<Graph, "id" | "functions">,
  /** An equation's text as it is being typed, before it is saved: it is used in place of the saved text. */
  draft?: { readonly id: ObjectId; readonly latex: string } | null,
): GraphFunction[] {
  return equationsLinkedTo(doc, graph.id)
    .map((eq) => ({ id: eq.id, latex: draft?.id === eq.id ? draft.latex : eq.latex }))
    .filter((eq) => eq.latex.trim())
    .map((eq, i) => createGraphFunction(eq.latex, graph.functions.length + i, `${LINKED_FUNCTION_PREFIX}${eq.id}`));
}

const kept = new Map<string, GraphFunction[]>();
const NONE: GraphFunction[] = [];

/** These functions as the same array as last time for the same functions, so an unchanged graph isn't drawn again. */
export function stableFunctions(functions: GraphFunction[]): GraphFunction[] {
  if (functions.length === 0) return NONE;
  const key = JSON.stringify(functions);
  const same = kept.get(key);
  if (same) return same;
  if (kept.size > 200) kept.clear();
  kept.set(key, functions);
  return functions;
}
