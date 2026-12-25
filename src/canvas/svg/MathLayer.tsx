import { memo, useMemo, type CSSProperties } from "react";
import { hasInlineMath, splitInlineMath } from "../../doc/inlineMath";
import type {
  DocObject,
  Calculator,
  Equation,
  System,
  Graph,
  GraphFunction,
  GraphPoint,
  ObjectId,
  ObjectPatch,
  TextBlock,
  WorkspaceDocument,
} from "../../doc/types";
import { CALCULATOR_SHOWN_LINES } from "../../doc/calculator";
import { calculatorTextToLatex } from "../../doc/calculatorLatex";
import { speakExpression, speakResult } from "../../math/calculate";
import { crossingPoints, linkedFunctions, stableFunctions } from "../../doc/linkedFunctions";
import { pointsPlottedOn, stablePoints } from "../../doc/tablePoints";
import { parametersFor } from "../../math/graph";
import { showsNumberLine } from "../../math/numberLine";
import { useCanvasEditing } from "../../ui/canvasEditing";
import { workedLatex, workedSpeech } from "../../math/solving";
import { describeSystem, readAloudText } from "../../doc/describe";
import { systemDrawnLatex } from "../../doc/system";
import { EquationView } from "../../ui/math/EquationView";
import { GraphSliders } from "../../ui/math/GraphSliders";
import { GraphView } from "../../ui/math/GraphView";
import { NumberLineView } from "../../ui/math/NumberLineView";
import { measureEquation, safeMarkup } from "../../ui/math/equationMarkup";
import { trustedMath } from "../../security/trustedTypes";
import { GridMathCells } from "./gridMathView";
import { QuestionBoxView } from "./QuestionBoxView";
import { LINE_HEIGHT, localBox, rotationCenter, setEquationMeasure, setTextMathMeasure } from "./drawing";

// Equations' boxes on the board are their typeset size, measured as the Excalidraw board measures them.
setEquationMeasure(measureEquation);

// Text with formulas in it is measured by laying it out as TextWithMath does, out of sight.
setTextMathMeasure((text, fontSize) => {
  if (typeof document === "undefined") return null;
  const probe = document.createElement("div");
  probe.className = "mc-text-math";
  probe.style.cssText = `position:absolute;left:-10000px;top:0;visibility:hidden;font-size:${fontSize}px;line-height:${LINE_HEIGHT}`;
  for (const line of text.split(/\r?\n/)) {
    const row = document.createElement("div");
    if (!line) row.textContent = "\u00a0";
    for (const piece of splitInlineMath(line)) {
      if (piece.kind === "text") {
        row.append(document.createTextNode(piece.value));
      } else {
        const span = document.createElement("span");
        span.className = "mc-equation inline-block whitespace-nowrap mc-inline-math";
        span.style.fontSize = `${fontSize}px`;
        span.innerHTML = trustedMath(safeMarkup(piece.latex) || "&nbsp;") as string;
        row.append(span);
      }
    }
    probe.append(row);
  }
  document.body.append(probe);
  const rect = probe.getBoundingClientRect();
  probe.remove();
  if (!rect.width || !rect.height) return null;
  return { width: Math.ceil(rect.width), height: Math.ceil(rect.height) };
});

/**
 * The board's HTML layer (docs/canvas-plan.md, section 2 and step 5): equation glyphs and graphs, each at
 * its object's box, in a `div` that SvgCanvas moves with the same transform as the drawing. Equations are
 * MathLive's HTML, which WebKit misplaces inside a transformed `foreignObject`; graphs are drawn as our own SVG (GraphPlot, step 15)
 * and their sliders real range inputs. Each object's `<g>` in the SVG keeps the focus, the name and the
 * ring; what's here is hidden from screen readers. A graph's sliders are a pointer shortcut, as on the
 * Excalidraw board (GraphSliders): screen readers and the keyboard use the ones in the details panel.
 * Like on the Excalidraw board, this layer is above the drawing. Graphs are inert to the pointer (only
 * their sliders take it) except while one is edited in place (step 14), when it takes it all.
 */

export interface MathLayerProps {
  doc: WorkspaceDocument;
  /** Objects drawn here that the pointer goes through: the locked background (Track D, step D2). */
  inert?: ReadonlySet<ObjectId>;
  /** An edit made inside an object on the board (a graph's view or points, while it's edited in place). */
  onEdit(id: ObjectId, patch: ObjectPatch): void;
  /** A graph's slider moved (one undo step per drag). */
  onSetParameter(id: ObjectId, name: string, value: number): void;
  /** A slider value typed exactly. */
  onTypeParameter(id: ObjectId, name: string, value: number): void;
}

/** Where an object's HTML goes: its box in canvas units, turned about its middle as the SVG turns it. */
function placement(obj: DocObject): CSSProperties {
  const b = localBox(obj);
  const c = rotationCenter(obj);
  return {
    left: obj.position.x + b.minX,
    top: obj.position.y + b.minY,
    width: b.maxX - b.minX,
    height: b.maxY - b.minY,
    ...(obj.rotation
      ? { transform: `rotate(${obj.rotation}deg)`, transformOrigin: `${c.x - b.minX}px ${c.y - b.minY}px` }
      : {}),
  };
}

function EquationGlyphs({ obj }: { obj: Equation }) {
  // While it's edited in place, its editor is drawn over it instead (step 14).
  const editing = useCanvasEditing((e) => e.id === obj.id);
  return (
    <div
      data-object-id={obj.id}
      data-math="equation"
      className={`mc-board-math mc-embed ${editing ? "invisible" : ""}`}
      style={placement(obj)}
    >
      <EquationView
        latex={workedLatex(obj.latex, obj.solving)}
        fontSize={obj.fontSize}
        color={obj.style.stroke}
        spoken={obj.solving?.steps.length ? workedSpeech(obj.latex, obj.solving) : undefined}
        decorative
        terms
      />
    </div>
  );
}

/**
 * A calculator's history as typeset math (T45), the same rendering as the line being typed: each finished sum on the
 * left, its answer on the right, in the rows the SVG leaves empty. The SVG's own text for them is hidden on the board
 * (board.css) and stays in the object's drawing for pictures and screen readers.
 */
function CalculatorGlyphs({ obj }: { obj: Calculator }) {
  const u = obj.unit;
  const shown = obj.lines.slice(-CALCULATOR_SHOWN_LINES);
  if (!shown.length) return null;
  return (
    <div
      data-object-id={obj.id}
      data-math="calculator"
      className="mc-board-math mc-embed mc-calculator-history"
      style={placement(obj)}
    >
      {shown.map((line, i) => (
        <div
          key={`${obj.lines.length - shown.length + i}`}
          className="mc-calculator-row"
          data-testid="calculator-history-row"
          style={{ top: u * i, height: u, padding: `0 ${u * 0.4}px` }}
        >
          <EquationView
            latex={calculatorTextToLatex(line.expr)}
            fontSize={Math.max(12, u * 0.5)}
            color={obj.style.stroke}
            spoken={speakExpression(line.expr)}
            data-latex={calculatorTextToLatex(line.expr)}
          />
          <EquationView
            latex={`=${calculatorTextToLatex(line.result)}`}
            fontSize={Math.max(12, u * 0.62)}
            color={obj.style.stroke}
            spoken={`equals ${speakResult(line.result)}`}
          />
        </div>
      ))}
    </div>
  );
}

/** A system: its functions stacked under a left brace, typeset as one piece of math. */
function SystemGlyphs({ obj }: { obj: System }) {
  const editing = useCanvasEditing((e) => e.id === obj.id);
  return (
    <div
      data-object-id={obj.id}
      data-math="system"
      className={`mc-board-math mc-embed ${editing ? "invisible" : ""}`}
      style={placement(obj)}
    >
      <EquationView
        latex={systemDrawnLatex(obj)}
        fontSize={obj.fontSize}
        color={obj.style.stroke}
        spoken={obj.solving?.steps.length ? readAloudText(obj) : describeSystem(obj)}
        decorative
      />
    </div>
  );
}

/**
 * Text with formulas in it (inlineMath.ts, the owner's request of 30 November 2026): its lines as the SVG
 * writes text (the same font, size, color and line height, from its top left), each formula typeset in
 * place on a light blue highlight. Only for looking at: hidden from screen readers, which hear the text with
 * each formula said as words from the object's own description.
 */
function TextWithMath({ obj }: { obj: TextBlock }) {
  const b = localBox(obj);
  const c = rotationCenter(obj);
  return (
    <div
      data-object-id={obj.id}
      data-math="text"
      className="mc-board-math mc-text-math"
      aria-hidden="true"
      style={{
        left: obj.position.x,
        top: obj.position.y,
        fontSize: obj.fontSize,
        lineHeight: LINE_HEIGHT,
        color: obj.style.stroke,
        ...(obj.rotation
          ? { transform: `rotate(${obj.rotation}deg)`, transformOrigin: `${c.x - b.minX}px ${c.y - b.minY}px` }
          : {}),
      }}
    >
      {obj.text.split(/\r?\n/).map((line, i) => (
        <div key={i}>
          {line
            ? splitInlineMath(line).map((piece, j) =>
                piece.kind === "text" ? (
                  <span key={j}>{piece.value}</span>
                ) : (
                  <EquationView
                    key={j}
                    latex={piece.latex}
                    fontSize={obj.fontSize}
                    color={obj.style.stroke}
                    decorative
                    className="mc-inline-math"
                    data-latex={piece.latex}
                  />
                ),
              )
            : "\u00a0"}
        </div>
      ))}
    </div>
  );
}

function GraphBox({
  obj,
  tablePoints,
  linkedFunctions,
  onEdit,
  onSetParameter,
  onTypeParameter,
}: { obj: Graph; tablePoints: readonly GraphPoint[]; linkedFunctions: readonly GraphFunction[] } & ItemCallbacks) {
  // A graph being edited in place (step 14) takes the pointer, so its points drag and its plane moves and
  // zooms, gets a border, and plots its functions as they're typed.
  const editing = useCanvasEditing((e) => e.id === obj.id);
  const draft = useCanvasEditing((e) => (e.id === obj.id ? e.draft : null));
  const typed = useCanvasEditing((e) => (e.id === obj.id ? e.parameters : null));
  const own = useMemo(
    () => (draft ? { ...obj, functions: draft, parameters: typed ?? parametersFor(draft, obj.parameters) } : obj),
    [obj, draft, typed],
  );
  const graph = useMemo(() => {
    // The points of the tables, and the functions of the equations, linked to it are drawn with its own, never
    // stored in it. A linked equation's letters (m, b) take the value they have here, or 1.
    const functions = linkedFunctions.length ? [...own.functions, ...linkedFunctions] : own.functions;
    return {
      ...own,
      functions,
      // While its functions are edited, a linked letter's value is still the one saved.
      parameters: linkedFunctions.length
        ? parametersFor(functions, [...own.parameters, ...obj.parameters])
        : own.parameters,
      plotPoints: tablePoints.length ? [...own.plotPoints, ...tablePoints] : own.plotPoints,
    };
  }, [own, obj.parameters, tablePoints, linkedFunctions]);
  return (
    <div
      data-object-id={obj.id}
      data-math="graph"
      data-editing={editing ? "" : undefined}
      className={`mc-board-math mc-board-graph mc-embed ${editing ? "mc-embed-live mc-embed-editing" : ""}`}
      style={placement(obj)}
    >
      <div className={`mc-board-plot ${editing ? "" : "mc-embed-inert"}`} aria-hidden="true">
        {showsNumberLine(graph.display, graph.functions) ? (
          <NumberLineView
            graph={graph}
            interactive={editing}
            onViewChange={(viewport) => onEdit(obj.id, { viewport })}
          />
        ) : (
          <GraphView
            graph={graph}
            id={obj.id}
            svg
            interactive={editing}
            draggablePoints
            onViewChange={(viewport) => onEdit(obj.id, { viewport })}
            onMovePoint={(pointId, x, y) =>
              onEdit(obj.id, { plotPoints: obj.plotPoints.map((p) => (p.id === pointId ? { ...p, x, y } : p)) })
            }
          />
        )}
      </div>
      {graph.parameters.length ? (
        <GraphSliders
          parameters={graph.parameters}
          // While it's edited the same sliders are in the editor's panel; these keep their room so the graph
          // doesn't change size, but can't be used or found twice.
          idle={editing}
          onChange={(name, value) => onSetParameter(obj.id, name, value)}
          onType={(name, value) => onTypeParameter(obj.id, name, value)}
        />
      ) : null}
    </div>
  );
}

type ItemCallbacks = Omit<MathLayerProps, "doc" | "inert">;

/** One object's HTML, drawn again only when the object changes (commands keep unchanged objects the same). */
const MathItem = memo(function MathItem({
  obj,
  tablePoints,
  linkedFunctions,
  ...callbacks
}: {
  obj: DocObject;
  tablePoints: readonly GraphPoint[];
  linkedFunctions: readonly GraphFunction[];
} & ItemCallbacks) {
  if (obj.type === "equation") return <EquationGlyphs obj={obj} />;
  if (obj.type === "system") return <SystemGlyphs obj={obj} />;
  if (obj.type === "calculator") return <CalculatorGlyphs obj={obj} />;
  if (obj.type === "gridMath") return <GridMathCells obj={obj} style={placement(obj)} />;
  if (obj.type === "question") return <QuestionBoxView obj={obj} style={placement(obj)} />;
  if (obj.type === "text") return hasInlineMath(obj.text) ? <TextWithMath obj={obj} /> : null;
  if (obj.type === "graph")
    return <GraphBox obj={obj} tablePoints={tablePoints} linkedFunctions={linkedFunctions} {...callbacks} />;
  return null;
});

const NO_POINTS: readonly GraphPoint[] = [];
const NO_FUNCTIONS: readonly GraphFunction[] = [];

/** Every equation and graph, bottom first, as the SVG stacks them. */
export const MathLayer = memo(function MathLayer({ doc, inert, ...callbacks }: MathLayerProps) {
  // An equation being typed on the board: the graph linked to it follows as it's typed.
  const equationDraft = useCanvasEditing((e) => e.equationDraft);
  return (
    <>
      {doc.order.map((id) => {
        const obj = doc.objects[id];
        if (
          !obj ||
          !(
            obj.type === "equation" ||
            obj.type === "system" ||
            obj.type === "graph" ||
            obj.type === "text" ||
            obj.type === "gridMath" ||
            obj.type === "calculator" ||
            obj.type === "question"
          )
        )
          return null;
        const item = (
          <MathItem
            key={inert?.has(id) ? undefined : id}
            obj={obj}
            tablePoints={
              obj.type === "graph" ? stablePoints([...pointsPlottedOn(doc, id), ...crossingPoints(doc, id)]) : NO_POINTS
            }
            linkedFunctions={
              obj.type === "graph" ? stableFunctions(linkedFunctions(doc, obj, equationDraft)) : NO_FUNCTIONS
            }
            {...callbacks}
          />
        );
        // The background is behind the student's work: the pointer goes through it, sliders included.
        return inert?.has(id) ? (
          <div key={id} className="contents mc-inert" data-inert="" inert>
            {item}
          </div>
        ) : (
          item
        );
      })}
    </>
  );
});
