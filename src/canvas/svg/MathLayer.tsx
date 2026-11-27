import { memo, type CSSProperties } from "react";
import type { DocObject, Equation, Graph, ObjectId, ObjectPatch, WorkspaceDocument } from "../../doc/types";
import { showsNumberLine } from "../../math/numberLine";
import { workedLatex, workedSpeech } from "../../math/solving";
import { EquationView } from "../../ui/math/EquationView";
import { GraphSliders } from "../../ui/math/GraphSliders";
import { GraphView } from "../../ui/math/GraphView";
import { NumberLineView } from "../../ui/math/NumberLineView";
import { measureEquation } from "../../ui/math/equationMarkup";
import { localBox, rotationCenter, setEquationMeasure } from "./drawing";

// Equations' boxes on the board are their typeset size, measured as the Excalidraw board measures them.
setEquationMeasure(measureEquation);

/**
 * The board's HTML layer (docs/canvas-plan.md, section 2 and step 5): equation glyphs and graphs, each at
 * its object's box, in a `div` that SvgCanvas moves with the same transform as the drawing. Equations are
 * MathLive's HTML, which WebKit misplaces inside a transformed `foreignObject`; graphs are JSXGraph's DOM
 * and their sliders real range inputs. Each object's `<g>` in the SVG keeps the focus, the name and the
 * ring; what's here is hidden from screen readers. A graph's sliders are a pointer shortcut, as on the
 * Excalidraw board (GraphSliders): screen readers and the keyboard use the ones in the details panel. Like on the Excalidraw board, this layer is above the drawing.
 * Graphs stay inert to the pointer (only their sliders take it) until step 14 edits them in place.
 */

export interface MathLayerProps {
  doc: WorkspaceDocument;
  /** An edit made inside an object on the board (a graph's view, today only from step 14 on). */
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
  return (
    <div data-object-id={obj.id} data-math="equation" className="mc-board-math" style={placement(obj)}>
      <EquationView
        latex={workedLatex(obj.latex, obj.solving)}
        fontSize={obj.fontSize}
        color={obj.style.stroke}
        spoken={obj.solving?.steps.length ? workedSpeech(obj.latex, obj.solving) : undefined}
        decorative
      />
    </div>
  );
}

function GraphBox({ obj, onEdit, onSetParameter, onTypeParameter }: { obj: Graph } & ItemCallbacks) {
  return (
    <div data-object-id={obj.id} data-math="graph" className="mc-board-math mc-board-graph" style={placement(obj)}>
      <div className="mc-board-plot" aria-hidden="true">
        {showsNumberLine(obj.display, obj.functions) ? (
          <NumberLineView graph={obj} interactive={false} onViewChange={(viewport) => onEdit(obj.id, { viewport })} />
        ) : (
          <GraphView graph={obj} id={obj.id} interactive={false} />
        )}
      </div>
      {obj.parameters.length ? (
        <GraphSliders
          parameters={obj.parameters}
          onChange={(name, value) => onSetParameter(obj.id, name, value)}
          onType={(name, value) => onTypeParameter(obj.id, name, value)}
        />
      ) : null}
    </div>
  );
}

type ItemCallbacks = Omit<MathLayerProps, "doc">;

/** One object's HTML, drawn again only when the object changes (commands keep unchanged objects the same). */
const MathItem = memo(function MathItem({ obj, ...callbacks }: { obj: DocObject } & ItemCallbacks) {
  if (obj.type === "equation") return <EquationGlyphs obj={obj} />;
  if (obj.type === "graph") return <GraphBox obj={obj} {...callbacks} />;
  return null;
});

/** Every equation and graph, bottom first, as the SVG stacks them. */
export const MathLayer = memo(function MathLayer({ doc, ...callbacks }: MathLayerProps) {
  return (
    <>
      {doc.order.map((id) => {
        const obj = doc.objects[id];
        return obj && (obj.type === "equation" || obj.type === "graph") ? (
          <MathItem key={id} obj={obj} {...callbacks} />
        ) : null;
      })}
    </>
  );
});
