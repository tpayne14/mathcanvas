import type { MathfieldElement } from "mathlive";
import { Check, ChevronRight, Hand, Maximize2, Plus, Square, X } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { CanvasController } from "../canvas";
import {
  createGraphFunction,
  GRAPH_LINE_WIDTHS,
  GRAPH_TEXT_SIZES,
  graphLineWidth,
  graphTextSize,
} from "../doc/factories";
import { displayName } from "../doc/naming";
import type { Graph, GraphFunction, Viewport } from "../doc/types";
import { formatNumber, parseTypedNumber } from "../math/format";
import { describeFunction, functionProblem, parametersFor } from "../math/graph";
import { showsNumberLine } from "../math/numberLine";
import { plainLetters } from "../math/mathlive-setup";
import { ADD_FUNCTION_EVENT } from "../voice/voice";
import { Button } from "./Button";
import { startEditing, stopEditing } from "./canvasEditing";
import { focusField } from "./focusField";
import { GAP, makeRoom, placePanel, type Box, type Side } from "./panelPlacement";
import { isSquareGraph } from "./math/squareGraph";
import { manageKeyboard } from "./math/keyboardPolicy";
import { onVirtualReturn } from "./math/virtualReturn";

export interface GraphEditPanelProps {
  graph: Graph;
  canvas: RefObject<CanvasController | null>;
  /**
   * Editing finished. `functions` are as typed (empty ones included);
   * `refocus`: return focus to the canvas (finished from the keyboard or with Done).
   */
  onDone(functions: readonly GraphFunction[], refocus: boolean): void;
  /** A view range typed in the View section (its own undo step). False if it can't be used. */
  onSetView(viewport: Viewport): boolean;
  onResetView(): void;
  /** Make square: the graph squared up, with the same scale on both axes (its own undo step). */
  onMakeSquare(): void;
  /** How thick its lines are and how big its numbers (its own undo step). */
  onSetLook(look: { lineWidth?: number; textSize?: number }): void;
  /** A function to add as a new row, focused and plotted, to check before Done (from "plot …" said aloud). */
  addFunction?: string;
  /** Finishes editing (keeping what's typed, like Done) and opens Interactive graphing. */
  onInteractive?(functions: readonly GraphFunction[]): void;
}

/**
 * The part of the screen the panel may use: the canvas, between the toolbars
 * along its top and the zoom and undo buttons along its bottom.
 */
function editingArea(): Box {
  const region = document.getElementById("canvas-region")?.getBoundingClientRect();
  // The top bar sits above the board; the tools float over its top edge, so those are what to clear.
  const top = document.querySelector("[data-canvas-bar=tools]")?.getBoundingClientRect();
  const bottom = document.querySelector("[data-canvas-bar=bottom]")?.getBoundingClientRect();
  // An open drawer covers the board's right edge: the panel stays clear of it.
  const drawerLeft = Math.min(
    ...Array.from(document.querySelectorAll("#list-drawer, #details-drawer"), (d) => d.getBoundingClientRect().left),
  );
  return {
    left: (region?.left ?? 0) + GAP,
    top: Math.max(region?.top ?? 0, top?.bottom ?? 0) + GAP,
    right: Math.min(region?.right ?? window.innerWidth, drawerLeft) - GAP,
    bottom: Math.min(region?.bottom ?? window.innerHeight, bottom?.top ?? Number.POSITIVE_INFINITY) - GAP,
  };
}

/**
 * Pressing Add function, a row's remove button or View keeps focus where it is
 * until the click lands. Otherwise focus left the math field on the press (its
 * focus ring vanishing) and reached the new row only on release, a flicker.
 */
const keepFocus = (e: { preventDefault(): void }) => e.preventDefault();

/** Whether the View section was left open, so it opens the same way next time. */
let viewOpenBefore = false;

/**
 * Edits a graph right on the board: its functions as math fields just above it
 * (below it if there's no room), plotted as they're typed. Meanwhile the graph
 * takes the pointer, so its points can be dragged. Enter, Escape, Done or
 * clicking away finishes; the change is one undo step.
 */
export function GraphEditPanel({
  graph,
  canvas,
  onDone,
  onSetView,
  onResetView,
  onMakeSquare,
  onSetLook,
  addFunction,
  onInteractive,
}: GraphEditPanelProps) {
  const [rows, setRows] = useState<GraphFunction[]>(() => {
    const typed = graph.functions.filter((fn) => fn.latex.trim());
    if (addFunction) return [...typed, createGraphFunction(addFunction, typed.length)];
    return graph.functions.length ? [...graph.functions] : [createGraphFunction("", 0)];
  });
  // The row to focus once it's drawn: the first at the start (or the one added by
  // voice), a new one after "Add function".
  // On a touch screen nothing is focused to begin with: focusing a field opens the math keyboard, over the graph,
  // and someone there may only want the other settings (the owner's request). It opens when they touch the field.
  const [focusId, setFocusId] = useState<string | null>(
    () =>
      (addFunction ? rows.at(-1) : window.matchMedia("(pointer: coarse)").matches ? undefined : rows[0])?.id ?? null,
  );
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

  const typedRows = () => latest.current.rows.map((r) => ({ ...r, latex: fields.current.get(r.id)?.value ?? r.latex }));
  const finish = (refocus: boolean) => {
    if (finished.current) return;
    finished.current = true;
    latest.current.onDone(typedRows(), refocus);
  };
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });

  // Follow the graph as the board scrolls and zooms, never covering it: above
  // it, below, to the right or to the left, wherever there's room. It keeps its
  // side while it still fits there (as rows are added or removed, or the View
  // section opens), so it doesn't jump about. When editing starts, or the panel
  // or window grows, and there's room nowhere, the board moves (zooming out if
  // it has to) to make room. Only then: moving the board yourself is left alone.
  // It's placed on every frame, and again the moment its size changes (before
  // that frame is drawn), so a row being added or removed never shows it for a
  // frame at its old place with its new size.
  const side = useRef<Side | null>(null);
  useLayoutEffect(() => {
    let frame = 0;
    let wantRoom = true;
    const place = () => {
      const view = canvas.current;
      const el = panel.current;
      if (!view || !el) return;
      const zoom = view.getZoom();
      const corner = view.toClient(graph.position);
      const object = {
        left: corner.x,
        top: corner.y,
        right: corner.x + graph.size.width * zoom,
        bottom: corner.y + graph.size.height * zoom,
      };
      const size = { width: el.offsetWidth, height: el.offsetHeight };
      const area = editingArea();
      let placed = placePanel(object, size, area, side.current);
      // On a phone the graph is centered across the screen while it's edited, not left where it was.
      const centering = wantRoom && window.matchMedia("(width < 48rem)").matches;
      const toCenter = (left: number, right: number) =>
        centering && right - left <= area.right - area.left ? (area.left + area.right) / 2 - (left + right) / 2 : 0;
      let centered = false;
      if (!placed.clear && wantRoom) {
        const room = makeRoom(object, size, area);
        if (room) {
          // Where the graph will be: the board only reports its new view on its next render.
          const moved = (x: number, y: number, dx: number) => ({
            x: room.around.x + (x - room.around.x) * room.scale + dx,
            y: room.around.y + (y - room.around.y) * room.scale + room.dy,
          });
          const first = [moved(object.left, object.top, room.dx), moved(object.right, object.bottom, room.dx)];
          const dx = room.dx + toCenter(first[0]!.x, first[1]!.x);
          view.setZoom(zoom * room.scale, room.around, { x: dx, y: room.dy });
          const [from, to] = [moved(object.left, object.top, dx), moved(object.right, object.bottom, dx)];
          placed = placePanel({ left: from.x, top: from.y, right: to.x, bottom: to.y }, size, area, side.current);
          centered = true;
        }
      }
      if (!centered) {
        const dx = toCenter(object.left, object.right);
        if (Math.abs(dx) > 1) {
          view.setZoom(
            zoom,
            { x: (object.left + object.right) / 2, y: (object.top + object.bottom) / 2 },
            { x: dx, y: 0 },
          );
          placed = placePanel(
            { ...object, left: object.left + dx, right: object.right + dx },
            size,
            area,
            side.current,
          );
        }
      }
      wantRoom = false;
      side.current = placed.side;
      el.style.transform = `translate(${Math.round(placed.box.left)}px, ${Math.round(placed.box.top)}px)`;
    };
    const everyFrame = () => {
      place();
      frame = requestAnimationFrame(everyFrame);
    };
    everyFrame();
    // Resize observers run after layout and before paint, in the same frame.
    let lastHeight = panel.current?.offsetHeight ?? 0;
    const resized = new ResizeObserver(() => {
      const height = panel.current?.offsetHeight ?? 0;
      if (height > lastHeight) wantRoom = true;
      lastHeight = height;
      place();
    });
    if (panel.current) resized.observe(panel.current);
    // Not for every resize: a phone sends one as its browser bars slide away while it's scrolled, and each made the
    // board move and zoom out to make room again (what the owner saw as the screen zooming way out).
    let size = [window.innerWidth, window.innerHeight];
    const onWindowResize = () => {
      const now = [window.innerWidth, window.innerHeight];
      if (now[0] !== size[0] || Math.abs(now[1]! - size[1]!) > 120) wantRoom = true;
      size = now;
    };
    window.addEventListener("resize", onWindowResize);
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
      window.removeEventListener("resize", onWindowResize);
    };
  }, [canvas, graph.position, graph.size]);

  // "plot …" said in one of the fields adds the function as a new row, to check.
  useEffect(() => {
    const el = panel.current;
    const onAdd = (e: Event) => {
      const latex = (e as CustomEvent<string>).detail;
      const fn = createGraphFunction(latex, latest.current.rows.length);
      setRows((all) => [...all, fn]);
      setFocusId(fn.id);
    };
    el?.addEventListener(ADD_FUNCTION_EVENT, onAdd);
    return () => el?.removeEventListener(ADD_FUNCTION_EVENT, onAdd);
  }, []);

  // Clicking anywhere but the panel, the graph or the math keyboard finishes; so does Escape.
  useEffect(() => {
    const inside = (target: EventTarget | null) =>
      target instanceof Node &&
      (panel.current?.contains(target) ||
        (target instanceof Element &&
          Boolean(
            // The math keyboard and the mic work on what's being edited.
            target.closest(`[data-object-id="${CSS.escape(graph.id)}"], .ML__keyboard, [data-keeps-editing]`),
          )));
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
    // A touch in the panel but not on a field puts the math keyboard away: a tap on iOS doesn't take the focus
    // off a field by itself, so the keyboard stayed over the settings (the owner's report).
    const onPanelTouch = (e: PointerEvent) => {
      if (e.pointerType === "mouse") return;
      if (e.target instanceof Element && e.target.closest("math-field")) return;
      const active = document.activeElement;
      if (active instanceof HTMLElement && active.closest("math-field")) {
        active.blur();
        window.mathVirtualKeyboard?.hide();
      }
    };
    const el = panel.current;
    el?.addEventListener("pointerdown", onPanelTouch, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    el?.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      el?.removeEventListener("focusout", onFocusOut);
      el?.removeEventListener("pointerdown", onPanelTouch, true);
    };
  }, [graph.id]);

  const draftGraph = { ...graph, functions: rows, parameters: parametersFor(rows, graph.parameters) };
  const name = displayName(graph);
  const numberLine = showsNumberLine(graph.display, rows);
  // The folded View and Lines and numbers sections, opened from buttons side by side.
  const [viewOpen, setViewOpen] = useState(viewOpenBefore);
  const [lookOpen, setLookOpen] = useState(lookOpenBefore);
  const viewId = useId();
  const lookId = useId();

  return (
    <div
      ref={panel}
      role="group"
      aria-label={`Edit ${name}`}
      data-testid="graph-edit"
      data-graph-edit=""
      className="fixed top-0 left-0 z-[7] flex w-[min(27rem,calc(100vw-1rem))] flex-col gap-1 rounded-lg border-2 border-accent bg-bg p-2 text-fg shadow-lg"
    >
      {rows.map((fn, i) => (
        <FunctionRow
          key={fn.id}
          fn={fn}
          index={i}
          summary={summaryOf(fn, draftGraph)}
          error={Boolean(fn.latex.trim()) && functionProblem(fn.latex, draftGraph) !== ""}
          placeholder={numberLine ? "x>" : "y="}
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
      <div className="flex flex-wrap gap-x-1 border-t-2 border-border pt-1">
        <Fold
          label="View"
          open={viewOpen}
          controls={viewId}
          onToggle={() => {
            // One of the two at a time: opening one closes the other.
            setViewOpen((viewOpenBefore = !viewOpen));
            if (!viewOpen) setLookOpen((lookOpenBefore = false));
          }}
        />
        <Fold
          label="Lines and numbers"
          open={lookOpen}
          controls={lookId}
          onToggle={() => {
            setLookOpen((lookOpenBefore = !lookOpen));
            if (!lookOpen) setViewOpen((viewOpenBefore = false));
          }}
        />
        {onInteractive ? (
          // Short on screen, so the editor stays as small as it was; its name is the whole thing.
          <Button
            variant="ghost"
            onMouseDown={keepFocus}
            icon={<Hand size={18} />}
            aria-label="Interactive graphing"
            title="Interactive graphing: place points, lines and shading by dragging them onto a bigger graph"
            data-graph-interactive=""
            className="ml-auto"
            onClick={() => {
              if (finished.current) return;
              finished.current = true;
              onInteractive(typedRows());
            }}
          >
            Interactive
          </Button>
        ) : null}
      </div>
      <ViewSection
        id={viewId}
        open={viewOpen}
        viewport={graph.viewport}
        numberLine={numberLine}
        onSetView={onSetView}
        onResetView={onResetView}
      />
      <LookSection
        id={lookId}
        open={lookOpen}
        lineWidth={graphLineWidth(graph)}
        textSize={graphTextSize(graph)}
        onSetLook={onSetLook}
      />
      <div className="flex flex-wrap items-center gap-x-1 gap-y-2 pt-1">
        <Button
          data-add=""
          variant="ghost"
          onMouseDown={keepFocus}
          icon={<Plus size={20} />}
          onClick={() => {
            const fn = createGraphFunction("", rows.length);
            setRows([...rows, fn]);
            setFocusId(fn.id);
          }}
        >
          Add function
        </Button>
        {numberLine || isSquareGraph(graph) ? (
          <span className="mr-auto" />
        ) : (
          <Button
            variant="ghost"
            onMouseDown={keepFocus}
            icon={<Square size={18} />}
            title="Square the graph, with the same scale on both axes, so circles look round"
            onClick={onMakeSquare}
            className="mr-auto"
          >
            Make square
          </Button>
        )}
        <Button variant="primary" icon={<Check size={20} />} data-graph-done="" onClick={() => finish(true)}>
          Done
        </Button>
      </div>
    </div>
  );
}

/** Whether the Lines and numbers section was left open, so it opens the same way next time. */
let lookOpenBefore = false;

/** A button that opens and folds away a section of the editor. */
function Fold(props: { label: string; open: boolean; controls: string; onToggle(): void }) {
  return (
    <Button
      variant="ghost"
      aria-expanded={props.open}
      aria-controls={props.controls}
      onMouseDown={keepFocus}
      icon={
        <ChevronRight
          size={18}
          className={`transition-transform motion-reduce:transition-none ${props.open ? "rotate-90" : ""}`}
        />
      }
      onClick={props.onToggle}
    >
      {props.label}
    </Button>
  );
}

/**
 * How thick the graph's lines are and how big its numbers, folded away under
 * a "Lines and numbers" button. Each choice applies at once, as its own undo step.
 */
function LookSection({
  id,
  open,
  lineWidth,
  textSize,
  onSetLook,
}: {
  id: string;
  open: boolean;
  lineWidth: number;
  textSize: number;
  onSetLook(look: { lineWidth?: number; textSize?: number }): void;
}) {
  const choices = (
    name: string,
    options: readonly { value: number; label: string }[],
    current: number,
    choose: (value: number) => void,
  ) => (
    <div role="group" aria-label={name} className="flex flex-wrap items-center gap-1">
      <span aria-hidden="true" className="w-16">
        {name}
      </span>
      {options.map((o) => (
        <Button
          key={o.value}
          variant="tool"
          aria-pressed={o.value === current}
          onMouseDown={keepFocus}
          onClick={() => choose(o.value)}
        >
          {o.label}
        </Button>
      ))}
    </div>
  );
  return (
    <div id={id} hidden={!open} className="flex flex-col gap-1 pl-2">
      {choices("Lines", GRAPH_LINE_WIDTHS, lineWidth, (value) => onSetLook({ lineWidth: value }))}
      {choices("Numbers", GRAPH_TEXT_SIZES, textSize, (value) => onSetLook({ textSize: value }))}
    </div>
  );
}

type ViewKey = keyof Viewport;

/**
 * The graph's view range, folded away under a "View" button to keep the panel
 * short: x from … to …, y from … to … (a number line's from … to …), Reset
 * view, and whether it shows as a coordinate plane or number lines. Each value
 * applies as it's finished (Enter or leaving the box), as its own undo step.
 */
function ViewSection({
  id,
  open,
  viewport,
  numberLine,
  onSetView,
  onResetView,
}: {
  id: string;
  open: boolean;
  viewport: Viewport;
  numberLine: boolean;
  onSetView(viewport: Viewport): boolean;
  onResetView(): void;
}) {
  const [problem, setProblem] = useState("");
  const commit = (key: ViewKey, value: number) => {
    if (value === viewport[key]) return;
    const ok = onSetView({ ...viewport, [key]: value });
    const axis = numberLine ? "" : `${key[0]} `;
    setProblem(ok ? "" : `"${axis}from" has to be less than "${axis}to".`);
  };

  return (
    <div className="flex flex-col">
      <div id={id} hidden={!open} className="flex flex-col gap-1 pl-2">
        {(numberLine ? (["x"] as const) : (["x", "y"] as const)).map((axis) => (
          <div key={axis} className="flex items-center gap-1.5">
            <ViewField
              label={numberLine ? "from" : `${axis} from`}
              shownLabel={numberLine ? "From" : undefined}
              value={viewport[`${axis}Min`]}
              onCommit={(v) => commit(`${axis}Min`, v)}
            />
            <ViewField
              label={numberLine ? "to" : `${axis} to`}
              shownLabel="to"
              value={viewport[`${axis}Max`]}
              onCommit={(v) => commit(`${axis}Max`, v)}
            />
          </div>
        ))}
        <p role="status" className="text-xs text-danger empty:hidden">
          {problem}
        </p>
        <Button
          variant="ghost"
          icon={<Maximize2 size={18} />}
          className="self-start"
          onClick={() => {
            setProblem("");
            onResetView();
          }}
        >
          Reset view
        </Button>
      </div>
    </div>
  );
}

/** One view value: type a number (or a fraction) and press Enter or leave the box. */
function ViewField(props: { label: string; shownLabel?: string; value: number; onCommit(value: number): void }) {
  const shown = formatNumber(props.value);
  const [draft, setDraft] = useState<string | null>(null);
  const id = useId();
  const finish = (text: string) => {
    setDraft(null);
    const value = parseTypedNumber(text);
    if (value !== null) props.onCommit(value);
  };
  return (
    <>
      <label htmlFor={id} className="whitespace-nowrap">
        {props.shownLabel ? <span aria-hidden="true">{props.shownLabel}</span> : props.label}
        {props.shownLabel ? <span className="sr-only">{props.label}</span> : null}
      </label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        spellCheck={false}
        autoComplete="off"
        data-view={props.label}
        value={draft ?? shown}
        onFocus={(e) => {
          setDraft(shown);
          e.currentTarget.select();
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => finish(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            finish(e.currentTarget.value);
          }
        }}
        className="min-h-(--mc-target) w-[5.5rem] min-w-0 rounded-md border-2 border-border bg-bg px-2 py-1 text-fg tabular-nums"
      />
    </>
  );
}

function summaryOf(fn: GraphFunction, graph: Graph): string {
  if (!fn.latex.trim()) return "";
  return functionProblem(fn.latex, graph) || describeFunction(fn, graph);
}

function FunctionRow(props: {
  fn: GraphFunction;
  index: number;
  summary: string;
  /** The summary says what's wrong. */
  error: boolean;
  /** Shown in the field while it's empty. */
  placeholder: string;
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
    el.placeholder = handlers.current.placeholder;
    plainLetters(el);
    const stopKeyboard = manageKeyboard(el);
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
    const stopReturn = onVirtualReturn(el, () => handlers.current.onEnter());
    return () => {
      stopReturn();
      stopKeyboard();
      el.removeEventListener("input", onInput);
      el.removeEventListener("keydown", onKeyDown, true);
      handlers.current.register(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the field owns its value while editing
  }, []);

  useEffect(() => {
    const el = field.current;
    if (!focusNow || !el) return;
    // Keeps asking until it has focus (not cancelled here: it stops itself, or when the row goes).
    focusField(el, () => !el.isConnected);
    handlers.current.onFocused();
  }, [focusNow]);

  const { error } = props;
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
        <Button
          variant="ghost"
          iconOnly
          icon={<X size={18} />}
          title="Remove this function"
          onMouseDown={keepFocus}
          onClick={props.onRemove}
        >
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
