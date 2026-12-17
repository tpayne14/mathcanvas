import { checkLink, effectiveLinks, portKey, portLabel } from "../../doc/connections";
import { displayName } from "../../doc/naming";
import { objectOf, type Link, type ObjectId, type Point, type Port, type WorkspaceDocument } from "../../doc/types";
import { placedBox, rotatePoint, rotationCenter } from "./drawing";

/**
 * Where the attachment points of a board are (Track N, step N2) and which ones a start may join. Pure: the board
 * draws each as a real button at `at` (board units), and a tap on one then another makes the `connect` command.
 *
 * - an equation has one output, on its right edge;
 * - a graph has one input, on its top-left corner, for equations and table columns;
 * - each function of a graph has an output in a column of rows beside the graph (the "Show equations" view);
 * - each table column after the first has one, at the top of the column: an input from a function, an output to
 *   a graph.
 */
export interface ConnectionPoint {
  readonly port: Port;
  /** Its place on the board. */
  readonly at: Point;
  /** What a screen reader says: "Output of Equation 1", "Graph 1, input", "Table 1, column y". */
  readonly name: string;
  /** For a function: the function's writing, said beside its point. */
  readonly text?: string;
}

/** The distance between the rows of the "Show equations" column, and how far it sits from the graph. */
export const ROW_PITCH = 56;
export const ROW_GAP = 28;

const at = (obj: Parameters<typeof placedBox>[0], x: number, y: number): Point =>
  rotatePoint(
    { x, y },
    { x: obj.position.x + rotationCenter(obj).x, y: obj.position.y + rotationCenter(obj).y },
    obj.rotation,
  );

/** Every attachment point of one object (with its function rows when `rows` says so). */
export function pointsOf(doc: WorkspaceDocument, id: ObjectId, rows: boolean): ConnectionPoint[] {
  const obj = objectOf(doc, id);
  if (!obj) return [];
  const box = placedBox(obj);
  if (obj.type === "equation" || obj.type === "system") {
    // A system has one port that carries all its functions.
    return [
      {
        port: { object: id },
        at: at(obj, box.maxX, (box.minY + box.maxY) / 2),
        name:
          obj.type === "system" ? `Output of ${displayName(obj)}, all its functions` : `Output of ${displayName(obj)}`,
      },
    ];
  }
  if (obj.type === "graph") {
    if (obj.display === "numberLine") return [];
    const points: ConnectionPoint[] = [
      { port: { object: id }, at: at(obj, box.minX, box.minY), name: `${displayName(obj)}, input` },
    ];
    if (rows) {
      obj.functions.forEach((fn, i) => {
        if (!fn.latex.trim()) return;
        points.push({
          port: { object: id, function: fn.id },
          at: at(obj, box.maxX + ROW_GAP, box.minY + ROW_PITCH / 2 + i * ROW_PITCH),
          name: `${portLabel(doc, { object: id, function: fn.id })}, output: ${fn.latex}`,
          text: fn.latex,
        });
      });
    }
    return points;
  }
  if (obj.type === "table") {
    const columns = obj.cells[0]?.length ?? 0;
    const w = columns ? (box.maxX - box.minX) / columns : 0;
    const points: ConnectionPoint[] = [];
    for (let c = 1; c < columns; c++) {
      points.push({
        port: { object: id, column: c },
        at: at(obj, box.minX + (c + 0.5) * w, box.minY),
        name: portLabel(doc, { object: id, column: c }),
      });
    }
    return points;
  }
  return [];
}

/** The link joining two ports, whichever way round is allowed (a column and a graph, a function and a column). */
export function linkBetween(doc: WorkspaceDocument, a: Port, b: Port): Link | null {
  for (const link of [
    { from: a, to: b },
    { from: b, to: a },
  ])
    if (checkLink(doc, link).ok) return link;
  return null;
}

/** Whether `a` and `b` are the same port. */
export const samePortKey = (a: Port, b: Port) => portKey(a) === portKey(b);

/** Every attachment point on the board, function rows included, in reading order of their objects. */
export function allPoints(doc: WorkspaceDocument, rowsFor: (id: ObjectId) => boolean): ConnectionPoint[] {
  return doc.order.flatMap((id) => pointsOf(doc, id, rowsFor(id)));
}

/** The ports a start may join: each is the other end of an allowed link. */
export function offeredFrom(doc: WorkspaceDocument, start: Port): Port[] {
  return allPoints(doc, () => true)
    .map((p) => p.port)
    .filter((p) => !samePortKey(p, start) && linkBetween(doc, start, p) !== null);
}

/** Why two ports can't be joined, in words: the reason the rules give for the first order that names one. */
export function refusalBetween(doc: WorkspaceDocument, a: Port, b: Port): string {
  const first = checkLink(doc, { from: a, to: b });
  const second = checkLink(doc, { from: b, to: a });
  if (first.ok || second.ok) return "";
  // An equation's end only goes out and a graph's only comes in; say the reason for the order that reads naturally.
  const outOnly = (p: Port) => {
    const type = objectOf(doc, p.object)?.type;
    return type === "equation" || type === "system" || p.function !== undefined;
  };
  return outOnly(a) || !outOnly(b) ? first.reason : second.reason;
}

/** The ports that already have a link, to mark them on the board. */
export function linkedPortKeys(doc: WorkspaceDocument): Set<string> {
  return new Set(effectiveLinks(doc).flatMap((l) => [portKey(l.from), portKey(l.to)]));
}
