/**
 * Builds Excalidraw elements from document objects. Uses Excalidraw's own
 * skeleton converter so text is measured and shape labels are bound correctly.
 */
import { convertToExcalidrawElements, FONT_FAMILY, ROUNDNESS } from "@excalidraw/excalidraw";
import type { ExcalidrawElementSkeleton } from "@excalidraw/excalidraw/data/transform";
import type { ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import {
  isBoxKind,
  isLineKind,
  type DocObject,
  type Equation,
  type Frame,
  type Geometry,
  type Graph,
  type Picture,
} from "../../doc/types";
import { workedLatex } from "../../math/solving";
import { measureEquation } from "../../ui/math/equationMarkup";
import {
  degreesToRadians,
  EMBED_SCHEME,
  isFrameElement,
  type CanvasFiles,
  type Element,
  type EmbeddedContent,
} from "./mapping";
import { toExcalidrawWidth } from "./strokeWidths";
import { canLink, linkOf } from "../../doc/links";

/** Readable, non-handwritten font for canvas text (SPEC: dyslexia-friendly defaults). */
export const CANVAS_FONT = FONT_FAMILY.Nunito;

/**
 * Excalidraw-only details the document doesn't model (hand-drawn style, groups,
 * arrow bindings, locks). Carried over from the previous element so undo or an
 * outline edit doesn't wipe them. The frame an element is in is the document's
 * (`frameId`), set in buildElements, never carried over.
 */
const CARRIED = [
  "seed",
  "groupIds",
  "locked",
  "customData",
  "fillStyle",
  "strokeStyle",
  "roughness",
  "opacity",
  "roundness",
  "startBinding",
  "endBinding",
  "startArrowhead",
  "endArrowhead",
  "elbowed",
  "fontFamily",
  "textAlign",
  "verticalAlign",
  "index",
] as const;

function carryFrom(prev: Element | undefined, type: string): Record<string, unknown> {
  if (!prev || prev.type !== type) return {};
  const source = prev as unknown as Record<string, unknown>;
  const carried: Record<string, unknown> = {};
  for (const key of CARRIED) if (key in source) carried[key] = source[key];
  return carried;
}

function randomInt(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

function stamp<T extends Element>(el: T, prev: Element | undefined): T {
  return { ...el, version: (prev?.version ?? 0) + 1, versionNonce: randomInt(), updated: Date.now() };
}

/** Only placement details carry over for embedded objects; their content is rebuilt every time. */
const EMBED_CARRIED = ["seed", "groupIds", "locked", "index", "boundElements"] as const;

/**
 * Equations, graphs and geometry are Excalidraw "embeddable" elements: Excalidraw
 * positions a DOM box for them and `renderEmbeddable` fills it with live MathLive,
 * JSXGraph or SVG content, so the math stays real DOM rather than pixels.
 */
function embeddableElement(obj: Equation | Graph | Geometry, prev: Element | undefined): Element {
  let size: { width: number; height: number };
  let content: EmbeddedContent;
  if (obj.type === "equation") {
    size = measureEquation(workedLatex(obj.latex, obj.solving), obj.fontSize);
    content = {
      type: "equation",
      latex: obj.latex,
      fontSize: obj.fontSize,
      style: obj.style,
      ...(obj.solving ? { solving: obj.solving } : {}),
      builtWidth: size.width,
      builtHeight: size.height,
    };
  } else if (obj.type === "geometry") {
    size = obj.size;
    const { unit, center, background, geoPoints, figures, style, wholeSides, wholeAngles, gridSnap, textSize } = obj;
    content = {
      type: "geometry",
      unit,
      center,
      background,
      geoPoints,
      figures,
      style,
      ...(wholeSides ? { wholeSides } : {}),
      ...(wholeAngles ? { wholeAngles } : {}),
      ...(gridSnap === false ? { gridSnap } : {}),
      ...(textSize ? { textSize } : {}),
    };
  } else {
    size = obj.size;
    const { functions, plotPoints, plotLines, shadedRegions, numberLinePieces } = obj;
    const { parameters, viewport, style, display, lineWidth, textSize } = obj;
    content = {
      type: "graph",
      functions,
      plotPoints,
      ...(plotLines ? { plotLines } : {}),
      ...(shadedRegions ? { shadedRegions } : {}),
      ...(numberLinePieces ? { numberLinePieces } : {}),
      parameters,
      viewport,
      style,
      ...(display ? { display } : {}),
      ...(lineWidth ? { lineWidth } : {}),
      ...(textSize ? { textSize } : {}),
    };
  }
  const carried: Record<string, unknown> = {};
  if (prev?.type === "embeddable") {
    const source = prev as unknown as Record<string, unknown>;
    for (const key of EMBED_CARRIED) if (key in source) carried[key] = source[key];
  }
  const el = {
    id: obj.id,
    type: "embeddable",
    x: obj.position.x,
    y: obj.position.y,
    width: size.width,
    height: size.height,
    angle: degreesToRadians(obj.rotation),
    strokeColor: "transparent",
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 0,
    strokeStyle: "solid",
    roughness: 0,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: null,
    seed: randomInt(),
    version: 1,
    versionNonce: randomInt(),
    index: null,
    isDeleted: false,
    boundElements: null,
    updated: Date.now(),
    link: `${EMBED_SCHEME}${obj.type}`,
    locked: false,
    customData: { mathcanvas: content },
    ...carried,
  };
  return stamp(el as unknown as Element, prev);
}

/**
 * The file id a picture is drawn from: the one its element already uses when
 * Excalidraw holds the same picture under it (as it does for one just pasted),
 * otherwise the picture's own id.
 */
export function pictureFileId(obj: Picture, prev: Element | undefined, files: CanvasFiles): string {
  return prev?.type === "image" && prev.fileId && files[prev.fileId]?.dataURL === obj.src ? prev.fileId : obj.id;
}

/** The kind of picture a data: URL holds, like "image/png". */
export function pictureMimeType(src: string): string {
  return /^data:([^;,]+)/.exec(src)?.[1] ?? "image/png";
}

/** Placement details, and a crop or flip made on the board, carry over to a picture's rebuilt element. */
const PICTURE_CARRIED = ["seed", "groupIds", "locked", "index", "boundElements", "crop", "scale"] as const;

function imageElement(obj: Picture, prev: Element | undefined, files: CanvasFiles): Element {
  const fileId = pictureFileId(obj, prev, files);
  const carried: Record<string, unknown> = {};
  if (prev?.type === "image" && prev.fileId === fileId) {
    const source = prev as unknown as Record<string, unknown>;
    for (const key of PICTURE_CARRIED) if (key in source) carried[key] = source[key];
  }
  const el = {
    id: obj.id,
    type: "image",
    x: obj.position.x,
    y: obj.position.y,
    width: obj.size.width,
    height: obj.size.height,
    angle: degreesToRadians(obj.rotation),
    strokeColor: "transparent",
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 1,
    strokeStyle: "solid",
    roughness: 0,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: null,
    seed: randomInt(),
    version: 1,
    versionNonce: randomInt(),
    index: null,
    isDeleted: false,
    boundElements: null,
    updated: Date.now(),
    link: null,
    locked: false,
    fileId,
    status: "saved",
    scale: [1, 1],
    crop: null,
    ...carried,
  };
  return stamp(el as unknown as Element, prev);
}

function freedrawElement(obj: Extract<DocObject, { type: "freehand" }>, prev: Element | undefined): Element {
  const samePath = prev?.type === "freedraw" && prev.points.length === obj.points.length;
  const el = {
    id: obj.id,
    type: "freedraw",
    x: obj.position.x,
    y: obj.position.y,
    width: obj.size.width,
    height: obj.size.height,
    angle: degreesToRadians(obj.rotation),
    strokeColor: obj.style.stroke,
    backgroundColor: obj.style.fill ?? "transparent",
    fillStyle: "solid",
    strokeWidth: obj.style.strokeWidth,
    strokeStyle: "solid",
    roughness: 0,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: null,
    seed: randomInt(),
    version: 1,
    versionNonce: randomInt(),
    index: null,
    isDeleted: false,
    boundElements: null,
    updated: Date.now(),
    link: null,
    locked: false,
    points: obj.points.map((p) => [p.x, p.y]),
    pressures: samePath ? prev.pressures : [],
    simulatePressure: samePath ? prev.simulatePressure : true,
    lastCommittedPoint: null,
    ...carryFrom(prev, "freedraw"),
  };
  return stamp(el as unknown as Element, prev);
}

function skeletonFor(obj: DocObject, prev: Element | undefined, prevText: ExcalidrawTextElement | undefined) {
  const common = {
    id: obj.id,
    x: obj.position.x,
    y: obj.position.y,
    angle: degreesToRadians(obj.rotation),
    strokeColor: obj.style.stroke,
    backgroundColor: obj.style.fill ?? "transparent",
    strokeWidth: obj.style.strokeWidth,
    roughness: 0,
  };
  const label = (text: string) =>
    text
      ? {
          text,
          fontFamily: prevText?.fontFamily ?? CANVAS_FONT,
          ...(prevText ? { fontSize: prevText.fontSize } : {}),
        }
      : undefined;

  if (obj.type === "text") {
    return {
      ...common,
      type: "text",
      text: obj.text,
      fontSize: obj.fontSize,
      // Measure with the font the element will actually use.
      fontFamily: prev?.type === "text" ? prev.fontFamily : CANVAS_FONT,
    };
  }
  if (obj.type === "shape" && isBoxKind(obj.kind)) {
    return {
      ...common,
      // As thick as the pen draws at the same line width.
      strokeWidth: toExcalidrawWidth(obj.kind, obj.style.strokeWidth),
      type: obj.kind,
      width: obj.size.width,
      height: obj.size.height,
      fillStyle: "solid",
      roundness: obj.kind === "rectangle" ? { type: ROUNDNESS.ADAPTIVE_RADIUS } : null,
      label: label(obj.text),
    };
  }
  if (obj.type === "shape" && isLineKind(obj.kind)) {
    return {
      ...common,
      strokeWidth: toExcalidrawWidth(obj.kind, obj.style.strokeWidth),
      type: obj.kind,
      width: obj.size.width,
      height: obj.size.height,
      points: obj.points.map((p) => [p.x, p.y]),
      ...(obj.kind === "arrow" ? { endArrowhead: "arrow", startArrowhead: null } : {}),
      label: label(obj.text),
    };
  }
  return null;
}

/** Placement details carry over to a frame's rebuilt element; its look is Excalidraw's own and never changes. */
const FRAME_CARRIED = ["seed", "groupIds", "locked", "index", "boundElements", "customData"] as const;

/** A frame: a named box drawn by Excalidraw. Its name, written above it, is the object's label. */
function frameElement(obj: Frame, prev: Element | undefined): Element {
  const carried: Record<string, unknown> = {};
  if (prev && isFrameElement(prev)) {
    const source = prev as unknown as Record<string, unknown>;
    for (const key of FRAME_CARRIED) if (key in source) carried[key] = source[key];
  }
  const el = {
    id: obj.id,
    type: "frame",
    x: obj.position.x,
    y: obj.position.y,
    width: obj.size.width,
    height: obj.size.height,
    angle: 0,
    strokeColor: "#bbb",
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 2,
    strokeStyle: "solid",
    roughness: 0,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: null,
    seed: randomInt(),
    version: 1,
    versionNonce: randomInt(),
    index: null,
    isDeleted: false,
    boundElements: null,
    updated: Date.now(),
    link: null,
    locked: false,
    // Excalidraw writes "Frame" above a frame with no name.
    name: obj.label.trim() ? obj.label : null,
    ...carried,
  };
  return stamp(el as unknown as Element, prev);
}

/**
 * The element (plus its bound label text, if any) that draws `obj`.
 * `prev` is the element currently or last drawn for the same object.
 * Each is put in the frame the document says the object is in, so what's in a
 * frame moves with it, is cut off at its edges, and stays in it after a reload.
 * Text, shapes, drawings and pictures get the document's link (see links.ts):
 * Excalidraw draws its link icon beside one and opens the link from it.
 */
export function buildElements(
  obj: DocObject,
  prev: Element | undefined,
  prevText: ExcalidrawTextElement | undefined,
  files: CanvasFiles = {},
): Element[] {
  const frameId = obj.type === "frame" ? null : (obj.frameId ?? null);
  const link = canLink(obj) ? { link: linkOf(obj) } : {};
  return elementsFor(obj, prev, prevText, files).map(
    (el) => ({ ...el, frameId, ...(el.id === obj.id ? link : {}) }) as Element,
  );
}

function elementsFor(
  obj: DocObject,
  prev: Element | undefined,
  prevText: ExcalidrawTextElement | undefined,
  files: CanvasFiles,
): Element[] {
  if (obj.type === "frame") return [frameElement(obj, prev)];
  if (obj.type === "freehand") return [freedrawElement(obj, prev)];
  if (obj.type === "image") return [imageElement(obj, prev, files)];
  if (obj.type === "equation" || obj.type === "graph" || obj.type === "geometry") return [embeddableElement(obj, prev)];

  const skeleton = skeletonFor(obj, prev, prevText);
  if (!skeleton) return [];
  const converted = convertToExcalidrawElements([skeleton as unknown as ExcalidrawElementSkeleton], {
    regenerateIds: false,
  });
  const main = converted.find((e) => e.id === obj.id);
  if (!main) return [];
  const generatedText = converted.find((e) => e.type === "text" && e.containerId === obj.id) as
    ExcalidrawTextElement | undefined;

  const carried = carryFrom(prev, main.type);
  // Keep arrows that were bound to this shape; replace only the label entry.
  const otherBindings = (prev?.boundElements ?? []).filter((b) => b.type !== "text");
  let text: Element | undefined;
  let boundElements = otherBindings.length ? [...otherBindings] : null;
  if (generatedText) {
    const textId = prevText?.id ?? `${obj.id}-label`;
    text = stamp({ ...generatedText, id: textId, ...carryFrom(prevText, "text") } as Element, prevText);
    boundElements = [...otherBindings, { type: "text", id: textId }];
  }
  const element = stamp({ ...main, ...carried, boundElements } as Element, prev);
  return text ? [element, text] : [element];
}
