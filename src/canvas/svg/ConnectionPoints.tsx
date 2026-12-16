import { useEffect, useRef } from "react";
import { announce } from "../../a11y/announcer";
import { describeLink, portKey, portLabel } from "../../doc/connections";
import type { Link, ObjectId, Port, WorkspaceDocument } from "../../doc/types";
import { useSettings } from "../../settings/settings";
import { wiresOf } from "./wires";
import { startConnecting, stopConnecting, useConnectMode } from "../../ui/connectMode";
import { allPoints, linkBetween, linkedPortKeys, offeredFrom, pointsOf, refusalBetween } from "./connectionPoints";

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
export function WireLines({ doc }: { doc: WorkspaceDocument }) {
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

export function ConnectionPoints({
  doc,
  selection,
  editing,
  onConnect,
  onDisconnectPoint,
}: {
  doc: WorkspaceDocument;
  selection: readonly ObjectId[];
  /** The object being edited in place: its own controls sit where its points would, so it shows none. */
  editing?: ObjectId | null;
  onConnect?(link: Link): { ok: boolean; message: string };
  /** Every connection at this point is removed (one undo step each); the words to say. */
  onDisconnectPoint?(port: Port): string;
}) {
  const { from, equations } = useConnectMode();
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
    const move = (event: PointerEvent) => {
      const d = drag.current;
      if (!d || d.moved || Math.hypot(event.clientX - d.x, event.clientY - d.y) < 8) return;
      d.moved = true;
      startConnecting(d.port);
      announce(`Connecting from ${portLabel(latest.current.doc, d.port)}. Drop it on another point.`);
    };
    const up = (event: PointerEvent) => {
      const d = drag.current;
      drag.current = null;
      if (!d?.moved) return;
      const { doc: now, onConnect: connect, disconnect } = latest.current;
      const key = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-port]")
        ?.dataset.port;
      const target = key ? allPoints(now, () => true).find((p) => portKey(p.port) === key)?.port : undefined;
      stopConnecting();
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
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, []);

  // A start whose object is gone is dropped.
  useEffect(() => {
    if (from && !doc.objects[from.object]) stopConnecting();
  }, [doc, from]);

  const wires = showWires ? wiresOf(doc) : [];
  if (!onConnect && !wires.length) return null;
  const visible = (id: ObjectId) => id !== editing;
  const points = !onConnect
    ? []
    : from
      ? allPoints(doc, () => true).filter((p) => visible(p.port.object))
      : doc.order
          .filter(visible)
          .flatMap((id) =>
            pointsOf(doc, id, equations.includes(id)).filter(
              (p) => selection.includes(id) || p.port.function !== undefined,
            ),
          );
  if (!points.length && !wires.length) return null;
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
            style={{ left: p.at.x, top: p.at.y }}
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
            {p.text ? (
              <span className="mc-connect-text" aria-hidden="true">
                {p.text}
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
