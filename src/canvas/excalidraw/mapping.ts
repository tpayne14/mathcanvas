/**
 * Pure translation between Excalidraw elements and document objects.
 * Type-only imports from Excalidraw, so this runs (and is tested) without it.
 */
import type { ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import type { ObjectChange } from "../../doc/actions";
import { deepEqual } from "../../doc/equality";
import { DEFAULT_STYLE } from "../../doc/factories";
import { sizeOfPoints } from "../../doc/geometry";
import type {
  DocObject,
  Equation,
  Geometry,
  Graph,
  ObjectId,
  ObjectPatch,
  ObjectStyle,
  Point,
  WorkspaceDocument,
} from "../../doc/types";
import { fromExcalidrawWidth } from "./strokeWidths";
import { linkInText, webLink } from "../../doc/links";

export type Element = ExcalidrawElement;

const SUPPORTED = new Set(["text", "rectangle", "ellipse", "diamond", "line", "arrow", "freedraw", "image"]);

/** The pictures Excalidraw holds, by file id (its `BinaryFiles`). */
export type CanvasFiles = Readonly<Record<string, { readonly dataURL: string } | undefined>>;

/** Equations, graphs and geometry are Excalidraw "embeddable" elements whose link uses this scheme. */
export const EMBED_SCHEME = "mathcanvas:";

/**
 * What an embedded object carries in `customData`, so a copy pasted on the
 * canvas (which gets a new id) still knows what it is.
 */
export type EmbeddedContent =
  | (Pick<Equation, "type" | "latex" | "fontSize" | "style" | "solving"> & {
      /** The box size the equation was measured at (width is missing on older scenes). */
      readonly builtWidth?: number;
      readonly builtHeight: number;
    })
  | Pick<
      Graph,
      | "type"
      | "functions"
      | "plotPoints"
      | "plotLines"
      | "shadedRegions"
      | "numberLinePieces"
      | "parameters"
      | "viewport"
      | "style"
      | "display"
      | "lineWidth"
      | "textSize"
    >
  | Pick<
      Geometry,
      | "type"
      | "unit"
      | "center"
      | "background"
      | "geoPoints"
      | "figures"
      | "style"
      | "wholeSides"
      | "wholeAngles"
      | "gridSnap"
      | "textSize"
    >;

export function embeddedContent(el: Element): EmbeddedContent | null {
  if (el.type !== "embeddable" || !el.link?.startsWith(EMBED_SCHEME)) return null;
  const content = (el.customData as { mathcanvas?: EmbeddedContent } | undefined)?.mathcanvas;
  return content?.type === "equation" || content?.type === "graph" || content?.type === "geometry" ? content : null;
}

type EquationContent = Extract<EmbeddedContent, { type: "equation" }>;

/**
 * How much an equation's font scales when its box is resized to width × height:
 * by the smaller stretch, so the math always fits inside the box (like a picture
 * kept in proportion), never wider or taller than it.
 */
export function equationScale(content: EquationContent, width: number, height: number): number {
  const sy = content.builtHeight > 0 ? height / content.builtHeight : 1;
  const sx = content.builtWidth && content.builtWidth > 0 ? width / content.builtWidth : sy;
  return Math.min(sx, sy);
}

/** True when an equation's box no longer matches what it was built at (it was resized). */
export function equationBoxStale(el: Element, fontSize: number): boolean {
  const content = embeddedContent(el);
  if (content?.type !== "equation") return false;
  return (
    content.fontSize !== fontSize ||
    Math.abs(el.height - content.builtHeight) > 0.5 ||
    (content.builtWidth !== undefined && Math.abs(el.width - content.builtWidth) > 0.5)
  );
}

export function isSupportedElement(el: Element): boolean {
  return SUPPORTED.has(el.type) || isFrameElement(el) || embeddedContent(el) !== null;
}

/**
 * A frame ("Wrap selection in frame"). Excalidraw's AI "magic frame" (off here,
 * but it can arrive in a paste) is kept as a plain frame.
 */
export function isFrameElement(el: Element): boolean {
  return el.type === "frame" || el.type === "magicframe";
}

/**
 * The frame an element is in, when that frame is on the canvas. Excalidraw
 * can leave the id of a deleted frame behind on what was in it.
 */
function frameIdOf(el: Element, byId: ReadonlyMap<string, Element>): { frameId?: ObjectId } {
  if (!el.frameId || isFrameElement(el)) return {};
  const frame = byId.get(el.frameId);
  return frame && !frame.isDeleted && isFrameElement(frame) ? { frameId: el.frameId } : {};
}

/** Text that lives inside a shape or on an arrow. It belongs to its container, not the outline. */
export function isBoundText(el: Element): el is ExcalidrawTextElement {
  return el.type === "text" && Boolean(el.containerId);
}

export function radiansToDegrees(rad: number): number {
  const deg = (rad * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

export function degreesToRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function boundTextOf(el: Element, byId: ReadonlyMap<string, Element>): ExcalidrawTextElement | undefined {
  const ref = el.boundElements?.find((b) => b.type === "text");
  const text = ref ? byId.get(ref.id) : undefined;
  return text && !text.isDeleted && text.type === "text" ? text : undefined;
}

function styleOf(el: Element): ObjectStyle {
  return {
    stroke: el.strokeColor,
    fill: el.backgroundColor === "transparent" ? null : el.backgroundColor,
    // Shapes, lines and arrows are drawn thicker than their line width, to match the pen.
    strokeWidth: fromExcalidrawWidth(el.type, el.strokeWidth),
  };
}

/**
 * The link an element was given, as the document keeps it: a web or email
 * address, and not one that's just the web address written in its own text
 * (that links anyway, and stops when the text changes).
 */
function linkFrom(el: Element, text = ""): { link?: string } {
  const link = el.link ? webLink(el.link) : null;
  return link && link !== linkInText(text) ? { link } : {};
}

function pointsOf(el: Element & { points: readonly (readonly [number, number])[] }): Point[] {
  return el.points.map(([x, y]) => ({ x, y }));
}

/**
 * What a canvas element means in document terms. Null for things the document
 * can't hold, and for a picture whose file hasn't loaded yet (it's still being read).
 */
export function elementToObject(
  el: Element,
  byId: ReadonlyMap<string, Element>,
  files: CanvasFiles = {},
): DocObject | null {
  const base = {
    id: el.id,
    position: { x: el.x, y: el.y },
    rotation: radiansToDegrees(el.angle),
    label: "",
    style: styleOf(el),
    ...frameIdOf(el, byId),
  };
  switch (el.type) {
    case "text":
      if (el.containerId) return null;
      return {
        ...base,
        type: "text",
        text: el.originalText ?? el.text,
        fontSize: el.fontSize,
        style: { ...base.style, fill: null },
        ...linkFrom(el, el.originalText ?? el.text),
      };
    case "rectangle":
    case "ellipse":
    case "diamond": {
      const text = boundTextOf(el, byId)?.originalText ?? "";
      return {
        ...base,
        type: "shape",
        kind: el.type,
        size: { width: el.width, height: el.height },
        points: [],
        text,
        ...linkFrom(el, text),
      };
    }
    case "line":
    case "arrow": {
      const points = pointsOf(el);
      const text = boundTextOf(el, byId)?.originalText ?? "";
      return {
        ...base,
        type: "shape",
        kind: el.type,
        size: sizeOfPoints(points),
        points,
        text,
        ...linkFrom(el, text),
      };
    }
    case "freedraw": {
      const points = pointsOf(el);
      return { ...base, type: "freehand", size: sizeOfPoints(points), points, ...linkFrom(el) };
    }
    case "image": {
      const src = el.fileId ? files[el.fileId]?.dataURL : undefined;
      if (!src || !(el.width > 0) || !(el.height > 0)) return null;
      // A picture has no outline or fill of its own (its element's are "transparent").
      const size = { width: el.width, height: el.height };
      return { ...base, style: DEFAULT_STYLE, type: "image", size, src, alt: "", ...linkFrom(el) };
    }
    case "frame":
    case "magicframe":
      // Its name (written above it; Excalidraw shows "Frame" when it has none) is its label.
      return {
        ...base,
        rotation: 0,
        style: DEFAULT_STYLE,
        label: el.name ?? "",
        type: "frame",
        size: { width: el.width, height: el.height },
      };
    case "embeddable": {
      const content = embeddedContent(el);
      if (content?.type === "equation") {
        // Resizing an equation on the canvas scales its font to fit the new box,
        // centred in it (where it's drawn while the box is dragged).
        const scale = equationScale(content, el.width, el.height);
        const width = (content.builtWidth ?? el.width) * scale;
        const height = content.builtHeight * scale;
        return {
          ...base,
          position: { x: el.x + (el.width - width) / 2, y: el.y + (el.height - height) / 2 },
          type: "equation",
          style: content.style,
          latex: content.latex,
          fontSize: Math.max(8, Math.round(content.fontSize * scale)),
          ...(content.solving ? { solving: content.solving } : {}),
        };
      }
      if (content?.type === "geometry") {
        return {
          ...base,
          type: "geometry",
          style: content.style,
          size: { width: el.width, height: el.height },
          unit: content.unit,
          center: content.center,
          background: content.background,
          geoPoints: content.geoPoints,
          figures: content.figures,
          ...(content.wholeSides ? { wholeSides: true } : {}),
          ...(content.wholeAngles ? { wholeAngles: true } : {}),
          ...(content.gridSnap === false ? { gridSnap: false } : {}),
          ...(content.textSize ? { textSize: content.textSize } : {}),
        };
      }
      if (content?.type === "graph") {
        return {
          ...base,
          type: "graph",
          style: content.style,
          size: { width: el.width, height: el.height },
          functions: content.functions,
          plotPoints: content.plotPoints,
          ...(content.plotLines ? { plotLines: content.plotLines } : {}),
          ...(content.shadedRegions ? { shadedRegions: content.shadedRegions } : {}),
          ...(content.numberLinePieces ? { numberLinePieces: content.numberLinePieces } : {}),
          parameters: content.parameters,
          viewport: content.viewport,
          ...(content.display ? { display: content.display } : {}),
          ...(content.lineWidth ? { lineWidth: content.lineWidth } : {}),
          ...(content.textSize ? { textSize: content.textSize } : {}),
        };
      }
      return null;
    }
    default:
      return null;
  }
}

/** Canvas coordinates are floats; compare at 1/100 of a unit so rounding noise is not a "change". */
function rounded(value: unknown): unknown {
  if (typeof value === "number") return Math.round(value * 100) / 100;
  if (Array.isArray(value)) return value.map(rounded);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rounded(v)]));
  }
  return value;
}

function rotationsMatch(a: number, b: number): boolean {
  const diff = Math.abs(a - b) % 360;
  return Math.min(diff, 360 - diff) < 0.01;
}

const CANVAS_FIELDS: Record<DocObject["type"], readonly (keyof ObjectPatch)[]> = {
  text: ["position", "rotation", "style", "text", "fontSize"],
  shape: ["position", "rotation", "style", "kind", "size", "points", "text"],
  freehand: ["position", "rotation", "style", "size", "points"],
  equation: ["position", "rotation", "style", "latex", "fontSize"],
  graph: [
    "position",
    "rotation",
    "style",
    "size",
    "functions",
    "plotPoints",
    "plotLines",
    "shadedRegions",
    "numberLinePieces",
    "parameters",
    "viewport",
    "display",
    "lineWidth",
    "textSize",
  ],
  geometry: [
    "position",
    "rotation",
    "style",
    "size",
    "unit",
    "center",
    "background",
    "geoPoints",
    "figures",
    "wholeSides",
    "wholeAngles",
    "gridSnap",
    "textSize",
  ],
  // A picture's description is the document's alone: the canvas never changes it.
  image: ["position", "rotation", "size", "src"],
  // A frame's label is the name written above it, which can be changed on the canvas.
  frame: ["position", "size", "label"],
};

/**
 * The fields the canvas changed, or null if it changed nothing the document
 * stores. The label is never touched (the canvas doesn't know it), except a
 * frame's. Being put in or taken out of a frame is a change to `frameId`.
 */
export function diffObject(current: DocObject, fromCanvas: DocObject): ObjectPatch | null {
  if (current.type !== fromCanvas.type) return null;
  const patch: Record<string, unknown> = {};
  const a = current as unknown as Record<string, unknown>;
  const b = fromCanvas as unknown as Record<string, unknown>;
  for (const key of CANVAS_FIELDS[current.type]) {
    if (key === "rotation") {
      if (!rotationsMatch(current.rotation, fromCanvas.rotation)) patch.rotation = fromCanvas.rotation;
      continue;
    }
    if (!deepEqual(rounded(a[key]), rounded(b[key]))) patch[key] = b[key];
  }
  // Missing means "in no frame", so taking something out of its frame is `null`.
  if (current.type !== "frame" && (current.frameId ?? null) !== (fromCanvas.frameId ?? null)) {
    patch.frameId = fromCanvas.frameId ?? null;
  }
  return Object.keys(patch).length ? (patch as ObjectPatch) : null;
}

export function objectsMatch(current: DocObject, fromCanvas: DocObject): boolean {
  if (current.type !== fromCanvas.type || diffObject(current, fromCanvas) !== null) return false;
  // An equation's steps are shown on the canvas but never changed there.
  if (current.type === "equation" && fromCanvas.type === "equation")
    return deepEqual(current.solving ?? null, fromCanvas.solving ?? null);
  return true;
}

export interface SceneDiff {
  readonly changes: ObjectChange[];
  /** Element types the user made that the document can't store (e.g. "image"). */
  readonly unsupported: string[];
  /** Document objects the canvas never showed: the canvas needs redrawing from the document. */
  readonly missing: ObjectId[];
}

/** Versions of the elements visible at the last sync. Deleted elements are left out. */
export function baselineOf(elements: readonly Element[]): Map<string, number> {
  return new Map(elements.filter((e) => !e.isDeleted).map((e) => [e.id, e.version]));
}

/**
 * Compares the canvas against the document it was last given and reports the
 * user's edits. `baseline` holds the version of each element that was visible
 * at the last sync, so only elements the user actually touched are examined.
 */
export function diffScene(
  elements: readonly Element[],
  doc: WorkspaceDocument,
  baseline: ReadonlyMap<string, number>,
  files: CanvasFiles = {},
): SceneDiff {
  const byId = new Map(elements.map((el) => [el.id, el]));
  const touchedContainers = new Set<string>();
  for (const el of elements) {
    if (el.type === "text" && el.containerId && baseline.get(el.id) !== el.version)
      touchedContainers.add(el.containerId);
  }

  const changes: ObjectChange[] = [];
  const unsupported = new Set<string>();
  const liveIds: ObjectId[] = [];

  for (const el of elements) {
    if (el.isDeleted || isBoundText(el)) continue;
    if (!isSupportedElement(el)) {
      unsupported.add(el.type);
      continue;
    }
    liveIds.push(el.id);
    const existing = doc.objects[el.id];
    const touched = baseline.get(el.id) !== el.version || touchedContainers.has(el.id);
    if (existing && !touched) continue;
    const derived = elementToObject(el, byId, files);
    if (!derived) continue;
    if (!existing) {
      changes.push({ kind: "add", object: derived });
      continue;
    }
    const patch = diffObject(existing, derived);
    if (patch) changes.push({ kind: "update", id: el.id, patch });
  }

  const live = new Set(liveIds);
  const missing: ObjectId[] = [];
  for (const id of doc.order) {
    if (live.has(id)) continue;
    // Only something the canvas was showing can have been deleted on it. An object
    // the canvas never had means the canvas is out of date, not that the student erased it.
    if (baseline.has(id)) changes.push({ kind: "delete", id });
    else missing.push(id);
  }

  const expectedOrder = [...doc.order.filter((id) => live.has(id)), ...liveIds.filter((id) => !doc.objects[id])];
  if (!deepEqual(expectedOrder, liveIds)) changes.push({ kind: "reorder", order: liveIds });

  return { changes, unsupported: [...unsupported], missing };
}

/** Maps Excalidraw's selection (which may include a shape's inner text) to document object ids. */
export function selectedObjectIds(
  selectedElementIds: Readonly<Record<string, boolean>>,
  elements: readonly Element[],
): ObjectId[] {
  const selected = new Set<ObjectId>();
  for (const el of elements) {
    if (!selectedElementIds[el.id] || el.isDeleted) continue;
    if (isBoundText(el) && el.containerId) selected.add(el.containerId);
    else if (isSupportedElement(el)) selected.add(el.id);
  }
  return [...selected];
}

export function sameIds(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((id) => set.has(id));
}
