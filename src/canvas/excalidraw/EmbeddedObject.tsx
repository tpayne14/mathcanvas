import { useMemo } from "react";
import type { ObjectPatch } from "../../doc/types";
import { parametersFor } from "../../math/graph";
import { useCanvasEditing } from "../../ui/canvasEditing";
import { EquationView } from "../../ui/math/EquationView";
import { GraphSliders } from "../../ui/math/GraphSliders";
import { GraphView } from "../../ui/math/GraphView";
import { embeddedContent, equationScale, type Element } from "./mapping";

export interface EmbeddedObjectProps {
  element: Element;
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
 * same colour inversion Excalidraw applies to the rest of the canvas.
 */
export function EmbeddedObject({ element, theme, onEdit, onSetParameter, onTypeParameter }: EmbeddedObjectProps) {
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
        <EquationView latex={content.latex} fontSize={content.fontSize * scale} color={content.style.stroke} />
      </div>
    );
  }

  return (
    // A graph being edited takes the pointer, so its points can be dragged. Otherwise only
    // its sliders do: JSXGraph turns pointer events back on for its lines and labels, which
    // would catch scrolling and clicks meant for the board.
    <div
      data-object-id={element.id}
      className={`mc-embed flex h-full w-full flex-col ${dark} ${editing ? "mc-embed-live" : ""}`}
    >
      <div className={`relative min-h-0 flex-1 ${editing ? "" : "mc-embed-inert"}`}>
        <div className="absolute inset-0">
          <GraphView
            graph={graph!}
            onMovePoint={(pointId, x, y) =>
              onEdit({ plotPoints: content.plotPoints.map((p) => (p.id === pointId ? { ...p, x, y } : p)) })
            }
          />
        </div>
      </div>
      {graph!.parameters.length ? (
        <GraphSliders parameters={graph!.parameters} onChange={onSetParameter} onType={onTypeParameter} />
      ) : null}
    </div>
  );
}
