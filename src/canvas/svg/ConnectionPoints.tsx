import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { announce } from "../../a11y/announcer";
import { describeLink, portKey, portLabel } from "../../doc/connections";
import type { GraphLabelPlace, Link, ObjectId, Point, Port, WorkspaceDocument } from "../../doc/types";
import { EquationView } from "../../ui/math/EquationView";
import { speakLatex } from "../../math/speech";
import { useSettings } from "../../settings/settings";
import { portAt, wirePath, wiresOf } from "./wires";
import { clearLive, queueLive, useLiveDoc, useLiveDrag } from "./liveDrag";
import { useBigKeyboard } from "../../ui/math/bigKeyboard";
import { clearLabelFocus, setLabelFocus, startConnecting, stopConnecting, useConnectMode } from "../../ui/connectMode";
import {
  allPoints,
  graphFrame,
  labelsOf,
  linkBetween,
  linkedPortKeys,
  offeredFrom,
  pointsOf,
  refusalBetween,
  setLabelExtent,
  toGraphFrame,
  type FunctionLabel,
} from "./connectionPoints";
import { nextSide, nudgeAlong, placeOf, snapLabel } from "./labelPlaces";

/**
 * The attachment points as real buttons in the board's HTML layer (Track N, step N2). They show on a selected
 * object, on a graph whose functions are listed, and, while a connection is being made, on the whole board: a ring
 * and a "+" mark the ones the first end may join, so it is never told by color alone. Tap one, then another.
 * Escape, or a press anywhere else, cancels.
 */
/** Joins two ends if the rules let them: the words to say, and whether the connection was made. */
function connectEnds(
  doc: WorkspaceDocument,
  a: Port,
  b: Port,
  onConnect?: (link: Link) => { ok: boolean; message: string },
): { made: boolean; message: string } {
  const link = linkBetween(doc, a, b);
  if (!link) return { made: false, message: refusalBetween(doc, a, b) || "Those two can't be connected." };
  const result = onConnect?.(link) ?? { ok: false, message: "" };
  return { made: result.ok, message: result.ok ? `Connected. ${describeLink(doc, link)}.` : result.message };
}

/** The wires themselves, drawn behind every object on the board (they take no pointer); the points and letters stay above. */
export function WireLines({ doc: baseDoc }: { doc: WorkspaceDocument }) {
  // From the document and what a drag in progress shows of it, so the wires follow a move as it happens (T38).
  const doc = useLiveDoc(baseDoc);
  const showWires = useSettings((s) => s.showWires);
  const wires = showWires ? wiresOf(doc) : [];
  if (!wires.length) return null;
  return (
    <svg className="mc-wires" aria-hidden="true">
      {wires.map((w) => (
        <path key={w.tag} className="mc-wire" data-wire={w.tag} d={w.d} />
      ))}
    </svg>
  );
}

/** A function's label beside a graph: typeset, dragged to any side (it snaps on release) or moved by the arrow keys. */
function FunctionLabelView({
  baseDoc,
  label,
  onMove,
}: {
  /** The saved document, which a live place is worked out from (the label itself is drawn from the live one). */
  baseDoc: WorkspaceDocument;
  label: FunctionLabel;
  onMove?(graph: ObjectId, fn: string, place: GraphLabelPlace | null): void;
}) {
  // While dragged it is drawn where it would snap (T21): the live place is in the shared drag state.
  const [dragging, setDragging] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLButtonElement>(null);

  // Its connection point sits past its box, so the box's size (the same at any zoom) is told to the board.
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    const tell = () => {
      if (setLabelExtent(label.graph, label.fn, el.offsetWidth, el.offsetHeight))
        useLiveDrag.setState((s) => ({ measured: s.measured + 1 }));
    };
    tell();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(tell);
    observer.observe(el);
    return () => observer.disconnect();
  }, [label.graph, label.fn]);
  const spoken = speakLatex(label.latex) || label.latex;
  const helpId = `fn-label-help-${label.graph}-${label.fn}`.replace(/[^A-Za-z0-9_-]/g, "-");
  const frame = graphFrame(baseDoc, label.graph);
  const current = () => (frame ? placeOf(frame, label) : null);

  /** A pointer's place on the board: the layer's own origin and scale. */
  const boardPoint = (event: { clientX: number; clientY: number }): Point => {
    const layer = root.current?.closest(".mc-connect-points");
    const rect = layer?.getBoundingClientRect();
    const zoom = Number(layer && getComputedStyle(layer).getPropertyValue("--mc-zoom")) || 1;
    return { x: (event.clientX - (rect?.left ?? 0)) / zoom, y: (event.clientY - (rect?.top ?? 0)) / zoom };
  };
  const start = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  const keys = (event: React.KeyboardEvent) => {
    const place = current();
    if (!place || !onMove) return;
    const back = event.key === "ArrowUp" || event.key === "ArrowLeft";
    const forward = event.key === "ArrowDown" || event.key === "ArrowRight";
    if (back || forward) {
      event.preventDefault();
      event.stopPropagation();
      onMove(label.graph, label.fn, nudgeAlong(place, back ? -1 : 1, event.shiftKey ? 0.2 : 0.05));
    } else if (event.key.toLowerCase() === "m" && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      event.stopPropagation();
      onMove(label.graph, label.fn, { side: nextSide(place.side), t: place.t });
    }
  };

  const at = label.at;
  return (
    <div
      ref={root}
      className="mc-function-label"
      data-side={label.side}
      data-dragging={dragging ? "" : undefined}
      data-function-label={label.fn}
      style={{ left: at.x, top: at.y }}
    >
      <button
        ref={body}
        type="button"
        className="mc-function-label-body"
        aria-describedby={helpId}
        onFocus={() => setLabelFocus({ graph: label.graph, fn: label.fn })}
        onBlur={clearLabelFocus}
        onKeyDown={keys}
        onPointerDown={(event) => {
          if (event.button !== 0 || !onMove) return;
          event.currentTarget.setPointerCapture?.(event.pointerId);
          start.current = { x: event.clientX, y: event.clientY, moved: false };
          setLabelFocus({ graph: label.graph, fn: label.fn });
        }}
        onPointerMove={(event) => {
          const s = start.current;
          if (!s) return;
          if (!s.moved && Math.hypot(event.clientX - s.x, event.clientY - s.y) < 6) return;
          s.moved = true;
          setDragging(true);
          if (!frame) return;
          const place = snapLabel(toGraphFrame(baseDoc, label.graph, boardPoint(event)), frame);
          queueLive({ base: baseDoc, label: { graph: label.graph, fn: label.fn, place } });
        }}
        onPointerUp={(event) => {
          const s = start.current;
          start.current = null;
          setDragging(false);
          if (!s?.moved || !frame) {
            clearLive();
            return;
          }
          const place = snapLabel(toGraphFrame(baseDoc, label.graph, boardPoint(event)), frame);
          onMove?.(label.graph, label.fn, place);
          // One command for the whole drag; the live place goes when the new document arrives (and now, if none).
          clearLive();
        }}
        onPointerCancel={() => {
          start.current = null;
          setDragging(false);
          clearLive();
        }}
      >
        <EquationView latex={label.latex} fontSize={18} spoken={spoken} />
      </button>
      <span id={helpId} className="sr-only">
        {`Label on the ${label.side} of the graph. Arrow keys move it along the side, M moves it to the next side.`}
      </span>
    </div>
  );
}

export function ConnectionPoints({
  doc: baseDoc,
  selection,
  editing,
  onConnect,
  onDisconnectPoint,
  onMoveLabel,
}: {
  doc: WorkspaceDocument;
  selection: readonly ObjectId[];
  /** The object being edited in place: its own controls sit where its points would, so it shows none. */
  editing?: ObjectId | null;
  onConnect?(link: Link): { ok: boolean; message: string };
  /** Every connection at this point is removed (one undo step each); the words to say. */
  onDisconnectPoint?(port: Port): string;
  /** A function label was dragged or moved by key: its new place (a command is made). */
  onMoveLabel?(graph: ObjectId, fn: string, place: GraphLabelPlace | null): void;
}) {
  // Drawn from the document as a move, a resize or a label being dragged leaves it, so points, wires and labels
  // follow in real time (T20, T38); the saved document is only written once, on drop.
  const doc = useLiveDoc(baseDoc);
  const liveWire = useLiveDrag((s) => s.wire);
  const { from, equations } = useConnectMode();
  // The big keyboard lifts the bottom bar over the board: the points (not in use while typing) step aside for it.
  const typing = useBigKeyboard((s) => s.height > 0);
  const showWires = useSettings((s) => s.showWires);
  const showLetters = useSettings((s) => s.showWireLetters);

  const latest = useRef({ doc, onConnect, disconnect: onDisconnectPoint });
  useEffect(() => {
    latest.current = { doc, onConnect, disconnect: onDisconnectPoint };
  });

  // Escape cancels the connection being made; a press elsewhere cancels it too, or, from a connected point,
  // removes that connection.
  useEffect(() => {
    if (!from) return;
    const cancel = (pressedBoard = false) => {
      stopConnecting();
      // A press on empty board after a connected point removes its connection (the owner's request); Escape cancels.
      if (pressedBoard && latest.current.disconnect && linkedPortKeys(latest.current.doc).has(portKey(from))) {
        announce(latest.current.disconnect(from));
      } else announce("Connection cancelled.");
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancel();
    };
    const press = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest(".mc-connect-point")) cancel(true);
    };
    window.addEventListener("keydown", key);
    window.addEventListener("pointerdown", press, true);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointerdown", press, true);
    };
  }, [from]);

  // Dragging from one point to another makes the same connection as tapping them in turn.
  const drag = useRef<{ port: Port; x: number; y: number; moved: boolean } | null>(null);
  useEffect(() => {
    // Read in the capture phase: the board's own pointer handling must not hide the press from this.
    const down = (event: PointerEvent) => {
      const key =
        event.target instanceof Element ? event.target.closest<HTMLElement>("[data-port]")?.dataset.port : null;
      const port = key ? allPoints(latest.current.doc, () => true).find((p) => portKey(p.port) === key)?.port : null;
      drag.current = port && event.button === 0 ? { port, x: event.clientX, y: event.clientY, moved: false } : null;
    };
    /** The pointer on the board (this layer's origin and scale), or the point it would join if it is over one. */
    const wireEnd = (event: PointerEvent, from: Port): Point => {
      const layer = document.querySelector(".mc-connect-points");
      const rect = layer?.getBoundingClientRect();
      const zoom = Number(layer && getComputedStyle(layer).getPropertyValue("--mc-zoom")) || 1;
      const key = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-port]")
        ?.dataset.port;
      const over = key ? allPoints(latest.current.doc, () => true).find((p) => portKey(p.port) === key) : undefined;
      if (over && linkBetween(latest.current.doc, from, over.port)) return over.at;
      return { x: (event.clientX - (rect?.left ?? 0)) / zoom, y: (event.clientY - (rect?.top ?? 0)) / zoom };
    };
    const move = (event: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      if (!d.moved) {
        if (Math.hypot(event.clientX - d.x, event.clientY - d.y) < 8) return;
        d.moved = true;
        startConnecting(d.port);
        announce(`Connecting from ${portLabel(latest.current.doc, d.port)}. Drop it on another point.`);
      }
      // The wire follows the pointer in real time (T7): drawn from the start point, never written to the document.
      queueLive({ wire: { from: d.port, to: wireEnd(event, d.port) } });
    };
    const up = (event: PointerEvent) => {
      const d = drag.current;
      drag.current = null;
      if (!d?.moved) return;
      clearLive();
      const { doc: now, onConnect: connect, disconnect } = latest.current;
      const key = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-port]")
        ?.dataset.port;
      const target = key ? allPoints(now, () => true).find((p) => portKey(p.port) === key)?.port : undefined;
      stopConnecting();
      if (event.type === "pointercancel") {
        announce("Connection cancelled.");
        return;
      }
      if (!target || portKey(target) === portKey(d.port)) {
        // Dropping the end of a connected point on empty board takes the connection away.
        if (!target && disconnect && linkedPortKeys(now).has(portKey(d.port))) announce(disconnect(d.port));
        else announce("Connection cancelled.");
        return;
      }
      announce(connectEnds(now, d.port, target, connect).message);
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, []);

  // A start whose object is gone is dropped.
  useEffect(() => {
    if (from && !doc.objects[from.object]) stopConnecting();
  }, [doc, from]);

  const wires = showWires ? wiresOf(doc) : [];
  const liveWireFrom = liveWire ? portAt(doc, liveWire.from) : null;
  const visible = (id: ObjectId) => id !== editing;
  if (!onConnect && !wires.length && !equations.length) return null;
  const points =
    !onConnect || (typing && !from)
      ? []
      : from
        ? allPoints(doc, () => true).filter((p) => visible(p.port.object))
        : doc.order.filter(visible).flatMap((id) =>
            pointsOf(doc, id, equations.includes(id)).filter(
              // A graph's function rows show their points; a block of grid math shows its rows' only when selected.
              (p) => selection.includes(id) || (p.port.function !== undefined && doc.objects[id]?.type !== "gridMath"),
            ),
          );
  const labels = doc.order.filter((id) => visible(id) && equations.includes(id)).flatMap((id) => labelsOf(doc, id));
  if (!points.length && !wires.length && !labels.length && !liveWire) return null;
  const offered = from ? new Set(offeredFrom(doc, from).map(portKey)) : new Set<string>();
  const joined = linkedPortKeys(doc);

  const press = (port: Port) => {
    if (!from) {
      startConnecting(port);
      announce(`Connecting from ${portLabel(doc, port)}. Choose where to connect it, or press Escape to cancel.`);
      return;
    }
    if (portKey(from) === portKey(port)) {
      stopConnecting();
      announce("Connection cancelled.");
      return;
    }
    const out = connectEnds(doc, from, port, onConnect);
    if (out.made) stopConnecting();
    announce(out.message);
  };

  return (
    <div className="mc-connect-points" role="group" aria-label="Connection points">
      {liveWire && liveWireFrom ? (
        <svg className="mc-wires mc-wire-live" aria-hidden="true">
          <path className="mc-wire" data-testid="live-wire" d={wirePath(liveWireFrom, liveWire.to)} />
        </svg>
      ) : null}
      {(showLetters ? wires : []).flatMap((w) =>
        [w.from, w.to].map((p, i) => (
          <div key={`${w.tag}${i}`} className="mc-wire-tag" aria-hidden="true" style={{ left: p.x, top: p.y }}>
            <span>{w.tag}</span>
          </div>
        )),
      )}
      {points.map((p) => {
        const key = portKey(p.port);
        const isStart = from !== null && portKey(from) === key;
        const state = isStart ? "start" : from ? (offered.has(key) ? "offered" : "refused") : undefined;
        const name = isStart
          ? `${p.name}, connecting from here`
          : state === "offered"
            ? `${p.name}, connect here`
            : joined.has(key)
              ? `${p.name}, connected`
              : p.name;
        return (
          <div
            key={key}
            className="mc-connect-point"
            data-state={state}
            data-joined={joined.has(key) ? "" : undefined}
            style={{ left: p.at.x, top: p.at.y, "--out-x": p.out.x, "--out-y": p.out.y } as React.CSSProperties}
          >
            <button
              type="button"
              data-port={key}
              aria-label={name}
              aria-pressed={from ? isStart : undefined}
              onClick={() => press(p.port)}
            >
              <span aria-hidden="true" className="mc-connect-mark">
                {state === "offered" ? "+" : isStart ? "●" : ""}
              </span>
            </button>
          </div>
        );
      })}
      {labels.map((label) => (
        <FunctionLabelView key={`${label.graph}:${label.fn}`} baseDoc={baseDoc} label={label} onMove={onMoveLabel} />
      ))}
    </div>
  );
}
