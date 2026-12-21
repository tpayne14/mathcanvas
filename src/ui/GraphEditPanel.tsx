import type { MathfieldElement } from "mathlive";
import { consumePointer } from "./floatingUi";
import { AudioLines, Hand, Square } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { CanvasController } from "../canvas";
import { createGraphFunction } from "../doc/factories";
import { displayName } from "../doc/naming";
import type { Graph, GraphFunction, GraphParameter } from "../doc/types";
import { playGraph, stopSound, useGraphSound } from "../audio/graphSound";
import { functionProblem, parametersFor } from "../math/graph";
import { showsNumberLine } from "../math/numberLine";
import { ADD_FUNCTION_EVENT } from "../voice/voice";
import { Button, CloseButton } from "./base";
import { startEditing, stopEditing } from "./canvasEditing";
import { GAP, makeRoom, placePanel, type Box, type Side } from "./panelPlacement";
import { FunctionRow } from "./math/FunctionRow";
import { SliderRow } from "./math/SliderRow";

export interface GraphEditPanelProps {
  graph: Graph;
  canvas: RefObject<CanvasController | null>;
  /**
   * Editing finished. `functions` are as typed (empty ones included) and `parameters` are the sliders as they stand;
   * `refocus`: return focus to the canvas (finished from the keyboard or with Close).
   */
  onDone(functions: readonly GraphFunction[], refocus: boolean, parameters: readonly GraphParameter[]): void;
  /** A function to add as a new row, focused and plotted, to check before Done (from "plot …" said aloud). */
  addFunction?: string;
  /** Finishes editing (keeping what's typed, like Close) and opens Interactive graphing. */
  onInteractive?(functions: readonly GraphFunction[], parameters: readonly GraphParameter[]): void;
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
    ...Array.from(document.querySelectorAll("#board-panel"), (d) => d.getBoundingClientRect().left),
  );
  return {
    left: (region?.left ?? 0) + GAP,
    top: Math.max(region?.top ?? 0, top?.bottom ?? 0) + GAP,
    right: Math.min(region?.right ?? window.innerWidth, drawerLeft) - GAP,
    bottom: Math.min(region?.bottom ?? window.innerHeight, bottom?.top ?? Number.POSITIVE_INFINITY) - GAP,
  };
}

/**
 * Pressing a row's buttons or Move points keeps focus where it is
 * until the click lands. Otherwise focus left the math field on the press (its
 * focus ring vanishing) and reached the new row only on release, a flicker.
 */
const keepFocus = (e: { preventDefault(): void }) => e.preventDefault();

/**
 * Edits a graph right on the board: its functions as math fields just above it
 * (below it if there's no room), plotted as they're typed. Meanwhile the graph
 * takes the pointer, so its points can be dragged. Enter, Escape, Done or
 * clicking away finishes; the change is one undo step.
 */
export function GraphEditPanel({ graph, canvas, onDone, addFunction, onInteractive }: GraphEditPanelProps) {
  // The list always ends with one empty row ("Type a function"), which becomes a function once it's typed into.
  const [rows, setRows] = useState<GraphFunction[]>(() => {
    const typed = graph.functions.filter((fn) => fn.latex.trim());
    return withEmptyRow(addFunction ? [...typed, createGraphFunction(addFunction, typed.length)] : typed);
  });
  // The row to focus once it's drawn: the first at the start (or the one added by
  // voice), a new one after "Add function".
  // On a touch screen nothing is focused to begin with: focusing a field opens the math keyboard, over the graph,
  // and someone there may only want the other settings (the owner's request). It opens when they touch the field.
  const [focusId, setFocusId] = useState<string | null>(
    () =>
      (addFunction ? rows.at(-2) : window.matchMedia("(pointer: coarse)").matches ? undefined : rows[0])?.id ?? null,
  );
  // Sliders moved or typed in the panel, by letter: kept until the edit finishes, like the functions.
  const [moved, setMoved] = useState<Record<string, GraphParameter>>({});
  const panel = useRef<HTMLDivElement>(null);
  const finished = useRef(false);
  // The fields themselves: finishing reads what they hold, so a key typed just
  // before Enter is never lost to a redraw or event that hasn't happened yet.
  const fields = useRef(new Map<string, MathfieldElement>());
  // A slider for each letter other than x and y, made by itself (parametersFor), with the values moved so far.
  const parameters = useMemo(
    () => parametersFor(rows, graph.parameters).map((p) => moved[p.name] ?? p),
    [rows, graph.parameters, moved],
  );
  const latest = useRef({ rows, onDone, parameters });
  useEffect(() => {
    latest.current = { rows, onDone, parameters };
  });

  // The graph plots what's typed so far, with its sliders as they stand.
  useEffect(() => startEditing(graph.id, rows, parameters), [graph.id, rows, parameters]);
  useEffect(() => stopEditing, []);

  const typedRows = () => latest.current.rows.map((r) => ({ ...r, latex: fields.current.get(r.id)?.value ?? r.latex }));
  const finish = (refocus: boolean) => {
    if (finished.current) return;
    finished.current = true;
    latest.current.onDone(typedRows(), refocus, latest.current.parameters);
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
      // Drawn only once it has its place: until then it would be a frame at the top left of the screen.
      el.style.visibility = "visible";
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
      // Empty rows go, except the one being typed or pasted into: what it's given arrives just after this.
      const active = document.activeElement;
      setRows((all) =>
        withEmptyRow([
          ...all.filter((r) => r.latex.trim() || (active && fields.current.get(r.id)?.contains(active))),
          fn,
        ]),
      );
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
            target.closest(
              `[data-object-id="${CSS.escape(graph.id)}"], .ML__keyboard, [data-big-keyboard], [data-keeps-editing]`,
            ),
          )));
    const onPointerDown = (e: PointerEvent) => {
      if (!inside(e.target)) finishRef.current(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Escape in one of a row's menus closes the menu first.
      if (e.target instanceof Element && e.target.closest("[role=menu]")) return;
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

  const draftGraph = { ...graph, functions: rows, parameters };
  const name = displayName(graph);
  const numberLine = showsNumberLine(graph.display, rows);
  const sounding = useGraphSound((st) => st.playing?.startsWith(`${graph.id}/`) ?? false);
  const listen = () => {
    if (sounding) stopSound();
    else playGraph(draftGraph);
  };

  const setParameter = (p: GraphParameter, value: number, widen: boolean) => {
    const next = widen
      ? { ...p, value, min: Math.min(p.min, value), max: Math.max(p.max, value) }
      : { ...p, value: Math.min(p.max, Math.max(p.min, value)) };
    setMoved((all) => ({ ...all, [p.name]: next }));
  };

  return (
    <div
      ref={panel}
      role="group"
      aria-label={`Edit ${name}`}
      data-testid="graph-edit"
      data-graph-edit=""
      data-floating-bar=""
      {...consumePointer}
      className="fixed top-0 left-0 z-[7] flex w-[min(26rem,calc(100vw-1rem))] flex-col gap-3 rounded-[14px] border border-line bg-bg p-4 text-fg shadow-(--mc-shadow)"
      style={{ visibility: "hidden" }}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-(length:--mc-text-base) font-bold">{name}</h3>
        <CloseButton shortcut="Esc" data-graph-done="" onMouseDown={keepFocus} onClick={() => finish(true)} />
      </div>
      <div className="flex flex-col gap-2">
        {rows.map((fn, i) => {
          const isNew = i === rows.length - 1 && !fn.latex.trim();
          const update = (change: Partial<GraphFunction>) =>
            setRows((all) => withEmptyRow(all.map((r) => (r.id === fn.id ? { ...r, ...change } : r))));
          return (
            <FunctionRow
              key={fn.id}
              index={i}
              latex={fn.latex}
              color={fn.color}
              dash={fn.dash}
              isNew={isNew}
              keepFocus
              summary={summaryOf(fn, draftGraph)}
              error={Boolean(fn.latex.trim()) && functionProblem(fn.latex, draftGraph) !== ""}
              placeholder={isNew ? "Type a function" : numberLine ? "x>" : "y="}
              focusNow={fn.id === focusId}
              onFocused={() => setFocusId(null)}
              register={(el) => (el ? fields.current.set(fn.id, el) : fields.current.delete(fn.id))}
              onInput={(latex) => update({ latex })}
              onColor={(color) => update({ color })}
              onDash={(dash) => update({ dash })}
              onEnter={() => finish(true)}
              // The only function can't be deleted, and the empty row has nothing to delete.
              onDelete={
                isNew || rows.filter((r) => r.latex.trim()).length < 2
                  ? undefined
                  : () => {
                      const next = withEmptyRow(rows.filter((r) => r.id !== fn.id));
                      setRows(next);
                      // Keep focus in the panel: on the row that took this one's place.
                      setFocusId(next[Math.min(i, next.length - 1)]?.id ?? null);
                    }
              }
            />
          );
        })}
      </div>
      {parameters.length ? (
        <div className="flex flex-col gap-2">
          <div data-testid="graph-sliders" className="flex flex-col gap-1.5 rounded-(--mc-radius-lg) bg-surface p-2">
            {parameters.map((p) => (
              <SliderRow
                key={p.name}
                param={p}
                onChange={(v) => setParameter(p, v, false)}
                onType={(v) => setParameter(p, v, true)}
              />
            ))}
          </div>
          <p className="text-(length:--mc-text-sm) text-muted">
            A slider appears by itself for each letter other than x and y.
          </p>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
        <Button
          onMouseDown={keepFocus}
          icon={sounding ? <Square size={18} /> : <AudioLines size={20} />}
          onClick={listen}
          data-graph-listen=""
        >
          {sounding ? "Stop" : "Listen"}
        </Button>
        {onInteractive ? (
          <Button
            onMouseDown={keepFocus}
            icon={<Hand size={20} />}
            title="Move points: place points, lines and shading by dragging them onto a bigger graph"
            data-graph-interactive=""
            onClick={() => {
              if (finished.current) return;
              finished.current = true;
              onInteractive(typedRows(), latest.current.parameters);
            }}
          >
            Move points
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The list as the panel shows it: always ending with one empty row, which becomes a function when typed into (and
 * never more than one empty row at the end, nor an empty list).
 */
function withEmptyRow(list: readonly GraphFunction[]): GraphFunction[] {
  const rows = [...list];
  if (!rows.length || rows.at(-1)!.latex.trim()) rows.push(createGraphFunction("", rows.length));
  while (rows.length > 1 && !rows.at(-1)!.latex.trim() && !rows.at(-2)!.latex.trim()) rows.pop();
  return rows;
}

/** What's wrong with a function, if anything. Its description is in the details drawer, not here (the owner's request). */
function summaryOf(fn: GraphFunction, graph: Graph): string {
  if (!fn.latex.trim()) return "";
  return functionProblem(fn.latex, graph);
}
