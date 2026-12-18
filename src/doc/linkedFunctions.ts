import { effectiveLinks } from "./connections";
import { crossingOf } from "../math/systems";
import { rowsOf, isSystemLatex, joinRows } from "../math/systemRows";
import { createGraphFunction } from "./factories";
import { rowEquation } from "./gridConvert";
import type {
  Equation,
  System,
  Graph,
  GraphFunction,
  GraphPoint,
  GridMath,
  GridRow,
  ObjectId,
  WorkspaceDocument,
} from "./types";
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

/**
 * The equations and systems in the document linked to this graph, in the board's order. A system is linked as a
 * whole, through its one port, and puts each of its functions on the graph.
 */
export function equationsLinkedTo(doc: WorkspaceDocument, graphId: ObjectId): (Equation | System)[] {
  const joined = new Set(
    effectiveLinks(doc)
      .filter((l) => l.to.object === graphId && l.to.function === undefined && l.to.column === undefined)
      .map((l) => l.from.object),
  );
  return doc.order.flatMap((id) => {
    const obj = objectOf(doc, id);
    return (obj?.type === "equation" || obj?.type === "system") && joined.has(id) ? [obj] : [];
  });
}

/**
 * The rows of grid math wired to this graph (Track P, step P5), in the board's order and each block's row order:
 * a row is the output, so the graph draws what the row says as its boxes change.
 */
export function rowsLinkedTo(doc: WorkspaceDocument, graphId: ObjectId): { block: GridMath; row: GridRow }[] {
  const joined = new Set(
    effectiveLinks(doc)
      .filter((l) => l.to.object === graphId && l.to.function === undefined && l.to.column === undefined)
      .flatMap((l) => (l.from.function !== undefined ? [`${l.from.object}/${l.from.function}`] : [])),
  );
  return doc.order.flatMap((id) => {
    const block = objectOf(doc, id);
    return block?.type === "gridMath"
      ? block.gridRows.filter((row) => joined.has(`${id}/${row.id}`)).map((row) => ({ block, row }))
      : [];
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
  draft?: Readonly<Record<ObjectId, string>> | null,
): GraphFunction[] {
  return (
    equationsLinkedTo(doc, graph.id)
      .flatMap((eq) =>
        eq.type === "system"
          ? // A system adds one function for each of its rows, in its own order, with ids that stay as rows come and go.
            eq.rows
              .map((row) => ({ id: `${eq.id}:${row.id}`, latex: draft?.[row.id] ?? row.latex }))
              .filter((row) => row.latex.trim())
              .map((row) => ({ ...row, whole: true }))
          : [{ id: eq.id, latex: draft?.[eq.id] ?? eq.latex, whole: false }],
      )
      .filter((eq) => eq.latex.trim())
      // A system of equations adds one function for each of its equations: both lines are drawn.
      .flatMap((eq) =>
        !eq.whole && isSystemLatex(eq.latex)
          ? rowsOf(eq.latex)
              .filter((row) => row.trim())
              .map((row, n) => ({ id: `${eq.id}:${n + 1}`, latex: row }))
          : [eq],
      )
      .concat(
        // A row of boxes wired to the graph: its boxes joined, when they say an equation (words and empty rows draw nothing).
        rowsLinkedTo(doc, graph.id).flatMap(({ block, row }) => {
          const latex = rowEquation(row);
          return latex ? [{ id: `${block.id}:${row.id}`, latex, whole: true }] : [];
        }),
      )
      .map((eq, i) => createGraphFunction(eq.latex, graph.functions.length + i, `${LINKED_FUNCTION_PREFIX}${eq.id}`))
  );
}

/** The color of the point where a linked system's lines cross. */
export const CROSSING_COLOR = "#c2255c";

/** Linked systems' crossing points' ids start with this. */
export const CROSSING_PREFIX = "system:";

export const isCrossingId = (id: string) => id.startsWith(CROSSING_PREFIX);

/**
 * Where the lines of each system linked to this graph cross, as points on it (worked out when drawn, never
 * stored, like a table's points). A system whose lines are parallel or the same has none.
 */
export function crossingPoints(doc: WorkspaceDocument, graphId: ObjectId): GraphPoint[] {
  return equationsLinkedTo(doc, graphId).flatMap((eq) => {
    const latex = eq.type === "system" ? joinRows(eq.rows.map((r) => r.latex).filter((l) => l.trim())) : eq.latex;
    if (!isSystemLatex(latex)) return [];
    const at = crossingOf(latex);
    if (!at) return [];
    return [
      {
        id: `${CROSSING_PREFIX}${eq.id}`,
        name: `(${at.x}, ${at.y})`,
        x: at.x,
        y: at.y,
        open: false,
        color: CROSSING_COLOR,
        hideName: false,
      },
    ];
  });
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
