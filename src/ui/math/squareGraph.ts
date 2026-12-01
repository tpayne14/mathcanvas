import { announce } from "../../a11y/announcer";
import type { WorkspaceActions } from "../../doc/actions";
import { displayName } from "../../doc/naming";
import { squaredGraph } from "../../doc/mathActions";
import type { Graph } from "../../doc/types";

/**
 * How much of a graph's height its sliders take on the board, in board units:
 * measured when it's drawn (the text size setting changes it), estimated from
 * its rows (2rem each, plus padding) when it's off screen.
 */
export function sliderStripHeight(graph: Graph): number {
  const strip = document.querySelector<HTMLElement>(
    `[data-object-id="${CSS.escape(graph.id)}"] [data-testid="graph-sliders"]`,
  );
  if (strip) return strip.offsetHeight;
  if (!graph.parameters.length) return 0;
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  return graph.parameters.length * 2 * rem + 0.5 * rem + 1;
}

/** Whether a graph is square already: Make square is offered only when it isn't (the owner's request). */
export function isSquareGraph(graph: Graph): boolean {
  return squaredGraph(graph, sliderStripHeight(graph)) === null;
}

/** "Make square": squares the graph up, or says it already is. */
export function makeGraphSquare(actions: WorkspaceActions, graph: Graph) {
  if (!actions.squareGraph(graph.id, sliderStripHeight(graph))) announce(`${displayName(graph)} is already square`);
}
