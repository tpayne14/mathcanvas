import { formatNumber, formatPair } from "../math/format";
import { nextPointName, parametersFor } from "../math/graph";
import { showsNumberLine } from "../math/numberLine";
import { speakLatex } from "../math/speech";
import { isSystemLatex, rowsOf } from "../math/systemRows";
import type { Command } from "./commands";
import {
  createGraphFunction,
  estimatedSlidersHeight,
  newId,
  GRAPH_LINE_WIDTHS,
  GRAPH_TEXT_SIZES,
  graphTextSize,
  numberLineHeight,
  numberLineLayout,
  numberLineRow,
  numberLineRows,
} from "./factories";
import { displayName } from "./naming";
import { canRemoveFunction, withFunctionAdded } from "./system";
import type {
  DocObject,
  Equation,
  Graph,
  GraphDisplay,
  GraphFunction,
  GraphLabelPlace,
  GraphParameter,
  ObjectId,
  ObjectPatch,
  System,
  SystemFunction,
  Viewport,
} from "./types";
import { MAX_HINTS_USED, SYSTEM_FUNCTIONS_MAX } from "./types";

/** Actions for equations and graphs (SPEC Phase 2). Each is one undoable command. */
export interface MathActions {
  /** Changes an equation. Written as a system (a cases environment, or "and" between two), it becomes a system of equations. */
  setLatex(id: ObjectId, latex: string): boolean;
  /** Turns a system of equations back into one equation, its first function (the steps start over). One undo step. */
  makeEquation(id: ObjectId): boolean;
  /**
   * Turns an equation into a system of equations (the same object: its id, place, steps and link), one function for
   * each of `functions` (the equation's own rows, or the equation and an empty second function). One undo step.
   */
  makeSystem(id: ObjectId, functions?: readonly string[]): boolean;
  /** Adds a step to an equation being solved step by step, solving for `variable`. */
  addSolveStep(id: ObjectId, latex: string, variable: string): boolean;
  /** Takes back an equation's last step. */
  removeSolveStep(id: ObjectId): boolean;
  /** Takes away all of an equation's steps. */
  clearSolveSteps(id: ObjectId): boolean;
  /** Goes back to the start: all the steps go, but the count of hints used stays. One undo step. */
  backToStart(id: ObjectId): boolean;
  /** Counts a hint asked for while solving an equation, solving for `variable`. */
  countHint(id: ObjectId, variable: string): boolean;
  /** Changes the letter an equation is solved for. Its steps stay (they're checked for the new letter). */
  setSolveVariable(id: ObjectId, variable: string): boolean;
  /** Changes one function of a system. One undo step. */
  setSystemFunction(id: ObjectId, functionId: string, latex: string): boolean;
  /** Adds an empty function to a system, at `index` (last by default); returns its id, or null (not a system, or full). */
  addSystemFunction(id: ObjectId, index?: number): string | null;
  /** Takes a function away from a system. A system keeps at least one, so the last can't go. */
  removeSystemFunction(id: ObjectId, functionId: string): boolean;
  /** Sets all of a system's functions at once (finishing editing it on the board): one undo step. */
  setSystemRows(id: ObjectId, rows: readonly SystemFunction[]): boolean;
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
  /**
   * Points, lines, segments, shading or number-line pieces placed, moved,
   * restyled or removed, as one undo step announced as `label`. A number line
   * grows a row for its first piece when it already has typed rows. Changes
   * with the same `coalesce` key in quick succession (arrow-key moves) merge.
   */
  setPieces(id: ObjectId, change: PiecesChange, label: string, coalesce?: string): boolean;
  setViewport(id: ObjectId, viewport: Viewport, label?: string): boolean;
  /** factor > 1 zooms in (shows less), < 1 zooms out, around the centre. */
  zoomGraph(id: ObjectId, factor: number): boolean;
  /** Moves the view by a fraction of its width/height, e.g. (0.25, 0) shows more to the right. */
  panGraph(id: ObjectId, fx: number, fy: number): boolean;
  resetGraphView(id: ObjectId): boolean;
  /**
   * Makes a graph square, so circles look round: see `squaredGraph`.
   * `slidersHeight` is how much of its height its sliders take. False if it already is.
   */
  squareGraph(id: ObjectId, slidersHeight: number): boolean;
  /**
   * Shows a graph as number lines or on the coordinate plane, resized to suit:
   * a row per function, or square. `slidersHeight` is how much of its height its sliders take.
   */
  setGraphDisplay(id: ObjectId, display: GraphDisplay, slidersHeight: number): boolean;
  /** How thick a graph's lines are and how big its numbers, in board units. A number line's rows grow to fit. */
  setGraphLook(id: ObjectId, look: { lineWidth?: number; textSize?: number }): boolean;
  /**
   * Moves a function's label on a graph that shows its equations to a side and a place along it (0 to 1); null puts it
   * back in the default column. One undo step. False if nothing changes.
   */
  setGraphLabel(id: ObjectId, fn: string, place: GraphLabelPlace | null): boolean;
}

/** What placing or changing pieces on a graph changes. */
export type PiecesChange = Partial<Pick<Graph, "plotPoints" | "plotLines" | "shadedRegions" | "numberLinePieces">>;

/** The smallest a squared graph's plot gets, in board units. */
const MIN_SQUARE = 120;

/**
 * A graph squared up: its plot (the box less the sliders under it) made square
 * with about the same area, so it doesn't jump in size, and its view given the
 * same scale on both axes, by widening the narrower range around its middle to
 * match the wider one, so nothing that showed is cut off. Its top-left corner
 * stays put. Null if it's already square.
 */
export function squaredGraph(
  graph: Pick<Graph, "size" | "viewport">,
  slidersHeight: number,
): Pick<Graph, "size" | "viewport"> | null {
  const extra = Math.max(0, slidersHeight);
  const plotWidth = graph.size.width;
  const plotHeight = Math.max(1, graph.size.height - extra);
  const side = Math.max(MIN_SQUARE, Math.round(Math.sqrt(plotWidth * plotHeight)));
  const v = graph.viewport;
  const xSpan = v.xMax - v.xMin;
  const ySpan = v.yMax - v.yMin;
  const span = Math.max(xSpan, ySpan);
  const widen = (min: number, max: number) => {
    const middle = (min + max) / 2;
    return max - min === span ? [min, max] : [middle - span / 2, middle + span / 2];
  };
  const [xMin, xMax] = widen(v.xMin, v.xMax);
  const [yMin, yMax] = widen(v.yMin, v.yMax);
  const squareAlready = Math.abs(plotWidth - plotHeight) <= 1 && Math.abs(xSpan - ySpan) <= 1e-9 * span;
  if (squareAlready) return null;
  return {
    size: { width: side, height: side + extra },
    viewport: { xMin: xMin!, xMax: xMax!, yMin: yMin!, yMax: yMax! },
  };
}

interface Context {
  get(id: ObjectId): DocObject | undefined;
  /** Where the object stands in the board's stacking order. */
  indexOf(id: ObjectId): number;
  execute(command: Command, label: string, coalesce?: string): boolean;
  /** The next automatic label for an object like this one ("Number line 2"). */
  autoLabel?(obj: DocObject): string;
  /** The functions that equations linked to this graph add to it (Phase 2, step G4): their letters have sliders too. */
  linked?(graph: Graph): readonly GraphFunction[];
}

/** An automatic label, which follows the graph when it changes between a graph and a number line. */
const AUTO_GRAPH_LABEL = /^(?:Graph|Number line) \d+$/;

/** What is solved step by step: an equation, or a system of equations (the object that replaced the cases-equation). */
const isSolvable = (obj: DocObject | undefined): obj is Extract<DocObject, { type: "equation" | "system" }> =>
  obj?.type === "equation" || obj?.type === "system";

/** A patch being put together. */
type Draft = { -readonly [K in keyof ObjectPatch]: ObjectPatch[K] };

export const STANDARD_VIEWPORT: Viewport = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };

function clampToRange(value: number, p: Pick<GraphParameter, "min" | "max">): number {
  return Math.min(p.max, Math.max(p.min, value));
}

export function createMathActions({ get, indexOf, execute, autoLabel, linked }: Context): MathActions {
  const graph = (id: ObjectId): Graph | undefined => {
    const obj = get(id);
    return obj?.type === "graph" ? obj : undefined;
  };
  /**
   * The graph with the sliders it shows: its own functions' letters, and those of the equations linked to it
   * (a letter that has none yet starts at the usual value), so a slider on the board for any of them can be moved.
   */
  const slidered = (id: ObjectId): Graph | undefined => {
    const g = graph(id);
    const extra = g && linked ? linked(g) : [];
    return g && extra.length ? { ...g, parameters: parametersFor([...g.functions, ...extra], g.parameters) } : g;
  };
  /** The label for a graph shown another way: a new automatic one if it had one ("Graph 2" → "Number line 1"). */
  const relabel = (g: Graph, display: GraphDisplay): string =>
    autoLabel && AUTO_GRAPH_LABEL.test(g.label) ? autoLabel({ ...g, display }) : g.label;

  const actions: MathActions = {
    makeSystem(id, functions) {
      const obj = get(id);
      if (obj?.type !== "equation") return false;
      const rows = functions ?? rowsOf(obj.latex);
      if (rows.length < 1 || rows.length > SYSTEM_FUNCTIONS_MAX) return false;
      const { latex: _was, ...rest } = obj;
      const system: System = { ...rest, type: "system", rows: rows.map((latex) => ({ id: newId(), latex })) };
      return execute(
        {
          type: "batch",
          commands: [
            { type: "delete", ids: [id] },
            { type: "add", entries: [{ object: system, index: indexOf(id) }] },
          ],
        },
        `Made ${displayName(obj)} a system of ${rows.length} equations`,
      );
    },

    makeEquation(id) {
      const obj = get(id);
      if (obj?.type !== "system") return false;
      const { rows: _rows, solving: _solving, ...rest } = obj;
      const first = obj.rows.find((r) => r.latex.trim()) ?? obj.rows[0]!;
      const equation: Equation = { ...rest, type: "equation", latex: first.latex };
      return execute(
        {
          type: "batch",
          commands: [
            { type: "delete", ids: [id] },
            { type: "add", entries: [{ object: equation, index: indexOf(id) }] },
          ],
        },
        `Made ${displayName(obj)} one equation`,
      );
    },

    setLatex(id, latex) {
      const obj = get(id);
      if (obj?.type !== "equation") return false;
      const written = isSystemLatex(latex) ? rowsOf(latex) : [];
      if (written.length >= 2 && written.length <= SYSTEM_FUNCTIONS_MAX) {
        const converted = actions.makeSystem(id, written);
        if (converted) return true;
      }
      const spoken = speakLatex(latex);
      return execute(
        { type: "update", id, patch: { latex } },
        spoken ? `Changed equation to ${spoken}` : "Cleared the equation",
      );
    },

    addSolveStep(id, latex, variable) {
      const obj = get(id);
      if (!isSolvable(obj) || !latex.trim()) return false;
      const steps = obj.solving?.steps ?? [];
      const solving = { ...obj.solving, variable, steps: [...steps, { id: newId(), latex }] };
      return execute(
        { type: "update", id, patch: { solving } },
        `Added step ${steps.length + 1}, ${speakLatex(latex) || "a step"}, to ${displayName(obj)}`,
      );
    },

    removeSolveStep(id) {
      const obj = get(id);
      const steps = isSolvable(obj) ? obj.solving?.steps : undefined;
      if (!isSolvable(obj) || !steps?.length) return false;
      const last = steps[steps.length - 1]!;
      const label = `Took back step ${steps.length}, ${speakLatex(last.latex) || "a step"}, from ${displayName(obj)}`;
      // The last step goes, but the count of hints used stays with the equation.
      if (steps.length === 1 && !obj.solving?.hintsUsed)
        return execute({ type: "update", id, patch: {}, clear: ["solving"] }, label);
      return execute({ type: "update", id, patch: { solving: { ...obj.solving!, steps: steps.slice(0, -1) } } }, label);
    },

    clearSolveSteps(id) {
      const obj = get(id);
      if (!isSolvable(obj) || !obj.solving) return false;
      return execute(
        { type: "update", id, patch: {}, clear: ["solving"] },
        `Took away the steps from ${displayName(obj)}`,
      );
    },

    backToStart(id) {
      const obj = get(id);
      if (!isSolvable(obj) || !obj.solving?.steps.length) return false;
      const label = `Went back to the start of ${displayName(obj)}`;
      if (!obj.solving.hintsUsed) return execute({ type: "update", id, patch: {}, clear: ["solving"] }, label);
      return execute({ type: "update", id, patch: { solving: { ...obj.solving, steps: [] } } }, label);
    },

    countHint(id, variable) {
      const obj = get(id);
      if (!isSolvable(obj)) return false;
      const solving = obj.solving ?? { variable, steps: [] };
      const hintsUsed = Math.min(MAX_HINTS_USED, (solving.hintsUsed ?? 0) + 1);
      return execute(
        { type: "update", id, patch: { solving: { ...solving, hintsUsed } } },
        `Hint ${hintsUsed} for ${displayName(obj)}`,
      );
    },

    setSolveVariable(id, variable) {
      const obj = get(id);
      if (!isSolvable(obj) || !obj.solving || obj.solving.variable === variable) return false;
      return execute(
        { type: "update", id, patch: { solving: { ...obj.solving, variable } } },
        `Solving ${displayName(obj)} for ${variable}`,
      );
    },

    setSystemFunction(id, functionId, latex) {
      const obj = get(id);
      if (obj?.type !== "system") return false;
      const row = obj.rows.find((r) => r.id === functionId);
      if (!row || row.latex === latex) return false;
      const n = obj.rows.indexOf(row) + 1;
      const spoken = speakLatex(latex);
      return execute(
        { type: "update", id, patch: { rows: obj.rows.map((r) => (r.id === functionId ? { ...r, latex } : r)) } },
        spoken
          ? `Changed function ${n} of ${displayName(obj)} to ${spoken}`
          : `Cleared function ${n} of ${displayName(obj)}`,
      );
    },

    addSystemFunction(id, index) {
      const obj = get(id);
      if (obj?.type !== "system") return null;
      const next = withFunctionAdded(obj, index);
      if (next === obj) return null;
      const added = next.rows.find((r) => !obj.rows.some((o) => o.id === r.id))!;
      const ok = execute(
        { type: "update", id, patch: { rows: next.rows } },
        `Added function ${next.rows.indexOf(added) + 1} to ${displayName(obj)}`,
      );
      return ok ? added.id : null;
    },

    removeSystemFunction(id, functionId) {
      const obj = get(id);
      if (obj?.type !== "system" || !canRemoveFunction(obj)) return false;
      const at = obj.rows.findIndex((r) => r.id === functionId);
      if (at < 0) return false;
      return execute(
        { type: "update", id, patch: { rows: obj.rows.filter((r) => r.id !== functionId) } },
        `Deleted function ${at + 1} from ${displayName(obj)}`,
      );
    },

    setSystemRows(id, rows) {
      const obj = get(id);
      if (obj?.type !== "system" || rows.length < 1 || rows.length > SYSTEM_FUNCTIONS_MAX) return false;
      return execute(
        { type: "update", id, patch: { rows: rows.map((r) => ({ id: r.id, latex: r.latex })) } },
        `Changed ${displayName(obj)}`,
      );
    },

    setGraphFunctions(id, functions, label) {
      const g = graph(id);
      if (!g) return false;
      // The letters of equations linked to the graph keep their sliders (and values) as its own are edited.
      const parameters = parametersFor([...functions, ...(linked?.(g) ?? [])], g.parameters);
      const patch: Draft = { functions: [...functions], parameters };
      if (!g.display && functions.some((fn) => fn.latex.trim())) {
        // Its first function decides: an inequality in one variable makes it a number line.
        if (showsNumberLine(undefined, functions)) {
          const layout = numberLineLayout(
            { functions, parameters, viewport: g.viewport },
            g.size.width,
            estimatedSlidersHeight(parameters.length),
          );
          Object.assign(patch, { display: "numberLine", ...layout });
          const relabeled = relabel(g, "numberLine");
          if (relabeled !== g.label) patch.label = relabeled;
        } else patch.display = "plane";
      } else if (g.display === "numberLine") {
        // A row more or less for each function and slider added or taken away.
        const pieces = g.numberLinePieces?.length ?? 0;
        const rows = (n: number) => numberLineRows(n, pieces);
        const grow =
          (rows(functions.length) - rows(g.functions.length)) * numberLineRow(graphTextSize(g)) +
          estimatedSlidersHeight(parameters.length) -
          estimatedSlidersHeight(g.parameters.length);
        if (grow) {
          const least = numberLineHeight(
            rows(functions.length),
            estimatedSlidersHeight(parameters.length),
            graphTextSize(g),
          );
          patch.size = { width: g.size.width, height: Math.max(least, g.size.height + grow) };
        }
      }
      return execute({ type: "update", id, patch }, label ?? `Changed the functions on ${displayName(g)}`);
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
          : change.dash !== undefined
            ? `Made ${speakLatex(current.latex)} on ${displayName(g)} ${change.dash ? "dashed" : "solid"}`
            : `Recolored ${speakLatex(current.latex)} on ${displayName(g)}`;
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
      const g = slidered(id);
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
      const g = slidered(id);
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
      const g = slidered(id);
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

    setPieces(id, change, label, coalesce) {
      const g = graph(id);
      if (!g) return false;
      const patch: Draft = { ...change };
      const plane = change.plotPoints ?? change.plotLines ?? change.shadedRegions;
      // Pieces on the coordinate plane keep it one, whatever is typed later.
      if (plane && !g.display) patch.display = "plane";
      if (change.numberLinePieces && showsNumberLine(g.display, g.functions)) {
        const before = numberLineRows(g.functions.length, g.numberLinePieces?.length ?? 0);
        const after = numberLineRows(g.functions.length, change.numberLinePieces.length);
        if (before !== after) {
          const row = numberLineRow(graphTextSize(g));
          patch.size = { width: g.size.width, height: Math.max(row, g.size.height + (after - before) * row) };
        }
      }
      return execute({ type: "update", id, patch }, label, coalesce);
    },

    setViewport(id, viewport, label) {
      const g = graph(id);
      if (!g || !(viewport.xMin < viewport.xMax) || !(viewport.yMin < viewport.yMax)) return false;
      const said =
        label ??
        (showsNumberLine(g.display, g.functions)
          ? `Number line now shows ${formatNumber(viewport.xMin)} to ${formatNumber(viewport.xMax)}`
          : `Graph now shows x from ${formatNumber(viewport.xMin)} to ${formatNumber(viewport.xMax)} and y from ${formatNumber(viewport.yMin)} to ${formatNumber(viewport.yMax)}`);
      return execute({ type: "update", id, patch: { viewport } }, said);
    },

    zoomGraph(id, factor) {
      const g = graph(id);
      if (!g || !(factor > 0)) return false;
      const v = g.viewport;
      const cx = (v.xMin + v.xMax) / 2;
      const cy = (v.yMin + v.yMax) / 2;
      const hw = (v.xMax - v.xMin) / 2 / factor;
      // A number line only zooms along its numbers.
      const hh = (v.yMax - v.yMin) / 2 / (showsNumberLine(g.display, g.functions) ? 1 : factor);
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
      const g = graph(id);
      if (g && showsNumberLine(g.display, g.functions)) {
        // A number line goes back to showing what it marks.
        const { viewport } = numberLineLayout(g, g.size.width, 0);
        return actions.setViewport(id, viewport);
      }
      return actions.setViewport(id, STANDARD_VIEWPORT);
    },

    squareGraph(id, slidersHeight) {
      const g = graph(id);
      const squared = g && squaredGraph(g, slidersHeight);
      if (!g || !squared) return false;
      const v = squared.viewport;
      const viewChanged =
        v.xMin !== g.viewport.xMin ||
        v.xMax !== g.viewport.xMax ||
        v.yMin !== g.viewport.yMin ||
        v.yMax !== g.viewport.yMax;
      const view = viewChanged
        ? `, showing x from ${formatNumber(v.xMin)} to ${formatNumber(v.xMax)} and y from ${formatNumber(v.yMin)} to ${formatNumber(v.yMax)}`
        : "";
      return execute({ type: "update", id, patch: squared }, `Made ${displayName(g)} square${view}`);
    },

    setGraphLabel(id, fn, place) {
      const g = graph(id);
      if (!g) return false;
      const places = { ...g.labelPlaces };
      if (place) {
        const t = Math.min(1, Math.max(0, place.t));
        places[fn] = { side: place.side, t };
      } else delete places[fn];
      const empty = Object.keys(places).length === 0;
      const said = place
        ? `Moved the label of ${displayName(g)} to the ${place.side}`
        : `Put the label of ${displayName(g)} back in its place`;
      return execute(
        empty
          ? { type: "update", id, patch: {}, clear: ["labelPlaces"] }
          : { type: "update", id, patch: { labelPlaces: places } },
        said,
      );
    },

    setGraphLook(id, look) {
      const g = graph(id);
      if (!g) return false;
      const patch: Draft = {};
      const said: string[] = [];
      const nameOf = (choices: readonly { value: number; label: string }[], value: number) =>
        choices.find((c) => c.value === value)?.label ?? formatNumber(value);
      if (look.lineWidth !== undefined && look.lineWidth > 0 && look.lineWidth !== g.lineWidth) {
        patch.lineWidth = look.lineWidth;
        said.push(`Set the lines on ${displayName(g)} to ${nameOf(GRAPH_LINE_WIDTHS, look.lineWidth)}`);
      }
      if (look.textSize !== undefined && look.textSize > 0 && look.textSize !== g.textSize) {
        patch.textSize = look.textSize;
        said.push(`Set the numbers on ${displayName(g)} to ${nameOf(GRAPH_TEXT_SIZES, look.textSize)}`);
        if (showsNumberLine(g.display, g.functions)) {
          // Each line's row grows or shrinks with its numbers.
          const rows = numberLineRows(g.functions.length, g.numberLinePieces?.length ?? 0);
          const grow = rows * (numberLineRow(look.textSize) - numberLineRow(graphTextSize(g)));
          patch.size = { width: g.size.width, height: Math.max(numberLineRow(look.textSize), g.size.height + grow) };
        }
      }
      if (!said.length) return false;
      return execute({ type: "update", id, patch }, said.join(". "));
    },

    setGraphDisplay(id, display, slidersHeight) {
      const g = graph(id);
      if (!g) return false;
      const shown = display === "numberLine" ? "a number line" : "a graph on the coordinate plane";
      const now: GraphDisplay = showsNumberLine(g.display, g.functions) ? "numberLine" : "plane";
      if (now === display) {
        // Already shown that way. If that wasn't chosen yet, it is now.
        if (g.display) return false;
        return execute({ type: "update", id, patch: { display } }, `Showed ${displayName(g)} as ${shown}`);
      }
      const label = relabel(g, display);
      const extra = Math.max(0, slidersHeight);
      let patch: Draft;
      if (display === "numberLine") {
        patch = { display, ...numberLineLayout(g, g.size.width, extra) };
      } else {
        // Square, with the same scale on both axes: y gets as much room as x.
        const v = g.viewport;
        const span = v.xMax - v.xMin;
        const middle = (v.yMin + v.yMax) / 2;
        patch = {
          display,
          size: { width: g.size.width, height: g.size.width + extra },
          viewport: { ...v, yMin: middle - span / 2, yMax: middle + span / 2 },
        };
      }
      if (label !== g.label) patch.label = label;
      return execute({ type: "update", id, patch }, `Showed ${displayName(g)} as ${shown}`);
    },
  };
  return actions;
}
