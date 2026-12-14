import { useEffect } from "react";
import { announce } from "../../a11y/announcer";
import { describeLink, portKey, portLabel } from "../../doc/connections";
import type { Link, ObjectId, Port, WorkspaceDocument } from "../../doc/types";
import { startConnecting, stopConnecting, useConnectMode } from "../../ui/connectMode";
import { allPoints, linkBetween, linkedPortKeys, offeredFrom, pointsOf, refusalBetween } from "./connectionPoints";

/**
 * The attachment points as real buttons in the board's HTML layer (Track N, step N2). They show on a selected
 * object, on a graph whose functions are listed, and, while a connection is being made, on the whole board: a ring
 * and a "+" mark the ones the first end may join, so it is never told by color alone. Tap one, then another.
 * Escape, or a press anywhere else, cancels.
 */
export function ConnectionPoints({
  doc,
  selection,
  editing,
  onConnect,
}: {
  doc: WorkspaceDocument;
  selection: readonly ObjectId[];
  /** The object being edited in place: its own controls sit where its points would, so it shows none. */
  editing?: ObjectId | null;
  onConnect?(link: Link): { ok: boolean; message: string };
}) {
  const { from, equations } = useConnectMode();

  // Escape or a press elsewhere cancels the connection being made.
  useEffect(() => {
    if (!from) return;
    const cancel = () => {
      stopConnecting();
      announce("Connection cancelled.");
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancel();
    };
    const press = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest(".mc-connect-point")) cancel();
    };
    window.addEventListener("keydown", key);
    window.addEventListener("pointerdown", press, true);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointerdown", press, true);
    };
  }, [from]);

  // A start whose object is gone is dropped.
  useEffect(() => {
    if (from && !doc.objects[from.object]) stopConnecting();
  }, [doc, from]);

  if (!onConnect) return null;
  const visible = (id: ObjectId) => id !== editing;
  const points = from
    ? allPoints(doc, () => true).filter((p) => visible(p.port.object))
    : doc.order
        .filter(visible)
        .flatMap((id) =>
          pointsOf(doc, id, equations.includes(id)).filter(
            (p) => selection.includes(id) || p.port.function !== undefined,
          ),
        );
  if (!points.length) return null;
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
    const link = linkBetween(doc, from, port);
    if (!link) {
      announce(refusalBetween(doc, from, port) || "Those two can't be connected.");
      return;
    }
    const result = onConnect(link);
    stopConnecting();
    announce(result.ok ? `Connected. ${describeLink(doc, link)}.` : result.message);
  };

  return (
    <div className="mc-connect-points" role="group" aria-label="Connection points">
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
