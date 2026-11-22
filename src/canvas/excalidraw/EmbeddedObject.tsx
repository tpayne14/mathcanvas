import { memo, useMemo } from "react";
import type { ObjectPatch } from "../../doc/types";
import { parametersFor } from "../../math/graph";
import { showsNumberLine } from "../../math/numberLine";
import { workedLatex, workedSpeech } from "../../math/solving";
import { useCanvasEditing } from "../../ui/canvasEditing";
import { GeometryView } from "../../ui/geometry/GeometryView";
import { EquationView } from "../../ui/math/EquationView";
import { GraphSliders } from "../../ui/math/GraphSliders";
import { GraphView } from "../../ui/math/GraphView";
import { NumberLineView } from "../../ui/math/NumberLineView";
import { embeddedContent, equationScale, type Element } from "./mapping";

export interface EmbeddedObjectProps {
  element: Element;
  /**
   * The element's version when drawn. Excalidraw changes elements in place, so
   * this is how a changed one (moved, resized, edited) is told from the same one.
   */
  version: number;
  theme: "light" | "dark";
  /** An edit made inside the object on the canvas (e.g. a dragged graph point). */
  onEdit(patch: ObjectPatch): void;
  /** A graph's slider moved. Kept apart from `onEdit` so a drag is one undo step. */
  onSetParameter(name: string, value: number): void;
  /** A slider value typed exactly on the board. */
  onTypeParameter(name: string, value: number): void;
}

/**
 * Fills an Excalidraw embeddable box with live math. In dark mode it uses the
 * same color inversion Excalidraw applies to the rest of the canvas.
 *
 * Excalidraw draws every box again whenever the board scrolls or zooms; one
 * whose element hasn't changed is skipped (its callbacks only ever act on the
 * same element), so zooming doesn't redraw every graph and slider each step.
 */
export const EmbeddedObject = memo(
  EmbeddedObjectView,
  (a, b) => a.element === b.element && a.version === b.version && a.theme === b.theme,
);

function EmbeddedObjectView({ element, theme, onEdit, onSetParameter, onTypeParameter }: EmbeddedObjectProps) {
  const content = embeddedContent(element);
  const editing = useCanvasEditing((s) => s.id === element.id);
  const draft = useCanvasEditing((s) => (s.id === element.id ? s.draft : null));
  // While a graph's functions are being typed, plot them (and their sliders) as they are so far.
  const graph = useMemo(() => {
    if (content?.type !== "graph" || !draft) return content?.type === "graph" ? content : null;
    return { ...content, functions: draft, parameters: parametersFor(draft, content.parameters) };
  }, [content, draft]);
  if (!content) return null;
  const dark = theme === "dark" ? "mc-embed-dark" : "";

  if (content.type === "equation") {
    // While the box is being resized the math scales to fit inside it, centred.
    const scale = equationScale(content, element.width, element.height);
    return (
      <div
        data-object-id={element.id}
        className={`mc-embed flex h-full w-full items-center justify-center ${dark} ${editing ? "invisible" : ""}`}
      >
        <EquationView
          latex={workedLatex(content.latex, content.solving)}
          fontSize={content.fontSize * scale}
          color={content.style.stroke}
          spoken={content.solving?.steps.length ? workedSpeech(content.latex, content.solving) : undefined}
        />
      </div>
    );
  }

  if (content.type === "geometry") {
    // Shapes are moved and reshaped in Geometry mode; on the board the box only moves.
    return (
      <div data-object-id={element.id} className={`mc-embed mc-embed-inert relative h-full w-full ${dark}`}>
        <GeometryView
          geometry={{ ...content, size: { width: element.width, height: element.height } }}
          emptyHint="Double-click to add shapes"
          board
        />
      </div>
    );
  }

  return (
    // A graph being edited takes the pointer, so its points can be dragged and its view
    // moved and zoomed, and gets a colored border. Otherwise only its sliders take the
    // pointer: JSXGraph turns pointer events back on for its lines and labels, which
    // would catch scrolling and clicks meant for the board.
    <div
      data-object-id={element.id}
      data-editing={editing ? "" : undefined}
      className={`mc-embed relative flex h-full w-full flex-col ${dark} ${editing ? "mc-embed-live mc-embed-editing" : ""}`}
    >
      <div className={`relative min-h-0 flex-1 ${editing ? "" : "mc-embed-inert"}`}>
        <div className="absolute inset-0">
          {showsNumberLine(graph!.display, graph!.functions) ? (
            <NumberLineView graph={graph!} interactive={editing} onViewChange={(viewport) => onEdit({ viewport })} />
          ) : (
            <GraphView
              graph={graph!}
              id={element.id}
              interactive={editing}
              onViewChange={(viewport) => onEdit({ viewport })}
              onMovePoint={(pointId, x, y) =>
                onEdit({ plotPoints: content.plotPoints.map((p) => (p.id === pointId ? { ...p, x, y } : p)) })
              }
            />
          )}
        </div>
      </div>
      {graph!.parameters.length ? (
        <GraphSliders parameters={graph!.parameters} onChange={onSetParameter} onType={onTypeParameter} />
      ) : null}
    </div>
  );
}
