import { formatNumber, formatPair } from "../math/format";
import { nextPointName, parametersFor } from "../math/graph";
import { speakLatex } from "../math/speech";
import type { Command } from "./commands";
import { createGraphFunction, newId } from "./factories";
import { displayName } from "./naming";
import type { DocObject, Graph, GraphFunction, GraphParameter, ObjectId, Viewport } from "./types";

/** Actions for equations and graphs (SPEC Phase 2). Each is one undoable command. */
export interface MathActions {
  setLatex(id: ObjectId, latex: string): boolean;
  setGraphFunctions(id: ObjectId, functions: readonly GraphFunction[], label?: string): boolean;
  addGraphFunction(id: ObjectId, latex: string): boolean;
  updateGraphFunction(id: ObjectId, functionId: string, change: Partial<Omit<GraphFunction, "id">>): boolean;
  removeGraphFunction(id: ObjectId, functionId: string): boolean;
  setParameter(id: ObjectId, name: string, value: number): boolean;
  /** A value typed exactly. One outside the slider's range widens the range to fit, rather than being cut short. */
  typeParameter(id: ObjectId, name: string, value: number): boolean;
  setParameterRange(id: ObjectId, name: string, range: Partial<Pick<GraphParameter, "min" | "max" | "step">>): boolean;
  addPlotPoint(id: ObjectId, at: { x: number; y: number }): boolean;
  movePlotPoint(id: ObjectId, pointId: string, to: { x: number; y: number }): boolean;
  renamePlotPoint(id: ObjectId, pointId: string, name: string): boolean;
  removePlotPoint(id: ObjectId, pointId: string): boolean;
  setViewport(id: ObjectId, viewport: Viewport, label?: string): boolean;
  /** factor > 1 zooms in (shows less), < 1 zooms out, around the centre. */
  zoomGraph(id: ObjectId, factor: number): boolean;
  /** Moves the view by a fraction of its width/height, e.g. (0.25, 0) shows more to the right. */
  panGraph(id: ObjectId, fx: number, fy: number): boolean;
  resetGraphView(id: ObjectId): boolean;
}

interface Context {
  get(id: ObjectId): DocObject | undefined;
  execute(command: Command, label: string, coalesce?: string): boolean;
}

export const STANDARD_VIEWPORT: Viewport = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };

function clampToRange(value: number, p: Pick<GraphParameter, "min" | "max">): number {
  return Math.min(p.max, Math.max(p.min, value));
}

export function createMathActions({ get, execute }: Context): MathActions {
  const graph = (id: ObjectId): Graph | undefined => {
    const obj = get(id);
    return obj?.type === "graph" ? obj : undefined;
  };

  const actions: MathActions = {
    setLatex(id, latex) {
      const obj = get(id);
      if (obj?.type !== "equation") return false;
      const spoken = speakLatex(latex);
      return execute(
        { type: "update", id, patch: { latex } },
        spoken ? `Changed equation to ${spoken}` : "Cleared the equation",
      );
    },

    setGraphFunctions(id, functions, label) {
      const g = graph(id);
      if (!g) return false;
      const parameters = parametersFor(functions, g.parameters);
      return execute(
        { type: "update", id, patch: { functions: [...functions], parameters } },
        label ?? `Changed the functions on ${displayName(g)}`,
      );
    },

    addGraphFunction(id, latex) {
      const g = graph(id);
      if (!g) return false;
      const fn = createGraphFunction(latex, g.functions.length);
      return actions.setGraphFunctions(
        id,
        [...g.functions, fn],
        `Added ${speakLatex(latex) || "a function"} to ${displayName(g)}`,
      );
    },

    updateGraphFunction(id, functionId, change) {
      const g = graph(id);
      const current = g?.functions.find((f) => f.id === functionId);
      if (!g || !current) return false;
      const next = g.functions.map((f) => (f.id === functionId ? { ...f, ...change } : f));
      const label =
        change.latex !== undefined
          ? `Changed a function on ${displayName(g)} to ${speakLatex(change.latex) || "nothing"}`
          : `Recoloured ${speakLatex(current.latex)} on ${displayName(g)}`;
      return actions.setGraphFunctions(id, next, label);
    },

    removeGraphFunction(id, functionId) {
      const g = graph(id);
      const current = g?.functions.find((f) => f.id === functionId);
      if (!g || !current) return false;
      return actions.setGraphFunctions(
        id,
        g.functions.filter((f) => f.id !== functionId),
        `Removed ${speakLatex(current.latex) || "a function"} from ${displayName(g)}`,
      );
    },

    setParameter(id, name, value) {
      const g = graph(id);
      const param = g?.parameters.find((p) => p.name === name);
      if (!g || !param) return false;
      const clamped = clampToRange(value, param);
      const parameters = g.parameters.map((p) => (p.name === name ? { ...p, value: clamped } : p));
      return execute(
        { type: "update", id, patch: { parameters } },
        `Set ${name} to ${formatNumber(clamped)} on ${displayName(g)}`,
        `slider:${id}:${name}`,
      );
    },

    typeParameter(id, name, value) {
      const g = graph(id);
      const param = g?.parameters.find((p) => p.name === name);
      if (!g || !param || !Number.isFinite(value)) return false;
      const next = { ...param, value, min: Math.min(param.min, value), max: Math.max(param.max, value) };
      const parameters = g.parameters.map((p) => (p.name === name ? next : p));
      const widened =
        next.max > param.max
          ? `; its slider now goes up to ${formatNumber(next.max)}`
          : next.min < param.min
            ? `; its slider now goes down to ${formatNumber(next.min)}`
            : "";
      return execute(
        { type: "update", id, patch: { parameters } },
        `Set ${name} to ${formatNumber(value)} on ${displayName(g)}${widened}`,
      );
    },

    setParameterRange(id, name, range) {
      const g = graph(id);
      const param = g?.parameters.find((p) => p.name === name);
      if (!g || !param) return false;
      const next = { ...param, ...range };
      if (!(next.min < next.max) || !(next.step > 0)) return false;
      next.value = clampToRange(next.value, next);
      const parameters = g.parameters.map((p) => (p.name === name ? next : p));
      return execute(
        { type: "update", id, patch: { parameters } },
        `Set the ${name} slider from ${formatNumber(next.min)} to ${formatNumber(next.max)}, in steps of ${formatNumber(next.step)}`,
      );
    },

    addPlotPoint(id, at) {
      const g = graph(id);
      if (!g) return false;
      const name = nextPointName(g.plotPoints.map((p) => p.name));
      const plotPoints = [...g.plotPoints, { id: newId(), name, x: at.x, y: at.y }];
      return execute({ type: "update", id, patch: { plotPoints } }, `Added point ${name} at ${formatPair(at.x, at.y)}`);
    },

    movePlotPoint(id, pointId, to) {
      const g = graph(id);
      const point = g?.plotPoints.find((p) => p.id === pointId);
      if (!g || !point) return false;
      const plotPoints = g.plotPoints.map((p) => (p.id === pointId ? { ...p, x: to.x, y: to.y } : p));
      return execute(
        { type: "update", id, patch: { plotPoints } },
        `Moved point ${point.name} to ${formatPair(to.x, to.y)}`,
      );
    },

    renamePlotPoint(id, pointId, name) {
      const g = graph(id);
      const point = g?.plotPoints.find((p) => p.id === pointId);
      const clean = name.trim();
      if (!g || !point || !clean) return false;
      const plotPoints = g.plotPoints.map((p) => (p.id === pointId ? { ...p, name: clean } : p));
      return execute({ type: "update", id, patch: { plotPoints } }, `Renamed point ${point.name} to ${clean}`);
    },

    removePlotPoint(id, pointId) {
      const g = graph(id);
      const point = g?.plotPoints.find((p) => p.id === pointId);
      if (!g || !point) return false;
      const plotPoints = g.plotPoints.filter((p) => p.id !== pointId);
      return execute({ type: "update", id, patch: { plotPoints } }, `Removed point ${point.name}`);
    },

    setViewport(id, viewport, label) {
      const g = graph(id);
      if (!g || !(viewport.xMin < viewport.xMax) || !(viewport.yMin < viewport.yMax)) return false;
      const said =
        label ??
        `Graph now shows x from ${formatNumber(viewport.xMin)} to ${formatNumber(viewport.xMax)} and y from ${formatNumber(viewport.yMin)} to ${formatNumber(viewport.yMax)}`;
      return execute({ type: "update", id, patch: { viewport } }, said);
    },

    zoomGraph(id, factor) {
      const g = graph(id);
      if (!g || !(factor > 0)) return false;
      const v = g.viewport;
      const cx = (v.xMin + v.xMax) / 2;
      const cy = (v.yMin + v.yMax) / 2;
      const hw = (v.xMax - v.xMin) / 2 / factor;
      const hh = (v.yMax - v.yMin) / 2 / factor;
      return actions.setViewport(id, { xMin: cx - hw, xMax: cx + hw, yMin: cy - hh, yMax: cy + hh });
    },

    panGraph(id, fx, fy) {
      const g = graph(id);
      if (!g) return false;
      const v = g.viewport;
      const dx = (v.xMax - v.xMin) * fx;
      const dy = (v.yMax - v.yMin) * fy;
      return actions.setViewport(id, { xMin: v.xMin + dx, xMax: v.xMax + dx, yMin: v.yMin + dy, yMax: v.yMax + dy });
    },

    resetGraphView(id) {
      return actions.setViewport(id, STANDARD_VIEWPORT);
    },
  };
  return actions;
}
