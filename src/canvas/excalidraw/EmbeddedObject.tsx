import type { ObjectPatch } from "../../doc/types";
import { EquationView } from "../../ui/math/EquationView";
import { GraphView } from "../../ui/math/GraphView";
import { embeddedContent, type Element } from "./mapping";

export interface EmbeddedObjectProps {
  element: Element;
  theme: "light" | "dark";
  /** The student clicked into it to interact (drag graph points). Otherwise it ignores the pointer. */
  active: boolean;
  /** An edit made inside the object on the canvas (e.g. a dragged graph point). */
  onEdit(patch: ObjectPatch): void;
}

/**
 * Fills an Excalidraw embeddable box with live math. In dark mode it uses the
 * same colour inversion Excalidraw applies to the rest of the canvas.
 */
export function EmbeddedObject({ element, theme, active, onEdit }: EmbeddedObjectProps) {
  const content = embeddedContent(element);
  if (!content) return null;
  // JSXGraph turns pointer events back on for its lines and labels, which would
  // catch scrolling and clicks meant for the board: off until the graph is active.
  const darkClass = `${theme === "dark" ? "mc-embed-dark" : ""} ${active ? "" : "mc-embed-inert"}`;

  if (content.type === "equation") {
    // While the box is being resized the font scales with it, like Excalidraw text.
    const scale = content.builtHeight > 0 ? element.height / content.builtHeight : 1;
    return (
      <div className={`mc-embed flex h-full w-full items-center justify-center ${darkClass}`}>
        <EquationView latex={content.latex} fontSize={content.fontSize * scale} color={content.style.stroke} />
      </div>
    );
  }

  return (
    <div className={`mc-embed h-full w-full ${darkClass}`}>
      <GraphView
        graph={content}
        onMovePoint={(pointId, x, y) =>
          onEdit({ plotPoints: content.plotPoints.map((p) => (p.id === pointId ? { ...p, x, y } : p)) })
        }
      />
    </div>
  );
}
