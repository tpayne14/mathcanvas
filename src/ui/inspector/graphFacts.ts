import type { Graph } from "../../doc/types";
import { showsNumberLine } from "../../math/numberLine";
import { numberLineRows } from "../../math/numberLineSound";

/** Whether a graph has something to hear: Details shows its Listen and read section only then. */
export function graphHasSound(graph: Graph): boolean {
  const numberLine = showsNumberLine(graph.display, graph.functions);
  return numberLine ? numberLineRows(graph).length > 0 : graph.functions.length > 0 || Boolean(graph.plotLines?.length);
}
