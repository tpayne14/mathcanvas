import type { MathfieldElement } from "mathlive";
import { Check, Plus, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type RefObject } from "react";
import type { CanvasController } from "../canvas";
import { createGraphFunction } from "../doc/factories";
import { displayName } from "../doc/naming";
import type { Graph, GraphFunction } from "../doc/types";
import { parseFunction } from "../math/functions";
import { describeFunction, parametersFor } from "../math/graph";
import "../math/mathlive-setup";
import { Button } from "./Button";
import { startEditing, stopEditing } from "./canvasEditing";

export interface GraphEditPanelProps {
  graph: Graph;
  canvas: RefObject<CanvasController | null>;
  /**
   * Editing finished. `functions` are as typed (empty ones included);
   * `refocus`: return focus to the canvas (finished from the keyboard or with Done).
   */
  onDone(functions: readonly GraphFunction[], refocus: boolean): void;
}

/** Room left at the top of the screen for the toolbars before the panel goes under the graph. */
const TOP_ROOM = 64;

/**
 * Edits a graph right on the board: its functions as math fields just above it
 * (below it if there's no room), plotted as they're typed. Meanwhile the graph
 * takes the pointer, so its points can be dragged. Enter, Escape, Done or
 * clicking away finishes; the change is one undo step.
 */
export function GraphEditPanel({ graph, canvas, onDone }: GraphEditPanelProps) {
  const [rows, setRows] = useState<GraphFunction[]>(() =>
    graph.functions.length ? [...graph.functions] : [createGraphFunction("", 0)],
  );
  // The row to focus once it's drawn: the first at the start, a new one after "Add function".
  const [focusId, setFocusId] = useState<string | null>(() => rows[0]?.id ?? null);
  const panel = useRef<HTMLDivElement>(null);
  const finished = useRef(false);
  // The fields themselves: finishing reads what they hold, so a key typed just
  // before Enter is never lost to a redraw or event that hasn't happened yet.
  const fields = useRef(new Map<string, MathfieldElement>());
  const latest = useRef({ rows, onDone });
  useEffect(() => {
    latest.current = { rows, onDone };
  });

  // The graph plots what's typed so far.
  useEffect(() => startEditing(graph.id, rows), [graph.id, rows]);
  useEffect(() => stopEditing, []);

  const finish = (refocus: boolean) => {
    if (finished.current) return;
    finished.current = true;
    const current = latest.current.rows.map((r) => ({ ...r, latex: fields.current.get(r.id)?.value ?? r.latex }));
    latest.current.onDone(current, refocus);
  };
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });

  // Follow the graph as the board scrolls and zooms.
  useEffect(() => {
    let frame = 0;
    const place = () => {
      const view = canvas.current;
      const el = panel.current;
      if (view && el) {
        const zoom = view.getZoom();
        const corner = view.toClient(graph.position);
        const height = el.offsetHeight;
        const above = corner.y - height - 8;
        const top =
          above >= TOP_ROOM
            ? above
            : Math.max(TOP_ROOM, Math.min(corner.y + graph.size.height * zoom + 8, window.innerHeight - height - 8));
        const left = Math.max(8, Math.min(corner.x, window.innerWidth - el.offsetWidth - 8));
        el.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
      }
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [canvas, graph.position, graph.size]);

  // Clicking anywhere but the panel, the graph or the math keyboard finishes; so does Escape.
  useEffect(() => {
    const inside = (target: EventTarget | null) =>
      target instanceof Node &&
      (panel.current?.contains(target) ||
        (target instanceof Element &&
          Boolean(target.closest(`[data-object-id="${CSS.escape(graph.id)}"], .ML__keyboard`))));
    const onPointerDown = (e: PointerEvent) => {
      if (!inside(e.target)) finishRef.current(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      finishRef.current(true);
    };
    const onFocusOut = (e: FocusEvent) => {
      if (e.relatedTarget && !inside(e.relatedTarget)) finishRef.current(false);
    };
    const el = panel.current;
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    el?.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      el?.removeEventListener("focusout", onFocusOut);
    };
  }, [graph.id]);

  const draftGraph = { ...graph, functions: rows, parameters: parametersFor(rows, graph.parameters) };
  const name = displayName(graph);

  return (
    <div
      ref={panel}
      role="group"
      aria-label={`Edit ${name}`}
      data-testid="graph-edit"
      className="fixed top-0 left-0 z-[7] flex w-[min(26rem,calc(100vw-1rem))] flex-col gap-1 rounded-lg border-2 border-accent bg-bg p-2 text-fg shadow-lg"
    >
      {rows.map((fn, i) => (
        <FunctionRow
          key={fn.id}
          fn={fn}
          index={i}
          summary={summaryOf(fn, draftGraph)}
          focusNow={fn.id === focusId}
          onFocused={() => setFocusId(null)}
          register={(el) => (el ? fields.current.set(fn.id, el) : fields.current.delete(fn.id))}
          onInput={(latex) => setRows((all) => all.map((r) => (r.id === fn.id ? { ...r, latex } : r)))}
          onEnter={() => finish(true)}
          onRemove={() => {
            const next = rows.filter((r) => r.id !== fn.id);
            setRows(next);
            // Keep focus in the panel: on the row that took this one's place, or Add function.
            setFocusId(next[Math.min(i, next.length - 1)]?.id ?? null);
            if (!next.length)
              requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>("[data-add]")?.focus());
          }}
        />
      ))}
      <div className="flex items-center justify-between gap-2 pt-1">
        <Button
          data-add=""
          variant="ghost"
          icon={<Plus size={20} />}
          onClick={() => {
            const fn = createGraphFunction("", rows.length);
            setRows([...rows, fn]);
            setFocusId(fn.id);
          }}
        >
          Add function
        </Button>
        <Button variant="primary" icon={<Check size={20} />} onClick={() => finish(true)}>
          Done
        </Button>
      </div>
    </div>
  );
}

function summaryOf(fn: GraphFunction, graph: Graph): string {
  if (!fn.latex.trim()) return "";
  const parsed = parseFunction(fn.latex);
  return parsed.ok ? describeFunction(fn, graph) : parsed.error;
}

function FunctionRow(props: {
  fn: GraphFunction;
  index: number;
  summary: string;
  focusNow: boolean;
  onFocused(): void;
  register(el: MathfieldElement | null): void;
  onInput(latex: string): void;
  onEnter(): void;
  onRemove(): void;
}) {
  const { fn, index, summary, focusNow } = props;
  const field = useRef<MathfieldElement | null>(null);
  const summaryId = useId();
  const handlers = useRef(props);
  useEffect(() => {
    handlers.current = props;
  });

  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.value = fn.latex;
    handlers.current.register(el);
    el.placeholder = "y=";
    el.mathVirtualKeyboardPolicy = "auto";
    const onInput = () => handlers.current.onInput(el.value);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        // A frame later, once the math field has taken in every key typed before Enter.
        requestAnimationFrame(() => handlers.current.onEnter());
      }
    };
    el.addEventListener("input", onInput);
    el.addEventListener("keydown", onKeyDown, true);
    return () => {
      el.removeEventListener("input", onInput);
      el.removeEventListener("keydown", onKeyDown, true);
      handlers.current.register(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the field owns its value while editing
  }, []);

  useEffect(() => {
    if (!focusNow) return;
    field.current?.focus();
    handlers.current.onFocused();
  }, [focusNow]);

  const error = Boolean(summary) && !parseFunction(fn.latex).ok;
  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-1">
        <span aria-hidden="true" className="size-3 shrink-0 rounded-full" style={{ background: fn.color }} />
        <math-field
          ref={field}
          aria-label={`Function ${index + 1}`}
          aria-describedby={summary ? summaryId : undefined}
          data-testid="graph-function"
          className="mc-inline-math min-h-(--mc-target) min-w-0 flex-1 rounded-md border-2 border-border bg-bg px-1 text-lg text-fg"
        />
        <Button variant="ghost" iconOnly icon={<X size={18} />} title="Remove this function" onClick={props.onRemove}>
          Remove function {index + 1}
        </Button>
      </div>
      {summary ? (
        <p id={summaryId} className={`pl-4 text-xs ${error ? "text-danger" : "text-muted"}`}>
          {summary}
        </p>
      ) : null}
    </div>
  );
}
