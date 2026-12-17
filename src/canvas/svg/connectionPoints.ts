import { checkLink, effectiveLinks, portKey, portLabel } from "../../doc/connections";
import { displayName } from "../../doc/naming";
import {
  objectOf,
  type GraphLabelSide,
  type Link,
  type ObjectId,
  type Point,
  type Port,
  type WorkspaceDocument,
} from "../../doc/types";
import { linkedFunctions } from "../../doc/linkedFunctions";
import { placedBox, rotatePoint, rotationCenter } from "./drawing";
import { placeLabels, LABEL_GAP, type Box } from "./labelPlaces";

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
  /** For a function: the side of the graph its label sits on. */
  readonly side?: GraphLabelSide;
}

/** One function's label beside a graph ("Show equations"): typeset, draggable, and an attachment point if it has a port. */
export interface FunctionLabel {
  readonly graph: ObjectId;
  /** The function's id: the graph's own, or a linked equation's or system's (`equation:…`). */
  readonly fn: string;
  readonly latex: string;
  /** Its output port, for the graph's own functions; linked ones are shown and moved but have none. */
  readonly port?: Port;
  readonly side: GraphLabelSide;
  /** The place on the board. */
  readonly at: Point;
  /** How far along its side it is, in the graph's own frame, in board units. */
  readonly along: number;
}

/** The graph's box in its own (unrotated) frame, which the labels' places are measured in. */
const frameOf = (box: ReturnType<typeof placedBox>): Box => box;

/** The graph's own frame, for snapping a label (null if `id` isn't a graph). */
export function graphFrame(doc: WorkspaceDocument, id: ObjectId): Box | null {
  const obj = objectOf(doc, id);
  return obj?.type === "graph" ? frameOf(placedBox(obj)) : null;
}

/** A board point in the graph's own (unrotated) frame, to snap a dragged label. */
export function toGraphFrame(doc: WorkspaceDocument, id: ObjectId, p: Point): Point {
  const obj = objectOf(doc, id);
  if (!obj) return p;
  return rotatePoint(
    p,
    { x: obj.position.x + rotationCenter(obj).x, y: obj.position.y + rotationCenter(obj).y },
    -obj.rotation,
  );
}

/**
 * Every function's label of a graph, placed: the stored places, else the default column on the right, stacked so
 * none lands on another. The graph's own functions come first, then the linked equations' and systems'.
 */
export function labelsOf(doc: WorkspaceDocument, id: ObjectId): FunctionLabel[] {
  const obj = objectOf(doc, id);
  if (obj?.type !== "graph" || obj.display === "numberLine") return [];
  const own = obj.functions.map((fn, index) => ({ fn: fn.id, latex: fn.latex, index, own: true }));
  const linked = linkedFunctions(doc, obj).map((fn, k) => ({
    fn: fn.id,
    latex: fn.latex,
    index: obj.functions.length + k,
    own: false,
  }));
  const shown = [...own, ...linked].filter((f) => f.latex.trim());
  const box = frameOf(placedBox(obj));
  const placed = placeLabels(
    box,
    shown.map((f) => ({ id: f.fn, place: obj.labelPlaces?.[f.fn] ?? null, index: f.index })),
  );
  return shown.map((f, i) => ({
    graph: id,
    fn: f.fn,
    latex: f.latex,
    ...(f.own ? { port: { object: id, function: f.fn } } : {}),
    side: placed[i]!.side,
    at: at(obj, placed[i]!.at.x, placed[i]!.at.y),
    along: placed[i]!.along,
  }));
}

/** The distance between the rows of the "Show equations" column, and how far it sits from the graph. */
export const ROW_PITCH = 56;
export const ROW_GAP = LABEL_GAP;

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
      for (const label of labelsOf(doc, id)) {
        if (!label.port) continue;
        points.push({
          port: label.port,
          at: label.at,
          name: `${portLabel(doc, label.port)}, output: ${label.latex}`,
          text: label.latex,
          side: label.side,
        });
      }
    }
    return points;
  }
  if (obj.type === "table") {
    const columns = obj.cells[0]?.length ?? 0;
    // Across, each variable is a row and its point is at the left edge, level with it.
    const across = obj.layout === "across";
    const step = columns ? (across ? box.maxY - box.minY : box.maxX - box.minX) / columns : 0;
    const points: ConnectionPoint[] = [];
    for (let c = 1; c < columns; c++) {
      points.push({
        port: { object: id, column: c },
        at: across ? at(obj, box.minX, box.minY + (c + 0.5) * step) : at(obj, box.minX + (c + 0.5) * step, box.minY),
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
