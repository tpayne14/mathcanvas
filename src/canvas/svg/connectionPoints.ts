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
import { layoutOf } from "../../doc/gridMath";
import { linkedFunctions } from "../../doc/linkedFunctions";
import { placedBox, rotatePoint, rotationCenter } from "./drawing";
import { placeLabels, LABEL_GAP, type Box } from "./labelPlaces";

/**
 * Where the attachment points of a board are (Track N, step N2) and which ones a start may join. Pure: the board
 * draws each as a real button at `at` (board units), and a tap on one then another makes the `connect` command.
 *
 * - an equation has one output, on its right edge;
 * - a graph has one input, on its top-left corner, for equations and table columns; a mat of tiles has one, in the
 *   same place, for an equation;
 * - each function of a graph has an output in a column of rows beside the graph (the "Show equations" view);
 * - each row of a block of grid math has an output, on the block's right edge, level with the row (Track P);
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
  /** Which way is out of its object (a unit vector): the small dot sits on the edge and its hit area just outside. */
  readonly out: Point;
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
  /** Where its box starts, against the graph's edge (board units). */
  readonly at: Point;
  /** Its connection point: on the outer side of the box, so it is never between the label and the graph (T18). */
  readonly portAt: Point;
  /** How far along its side it is, in the graph's own frame, in board units. */
  readonly along: number;
}

/**
 * What the board has measured of the labels: the board's zoom, and each label's size on screen (they stay the same
 * size at any zoom). The connection point of a label sits just past its box, so it needs both. Set by the board;
 * until a label is measured, a guess from its writing stands in.
 */
const metrics = { zoom: 1, extent: new Map<string, { w: number; h: number }>() };
export const setLabelZoom = (zoom: number) => {
  metrics.zoom = zoom > 0 ? zoom : 1;
};
/** Records a label's size in screen pixels; true if it changed. */
export function setLabelExtent(graph: ObjectId, fn: string, w: number, h: number): boolean {
  const key = `${graph}:${fn}`;
  const was = metrics.extent.get(key);
  if (was && was.w === w && was.h === h) return false;
  metrics.extent.set(key, { w, h });
  return true;
}
/** The space between a label's box and its connection point's dot, and the dot's radius (screen pixels). */
export const PORT_GAP_PX = 4;
export const PORT_RADIUS_PX = 5;
const sizeOf = (graph: ObjectId, fn: string, latex: string) =>
  metrics.extent.get(`${graph}:${fn}`) ?? { w: Math.max(44, 16 + latex.length * 9), h: 44 };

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
  return shown.map((f, i) => {
    const p = placed[i]!;
    const size = sizeOf(id, f.fn, f.latex);
    // The point is past the box, along the side's outward direction (in the graph's own frame, then turned with it).
    const reach =
      ((p.side === "left" || p.side === "right" ? size.w : size.h) + PORT_GAP_PX + PORT_RADIUS_PX) / metrics.zoom;
    const out = OUTWARD[p.side];
    return {
      graph: id,
      fn: f.fn,
      latex: f.latex,
      ...(f.own ? { port: { object: id, function: f.fn } } : {}),
      side: p.side,
      at: at(obj, p.at.x, p.at.y),
      portAt: at(obj, p.at.x + out.x * reach, p.at.y + out.y * reach),
      along: p.along,
    };
  });
}

const OUTWARD: Record<GraphLabelSide, Point> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

/** The distance between the rows of the "Show equations" column, and how far it sits from the graph. */
export const ROW_PITCH = 56;
export const ROW_GAP = LABEL_GAP;

/** A direction turned with the object. */
const turned = (obj: Parameters<typeof placedBox>[0], x: number, y: number): Point => {
  const r = (obj.rotation * Math.PI) / 180;
  const c = (n: number) => Math.round(n * 1000) / 1000;
  return { x: c(x * Math.cos(r) - y * Math.sin(r)), y: c(x * Math.sin(r) + y * Math.cos(r)) };
};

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
        out: turned(obj, 1, 0),
        name:
          obj.type === "system" ? `Output of ${displayName(obj)}, all its functions` : `Output of ${displayName(obj)}`,
      },
    ];
  }
  if (obj.type === "graph") {
    if (obj.display === "numberLine") return [];
    const points: ConnectionPoint[] = [
      {
        port: { object: id },
        at: at(obj, box.minX, box.minY),
        out: turned(obj, -0.707, -0.707),
        name: `${displayName(obj)}, input`,
      },
    ];
    if (rows) {
      for (const label of labelsOf(doc, id)) {
        if (!label.port) continue;
        points.push({
          port: label.port,
          at: label.portAt,
          name: `${portLabel(doc, label.port)}, output: ${label.latex}`,
          text: label.latex,
          side: label.side,
          out: turned(obj, OUTWARD[label.side].x, OUTWARD[label.side].y),
        });
      }
    }
    return points;
  }
  if (obj.type === "gridMath") {
    const layout = layoutOf(obj);
    return layout.rows.map((row, i) => ({
      port: { object: id, function: obj.gridRows[i]!.id },
      at: { x: obj.position.x + layout.width, y: obj.position.y + row.y + row.height / 2 },
      out: { x: 1, y: 0 },
      name: `Output of ${portLabel(doc, { object: id, function: obj.gridRows[i]!.id })}`,
    }));
  }
  if (obj.type === "tiles") {
    // A mat of tiles has one input, on its top-left corner, for the equation it shows and follows.
    return [
      {
        port: { object: id },
        at: at(obj, box.minX, box.minY),
        out: turned(obj, -0.707, -0.707),
        name: `${displayName(obj)}, input`,
      },
    ];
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
        out: across ? turned(obj, -1, 0) : turned(obj, 0, -1),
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
    return type === "equation" || type === "system" || type === "gridMath" || p.function !== undefined;
  };
  return outOnly(a) || !outOnly(b) ? first.reason : second.reason;
}

/** The ports that already have a link, to mark them on the board. */
export function linkedPortKeys(doc: WorkspaceDocument): Set<string> {
  return new Set(effectiveLinks(doc).flatMap((l) => [portKey(l.from), portKey(l.to)]));
}
