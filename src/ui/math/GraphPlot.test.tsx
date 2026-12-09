import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Graph, GraphFunction } from "../../doc/types";
import { createActions } from "../../doc/actions";
import { createWorkspaceStore } from "../../doc/store";
import { describeFunction } from "../../math/graph";
import { GraphPlot } from "./GraphPlot";

const VIEW = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };
const plot = (functions: GraphFunction[]) =>
  render(
    <GraphPlot
      functions={functions}
      parameters={[]}
      view={VIEW}
      width={400}
      height={400}
      lineWidth={3}
      textSize={14}
    />,
  );

describe("a function's line style", () => {
  it("draws a solid line unless it is dashed, and a strict inequality's edge dashed anyway", () => {
    const { container } = plot([
      { id: "a", latex: "y=x", color: "#000" },
      { id: "b", latex: "y=2x", color: "#111", dash: true },
      { id: "c", latex: "y>x", color: "#222" },
      { id: "d", latex: "y\\ge x", color: "#333" },
    ]);
    const dash = (id: string) => container.querySelector(`[data-function="${id}"]`)?.getAttribute("stroke-dasharray");
    expect(dash("a")).toBeNull();
    expect(dash("b")).toBe("6 6");
    expect(dash("c")).toBe("6 6");
    expect(dash("d")).toBeNull();
  });

  it("is said aloud as dashed, and changing it is one undo step with its own name", () => {
    expect(
      describeFunction({ id: "f", latex: "y=x", color: "#000", dash: true }, { parameters: [], viewport: VIEW }),
    ).toMatch(/, drawn dashed$/);
    expect(describeFunction({ id: "f", latex: "y=x", color: "#000" }, { parameters: [], viewport: VIEW })).not.toMatch(
      /dashed/,
    );
    const store = createWorkspaceStore();
    const actions = createActions(store);
    const g = actions.addGraph({ position: { x: 0, y: 0 }, functions: ["y=x"] }) as Graph;
    const fn = g.functions[0]!;
    actions.updateGraphFunction(g.id, fn.id, { dash: true });
    expect(store.getState().lastEvent?.label).toBe("Made y equals x on Graph 1 dashed");
    const stored = store.getState().doc.objects[g.id];
    expect(stored?.type === "graph" && stored.functions[0]?.dash).toBe(true);
    actions.undo();
    const undone = store.getState().doc.objects[g.id];
    expect(undone?.type === "graph" && undone.functions[0]?.dash).toBeUndefined();
  });
});
