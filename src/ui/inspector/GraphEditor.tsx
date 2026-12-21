import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Hand,
  Maximize2,
  Plus,
  Square,
  Trash,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useId } from "react";
import type { WorkspaceActions } from "../../doc/actions";
import {
  FUNCTION_COLORS,
  GRAPH_LINE_WIDTHS,
  GRAPH_TEXT_SIZES,
  graphLineWidth,
  graphTextSize,
} from "../../doc/factories";
import { colorName } from "../../doc/palette";
import type { Graph, GraphParameter } from "../../doc/types";
import { formatNumber } from "../../math/format";
import { describeFunction, functionProblem } from "../../math/graph";
import { showsNumberLine } from "../../math/numberLine";
import { numberLineRows } from "../../math/numberLineSound";
import { Button } from "../base";
import { NumberField, TextField } from "../fields";
import { ChoiceField } from "./ChoiceField";
import { TextSizeControl } from "./TextSizeControl";
import { MathField } from "../math/MathField";
import { isSquareGraph, makeGraphSquare } from "../math/squareGraph";
import { GraphSound, NumberLineSound } from "./GraphSound";
import { NumberLinePiecesEditor, PlanePiecesEditor, PointLookFields } from "./PiecesEditor";
import { rememberTextSize } from "../../settings/settings";
import { GROUP, GROUP_TITLE } from "./sections";

const ICON = 20;

function Section({ title, hidden, children }: { title: string; hidden?: boolean; children: React.ReactNode }) {
  if (hidden) return null;
  return (
    // min-w-0: a fieldset is never narrower than its contents by default, which pushed it past the sidebar's edge.
    <fieldset className={GROUP}>
      <legend className={GROUP_TITLE}>{title}</legend>
      {children}
    </fieldset>
  );
}

function Slider({ graph, param, actions }: { graph: Graph; param: GraphParameter; actions: WorkspaceActions }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="font-semibold">
        {param.name} = <span className="tabular-nums">{formatNumber(param.value)}</span>
      </label>
      <input
        id={id}
        type="range"
        min={param.min}
        max={param.max}
        step={param.step}
        value={param.value}
        aria-valuetext={`${param.name} equals ${formatNumber(param.value)}`}
        onChange={(e) => actions.setParameter(graph.id, param.name, Number(e.target.value))}
        className="mc-range"
      />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <NumberField
          label={`${param.name} exactly`}
          value={param.value}
          step={param.step}
          onCommit={(v) => actions.typeParameter(graph.id, param.name, v)}
        />
        <NumberField
          label="Lowest"
          value={param.min}
          onCommit={(min) => actions.setParameterRange(graph.id, param.name, { min })}
        />
        <NumberField
          label="Highest"
          value={param.max}
          onCommit={(max) => actions.setParameterRange(graph.id, param.name, { max })}
        />
        <NumberField
          label="Step"
          value={param.step}
          min={0}
          step={0.1}
          onCommit={(step) => actions.setParameterRange(graph.id, param.name, { step })}
        />
      </div>
    </div>
  );
}

/** Size choices for a select, with the graph's own value added if it isn't one of them (from a file). */
function sizeOptions(choices: readonly { value: number; label: string }[], current: number) {
  const options = choices.map((c) => ({ value: String(c.value), label: c.label }));
  return choices.some((c) => c.value === current)
    ? options
    : [...options, { value: String(current), label: formatNumber(current) }];
}

/**
 * Everything about a graph without dragging: functions typed as math, sliders
 * for parameters, points by coordinates, and the visible window by numbers or buttons.
 */
export function GraphEditor({
  graph,
  actions,
  registerFirstField,
  onInteractive,
}: {
  graph: Graph;
  actions: WorkspaceActions;
  registerFirstField(el: HTMLElement | null): void;
  /** Opens it in Interactive graphing. */
  onInteractive?(): void;
}) {
  const v = graph.viewport;
  const colorOptions = FUNCTION_COLORS.map((c) => ({ value: c, label: colorName(c) }));
  const numberLine = showsNumberLine(graph.display, graph.functions);

  return (
    <div className="flex flex-col gap-4">
      {onInteractive ? (
        <Button variant="primary" icon={<Hand size={ICON} />} onClick={onInteractive} className="self-start">
          Move points
        </Button>
      ) : null}
      <Section title="Functions">
        {graph.functions.length === 0 ? <p className="text-muted">No functions yet.</p> : null}
        {graph.functions.map((fn, i) => {
          const summary = functionProblem(fn.latex, graph) || describeFunction(fn, graph);
          return (
            <div key={fn.id} className="flex flex-col gap-2 border-b-2 border-border pb-3 last:border-b-0 last:pb-0">
              <MathField
                label={`Function ${i + 1}`}
                value={fn.latex}
                onCommit={(latex) => actions.updateGraphFunction(graph.id, fn.id, { latex })}
                hint={summary}
                fieldRef={i === 0 ? registerFirstField : undefined}
              />
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-40 flex-1">
                  <ChoiceField
                    label={`Color of function ${i + 1}`}
                    value={fn.color}
                    options={
                      colorOptions.some((o) => o.value === fn.color)
                        ? colorOptions
                        : [...colorOptions, { value: fn.color, label: colorName(fn.color) }]
                    }
                    onChange={(color) => actions.updateGraphFunction(graph.id, fn.id, { color })}
                  />
                </div>
                <Button
                  variant="danger"
                  icon={<Trash size={ICON} />}
                  onClick={() => actions.removeGraphFunction(graph.id, fn.id)}
                >
                  Remove function {i + 1}
                </Button>
              </div>
            </div>
          );
        })}
        <Button
          icon={<Plus size={ICON} />}
          onClick={() => actions.addGraphFunction(graph.id, numberLine ? "x>0" : "y=x")}
        >
          Add function
        </Button>
      </Section>

      {graph.parameters.length ? (
        <Section title="Sliders">
          <p className="text-sm text-muted">Letters other than x in your functions become sliders.</p>
          {graph.parameters.map((p) => (
            <Slider key={p.name} graph={graph} param={p} actions={actions} />
          ))}
        </Section>
      ) : null}

      <Section title="Points" hidden={numberLine}>
        {graph.plotPoints.length === 0 ? <p className="text-muted">No points yet.</p> : null}
        {graph.plotPoints.map((p) => (
          <div key={p.id} className="flex flex-col gap-2">
            <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
              <TextField
                label={`Name of point ${p.name}`}
                value={p.name}
                onCommit={(name) => actions.renamePlotPoint(graph.id, p.id, name)}
              />
              <NumberField
                label={`${p.name}: x`}
                value={p.x}
                step={0.5}
                onCommit={(x) => actions.movePlotPoint(graph.id, p.id, { x, y: p.y })}
              />
              <NumberField
                label={`${p.name}: y`}
                value={p.y}
                step={0.5}
                onCommit={(y) => actions.movePlotPoint(graph.id, p.id, { x: p.x, y })}
              />
              <Button
                variant="danger"
                icon={<Trash size={ICON} />}
                iconOnly
                aria-label={`Remove point ${p.name}`}
                onClick={() => actions.removePlotPoint(graph.id, p.id)}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <PointLookFields graph={graph} actions={actions} pointId={p.id} />
            </div>
          </div>
        ))}
        <Button
          icon={<Plus size={ICON} />}
          onClick={() =>
            actions.addPlotPoint(graph.id, {
              x: Math.round((v.xMin + v.xMax) / 2),
              y: Math.round((v.yMin + v.yMax) / 2),
            })
          }
        >
          Add point
        </Button>
      </Section>

      {numberLine ? (
        <NumberLinePiecesEditor graph={graph} actions={actions} />
      ) : (
        <PlanePiecesEditor graph={graph} actions={actions} />
      )}

      <Section title="View">
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label={numberLine ? "From" : "x from"}
            value={v.xMin}
            onCommit={(xMin) => actions.setViewport(graph.id, { ...v, xMin })}
          />
          <NumberField
            label={numberLine ? "To" : "x to"}
            value={v.xMax}
            onCommit={(xMax) => actions.setViewport(graph.id, { ...v, xMax })}
          />
          {numberLine ? null : (
            <>
              <NumberField
                label="y from"
                value={v.yMin}
                onCommit={(yMin) => actions.setViewport(graph.id, { ...v, yMin })}
              />
              <NumberField
                label="y to"
                value={v.yMax}
                onCommit={(yMax) => actions.setViewport(graph.id, { ...v, yMax })}
              />
            </>
          )}
        </div>
        <div role="group" aria-label="Zoom and move the graph" className="flex flex-wrap gap-1">
          <Button icon={<ZoomIn size={ICON} />} onClick={() => actions.zoomGraph(graph.id, 2)}>
            Zoom in
          </Button>
          <Button icon={<ZoomOut size={ICON} />} onClick={() => actions.zoomGraph(graph.id, 0.5)}>
            Zoom out
          </Button>
          <Button icon={<Maximize2 size={ICON} />} onClick={() => actions.resetGraphView(graph.id)}>
            Reset view
          </Button>
          {numberLine || isSquareGraph(graph) ? null : (
            <Button
              icon={<Square size={ICON} />}
              title="Square the graph, with the same scale on both axes, so circles look round"
              onClick={() => makeGraphSquare(actions, graph)}
            >
              Make square
            </Button>
          )}
          <Button
            icon={<ArrowLeft size={ICON} />}
            iconOnly
            aria-label="Show more to the left"
            onClick={() => actions.panGraph(graph.id, -0.25, 0)}
          />
          <Button
            icon={<ArrowRight size={ICON} />}
            iconOnly
            aria-label="Show more to the right"
            onClick={() => actions.panGraph(graph.id, 0.25, 0)}
          />
          {numberLine ? null : (
            <>
              <Button
                icon={<ArrowUp size={ICON} />}
                iconOnly
                aria-label="Show more above"
                onClick={() => actions.panGraph(graph.id, 0, 0.25)}
              />
              <Button
                icon={<ArrowDown size={ICON} />}
                iconOnly
                aria-label="Show more below"
                onClick={() => actions.panGraph(graph.id, 0, -0.25)}
              />
            </>
          )}
        </div>
      </Section>
    </div>
  );
}

/** What equations and tables linked to this graph add to it, in words: Details' Links section. */
export function GraphLinked({ linked }: { linked: string }) {
  return (
    <>
      <p className="m-0" data-testid="graph-linked">
        {linked}.
      </p>
      <p className="m-0 text-sm text-muted">
        To change them, select the equation or table; “Unlink from graph” takes one away.
      </p>
    </>
  );
}

/** What a graph's sound offers: Details' Listen and read section. */
export function graphHasSound(graph: Graph): boolean {
  const numberLine = showsNumberLine(graph.display, graph.functions);
  return numberLine ? numberLineRows(graph).length > 0 : graph.functions.length > 0 || Boolean(graph.plotLines?.length);
}

export function GraphListen({ graph }: { graph: Graph }) {
  return showsNumberLine(graph.display, graph.functions) ? (
    <NumberLineSound graph={graph} />
  ) : (
    <GraphSound graph={graph} />
  );
}

/** How thick a graph's lines are and how big its numbers: Details' Look section. */
export function GraphLook({ graph, actions }: { graph: Graph; actions: WorkspaceActions }) {
  return (
    <>
      <ChoiceField
        label="Line width"
        value={String(graphLineWidth(graph))}
        options={sizeOptions(GRAPH_LINE_WIDTHS, graphLineWidth(graph))}
        onChange={(value) => actions.setGraphLook(graph.id, { lineWidth: Number(value) })}
      />
      <TextSizeControl
        label="Numbers"
        value={graphTextSize(graph)}
        options={[...GRAPH_TEXT_SIZES]}
        onChange={(size) => {
          rememberTextSize("graph", size);
          actions.setGraphLook(graph.id, { textSize: size });
        }}
      />
    </>
  );
}
