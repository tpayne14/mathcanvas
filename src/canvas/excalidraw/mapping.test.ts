import { describe, expect, it } from "vitest";
import {
  createEquation,
  createFrame,
  createFreehand,
  createGeometry,
  createShape,
  createText,
  nextFigureStyle,
} from "../../doc/factories";
import { addPolygon } from "../../math/geoEdits";
import type { DocObject, WorkspaceDocument } from "../../doc/types";
import {
  baselineOf as baselineOfLive,
  diffObject,
  diffScene,
  elementToObject,
  objectsMatch,
  selectedObjectIds,
  type Element,
} from "./mapping";
import { toExcalidrawWidth } from "./strokeWidths";

let nextVersion = 1;

/**
 * A minimal stand-in for an Excalidraw element; only fields the mapping reads matter.
 * Its line is medium (2): a shape's or line's drawn as thick as the pen's (see strokeWidths).
 */
function el(fields: Record<string, unknown>): Element {
  return {
    x: 0,
    y: 0,
    width: 100,
    height: 50,
    angle: 0,
    strokeColor: "#1e1e1e",
    backgroundColor: "transparent",
    strokeWidth: toExcalidrawWidth(String(fields.type), 2),
    isDeleted: false,
    boundElements: null,
    version: nextVersion++,
    ...fields,
  } as unknown as Element;
}

function docOf(...objects: DocObject[]): WorkspaceDocument {
  return {
    schemaVersion: 1,
    objects: Object.fromEntries(objects.map((o) => [o.id, o])),
    order: objects.map((o) => o.id),
  };
}

function baselineOf(elements: Element[]): Map<string, number> {
  return new Map(elements.map((e) => [e.id, e.version]));
}

describe("elementToObject", () => {
  it("reads a link given on the board, but not the web address written in text, or any other kind of link", () => {
    const byId = new Map<string, Element>();
    const linked = (fields: Record<string, unknown>) => elementToObject(el({ id: "e", ...fields }), byId)?.link;
    expect(linked({ type: "rectangle", link: "https://example.com/" })).toBe("https://example.com/");
    expect(linked({ type: "freedraw", points: [[0, 0]], link: "example.com" })).toBe("https://example.com/");
    // Text links to the address written in it anyway: that's not kept as a link of its own.
    expect(linked({ type: "text", text: "see www.desmos.com", link: "https://www.desmos.com/" })).toBeUndefined();
    expect(linked({ type: "text", text: "see www.desmos.com", link: "https://example.com/" })).toBe(
      "https://example.com/",
    );
    expect(linked({ type: "rectangle", link: "javascript:alert(1)" })).toBeUndefined();
  });

  it("reads a shape's, line's or arrow's line width as the board's, not as Excalidraw draws it", () => {
    const byId = new Map<string, Element>();
    const thick = (type: string, strokeWidth: number) =>
      elementToObject(
        el({
          id: type,
          type,
          strokeWidth,
          points: [
            [0, 0],
            [10, 10],
          ],
        }),
        byId,
      )?.style.strokeWidth;
    expect(thick("rectangle", 24)).toBe(4);
    expect(thick("ellipse", 2.5)).toBe(1);
    expect(thick("arrow", 8)).toBe(2);
    // A pen stroke's is as it is.
    expect(thick("freedraw", 4)).toBe(4);
  });

  it("reads a rectangle with its inner text and fill", () => {
    const label = el({ id: "t", type: "text", text: "Are\na", originalText: "Area", containerId: "r", fontSize: 20 });
    const rect = el({
      id: "r",
      type: "rectangle",
      x: 5,
      y: 6,
      backgroundColor: "#a5d8ff",
      angle: Math.PI / 2,
      boundElements: [{ type: "text", id: "t" }],
    });
    const byId = new Map([
      ["r", rect],
      ["t", label],
    ]);
    expect(elementToObject(rect, byId)).toEqual({
      id: "r",
      type: "shape",
      kind: "rectangle",
      position: { x: 5, y: 6 },
      rotation: 90,
      label: "",
      style: { stroke: "#1e1e1e", fill: "#a5d8ff", strokeWidth: 2 },
      size: { width: 100, height: 50 },
      points: [],
      text: "Area",
    });
    expect(elementToObject(label, byId)).toBeNull();
  });

  it("reads arrows and freehand paths as points", () => {
    const arrow = el({
      id: "a",
      type: "arrow",
      points: [
        [0, 0],
        [30, -40],
      ],
    });
    expect(elementToObject(arrow, new Map())).toMatchObject({
      kind: "arrow",
      points: [
        { x: 0, y: 0 },
        { x: 30, y: -40 },
      ],
      size: { width: 30, height: 40 },
    });
    const pen = el({
      id: "f",
      type: "freedraw",
      points: [
        [0, 0],
        [5, 5],
        [10, 0],
      ],
    });
    expect(elementToObject(pen, new Map())).toMatchObject({ type: "freehand", size: { width: 10, height: 5 } });
  });

  it("returns null for element types the document can't hold", () => {
    expect(elementToObject(el({ id: "f", type: "iframe" }), new Map())).toBeNull();
  });

  it("reads a picture once its file has loaded, and not before", () => {
    const picture = el({ id: "i", type: "image", fileId: "file1", width: 120, height: 80 });
    expect(elementToObject(picture, new Map())).toBeNull();
    const files = { file1: { dataURL: "data:image/png;base64,AAAA" } };
    expect(elementToObject(picture, new Map(), files)).toMatchObject({
      type: "image",
      size: { width: 120, height: 80 },
      src: "data:image/png;base64,AAAA",
      alt: "",
    });
  });
});

describe("diffObject", () => {
  const rect = createShape({
    id: "r",
    kind: "rectangle",
    position: { x: 10, y: 10 },
    size: { width: 100, height: 50 },
  });

  it("ignores float noise and the label", () => {
    expect(diffObject(rect, { ...rect, label: "other", position: { x: 10.0001, y: 9.9999 } })).toBeNull();
  });

  it("treats 0 and 360 degrees as the same rotation", () => {
    expect(diffObject(rect, { ...rect, rotation: 359.999 })).toBeNull();
  });

  it("reports only the fields that changed", () => {
    expect(diffObject(rect, { ...rect, position: { x: 50, y: 10 } })).toEqual({ position: { x: 50, y: 10 } });
  });
});

describe("diffScene", () => {
  const text = createText({ id: "t1", text: "x = 2", position: { x: 0, y: 0 } });
  const rect = createShape({
    id: "r1",
    kind: "rectangle",
    position: { x: 10, y: 10 },
    size: { width: 100, height: 50 },
  });

  function canvasFor(): Element[] {
    return [
      el({ id: "t1", type: "text", text: "x = 2", originalText: "x = 2", fontSize: 28 }),
      el({ id: "r1", type: "rectangle", x: 10, y: 10, width: 100, height: 50 }),
    ];
  }

  it("reports nothing when the canvas matches the document", () => {
    const elements = canvasFor();
    expect(diffScene(elements, docOf(text, rect), baselineOf(elements)).changes).toEqual([]);
  });

  it("reports a moved element as an update", () => {
    const elements = canvasFor();
    const baseline = baselineOf(elements);
    elements[1] = { ...elements[1]!, x: 40, version: 999 } as Element;
    expect(diffScene(elements, docOf(text, rect), baseline).changes).toEqual([
      { kind: "update", id: "r1", patch: { position: { x: 40, y: 10 } } },
    ]);
  });

  it("does not re-examine elements whose version is unchanged", () => {
    const elements = canvasFor();
    // The canvas differs from the document, but the user never touched it (e.g. the
    // canvas normalised it), so it is not reported.
    elements[1] = { ...elements[1]!, x: 40 } as Element;
    expect(diffScene(elements, docOf(text, rect), baselineOf(elements)).changes).toEqual([]);
  });

  it("reports new and deleted elements", () => {
    const elements = canvasFor();
    const baseline = baselineOf(elements);
    elements[0] = { ...elements[0]!, isDeleted: true, version: 999 } as Element;
    elements.push(
      el({
        id: "f1",
        type: "freedraw",
        points: [
          [0, 0],
          [10, 10],
        ],
      }),
    );
    const { changes } = diffScene(elements, docOf(text, rect), baseline);
    expect(changes).toEqual([
      { kind: "add", object: expect.objectContaining({ id: "f1", type: "freehand" }) },
      { kind: "delete", id: "t1" },
    ]);
  });

  it("reports text typed into a shape as a change to the shape", () => {
    const elements = canvasFor();
    const baseline = baselineOf(elements);
    elements[1] = { ...elements[1]!, boundElements: [{ type: "text", id: "b1" }] } as Element;
    elements.push(el({ id: "b1", type: "text", text: "Area", originalText: "Area", containerId: "r1" }));
    expect(diffScene(elements, docOf(text, rect), baseline).changes).toEqual([
      { kind: "update", id: "r1", patch: { text: "Area" } },
    ]);
  });

  it("never reports a delete for an object the canvas never showed", () => {
    // e.g. the canvas reloaded its own empty scene after the document was drawn.
    const elements = [canvasFor()[1]!];
    const result = diffScene(elements, docOf(text, rect), baselineOf(elements));
    expect(result.changes).toEqual([]);
    expect(result.missing).toEqual(["t1"]);
  });

  it("ignores deleted elements when building the baseline", () => {
    const elements = canvasFor();
    const gone = { ...elements[0]!, isDeleted: true } as Element;
    expect(baselineOfLive([gone, elements[1]!]).has("t1")).toBe(false);
  });

  it("reports a change in stacking order", () => {
    const elements = canvasFor().reverse();
    expect(diffScene(elements, docOf(text, rect), baselineOf(elements)).changes).toEqual([
      { kind: "reorder", order: ["r1", "t1"] },
    ]);
  });

  it("lists unsupported element types instead of adding them", () => {
    const elements = [...canvasFor(), el({ id: "fr", type: "iframe" })];
    const result = diffScene(elements, docOf(text, rect), baselineOf(canvasFor()));
    expect(result.unsupported).toEqual(["iframe"]);
    expect(result.changes).toEqual([]);
  });

  it("adds a pasted picture once its file is there, and waits quietly until then", () => {
    const picture = el({ id: "img", type: "image", fileId: "f1" });
    const elements = [...canvasFor(), picture];
    const waiting = diffScene(elements, docOf(text, rect), baselineOf(canvasFor()));
    expect(waiting).toMatchObject({ changes: [], unsupported: [] });
    const files = { f1: { dataURL: "data:image/jpeg;base64,/9j/" } };
    const ready = diffScene(elements, docOf(text, rect), baselineOf(canvasFor()), files);
    expect(ready.changes).toEqual([{ kind: "add", object: expect.objectContaining({ type: "image", id: "img" }) }]);
  });

  it("keeps freehand drawings stable when nothing changed", () => {
    const pen = createFreehand({
      id: "p",
      position: { x: 0, y: 0 },
      points: [
        { x: 0, y: 0 },
        { x: 3, y: 4 },
      ],
    });
    const elements = [
      el({
        id: "p",
        type: "freedraw",
        points: [
          [0, 0],
          [3, 4],
        ],
        version: 5,
      }),
    ];
    expect(diffScene(elements, docOf(pen), new Map([["p", 4]])).changes).toEqual([]);
  });
});

describe("selectedObjectIds", () => {
  it("maps a selected inner text to its shape and skips deleted elements", () => {
    const elements = [
      el({ id: "r", type: "rectangle" }),
      el({ id: "t", type: "text", containerId: "r" }),
      el({ id: "gone", type: "ellipse", isDeleted: true }),
      el({ id: "e", type: "ellipse" }),
    ];
    expect(selectedObjectIds({ t: true, gone: true, e: true }, elements)).toEqual(["r", "e"]);
  });
});

describe("frames", () => {
  const rect = createShape({
    id: "r1",
    kind: "rectangle",
    position: { x: 10, y: 10 },
    size: { width: 100, height: 50 },
  });
  const oval = createShape({ id: "o1", kind: "ellipse", position: { x: 200, y: 10 }, size: { width: 80, height: 80 } });
  const frame = createFrame({
    id: "fr",
    position: { x: -6, y: -6 },
    size: { width: 302, height: 112 },
    label: "Frame 1",
  });

  const rectEl = (fields: Record<string, unknown> = {}) =>
    el({ id: "r1", type: "rectangle", x: 10, y: 10, width: 100, height: 50, frameId: null, ...fields });
  const ovalEl = (fields: Record<string, unknown> = {}) =>
    el({ id: "o1", type: "ellipse", x: 200, y: 10, width: 80, height: 80, frameId: null, ...fields });
  const frameEl = (fields: Record<string, unknown> = {}) =>
    el({ id: "fr", type: "frame", x: -6, y: -6, width: 302, height: 112, name: "Frame 1", frameId: null, ...fields });

  it("reads a frame, its name as its label", () => {
    expect(elementToObject(frameEl(), new Map())).toEqual(frame);
    // Excalidraw shows "Frame" for a frame with no name: the document names it itself.
    expect(elementToObject(frameEl({ name: null }), new Map())).toMatchObject({ type: "frame", label: "" });
    // An AI "magic frame" (from a paste) is kept as a plain frame.
    expect(elementToObject(frameEl({ type: "magicframe" }), new Map())).toMatchObject({ type: "frame" });
  });

  it("reads which frame something is in, only while that frame is on the canvas", () => {
    const live = frameEl();
    expect(elementToObject(rectEl({ frameId: "fr" }), new Map([["fr", live]]))).toMatchObject({ frameId: "fr" });
    // Excalidraw can leave a deleted frame's id behind on what was in it.
    const gone = frameEl({ isDeleted: true });
    expect(elementToObject(rectEl({ frameId: "fr" }), new Map([["fr", gone]]))).not.toHaveProperty("frameId");
    expect(elementToObject(rectEl({ frameId: "nowhere" }), new Map())).not.toHaveProperty("frameId");
  });

  it("reports wrapping in a frame as the frame added and its contents put in it", () => {
    const before = [rectEl(), ovalEl()];
    const baseline = baselineOf(before);
    // "Wrap selection in frame": a new frame on top, and each element's frameId set.
    const after = [
      rectEl({ frameId: "fr", version: 900 }),
      ovalEl({ frameId: "fr", version: 901 }),
      frameEl({ name: null }),
    ];
    const { changes, unsupported } = diffScene(after, docOf(rect, oval), baseline);
    expect(unsupported).toEqual([]);
    expect(changes).toEqual([
      { kind: "update", id: "r1", patch: { frameId: "fr" } },
      { kind: "update", id: "o1", patch: { frameId: "fr" } },
      { kind: "add", object: { ...frame, label: "" } },
    ]);
  });

  it("reports something taken out of a frame as frameId null", () => {
    const doc = docOf({ ...rect, frameId: "fr" }, { ...oval, frameId: "fr" }, frame);
    const before = [rectEl({ frameId: "fr" }), ovalEl({ frameId: "fr" }), frameEl()];
    const baseline = baselineOf(before);
    const after = [rectEl({ frameId: null, version: 900 }), before[1]!, before[2]!];
    expect(diffScene(after, doc, baseline).changes).toEqual([{ kind: "update", id: "r1", patch: { frameId: null } }]);
  });

  it("reports a frame moved with what's in it, and renamed", () => {
    const doc = docOf({ ...rect, frameId: "fr" }, oval, frame);
    const before = [rectEl({ frameId: "fr" }), ovalEl(), frameEl()];
    const baseline = baselineOf(before);
    const after = [
      rectEl({ frameId: "fr", x: 60, version: 900 }),
      before[1]!,
      frameEl({ x: 44, name: "Work", version: 901 }),
    ];
    expect(diffScene(after, doc, baseline).changes).toEqual([
      { kind: "update", id: "r1", patch: { position: { x: 60, y: 10 } } },
      { kind: "update", id: "fr", patch: { position: { x: 44, y: -6 }, label: "Work" } },
    ]);
  });

  it("reports a deleted frame, and what was in it let go", () => {
    const doc = docOf({ ...rect, frameId: "fr" }, oval, frame);
    const before = [rectEl({ frameId: "fr" }), ovalEl(), frameEl()];
    const baseline = baselineOf(before);
    const after = [rectEl({ frameId: null, version: 900 }), before[1]!, frameEl({ isDeleted: true, version: 901 })];
    expect(diffScene(after, doc, baseline).changes).toEqual([
      { kind: "update", id: "r1", patch: { frameId: null } },
      { kind: "delete", id: "fr" },
    ]);
  });

  it("compares frames by place, size and name, and other objects by their frame too", () => {
    expect(diffObject(frame, { ...frame, label: "Work" })).toEqual({ label: "Work" });
    expect(diffObject({ ...rect, frameId: "fr" }, rect)).toEqual({ frameId: null });
    expect(diffObject(rect, { ...rect, frameId: "fr" })).toEqual({ frameId: "fr" });
    expect(diffObject({ ...rect, frameId: "fr" }, { ...rect, frameId: "fr" })).toBeNull();
  });

  it("selects frames like any other object", () => {
    expect(selectedObjectIds({ fr: true }, [rectEl(), frameEl()])).toEqual(["fr"]);
  });
});

describe("equations solved step by step", () => {
  it("carries an equation's steps in a copy, and redraws when they change", () => {
    const eq = {
      ...createEquation({ latex: "2x+3=7", position: { x: 0, y: 0 } }),
      solving: { variable: "x", steps: [{ id: "a", latex: "2x=4" }] },
    };
    const element = el({
      id: eq.id,
      type: "embeddable",
      link: "mathcanvas:equation",
      customData: {
        mathcanvas: {
          type: "equation",
          latex: eq.latex,
          fontSize: eq.fontSize,
          style: eq.style,
          solving: eq.solving,
          builtWidth: 100,
          builtHeight: 50,
        },
      },
    });
    const copy = elementToObject(element, new Map(), {});
    expect(copy).toMatchObject({ type: "equation", solving: eq.solving });
    expect(objectsMatch({ ...eq, position: copy!.position }, copy!)).toBe(true);
    // A step taken back (by undo) changes nothing the canvas edits, but the canvas must redraw it.
    const { solving: _, ...unsolved } = eq;
    expect(objectsMatch({ ...unsolved, position: copy!.position }, copy!)).toBe(false);
  });
});

describe("geometry on the board", () => {
  const base = createGeometry({ position: { x: 40, y: 60 }, id: "geo" });
  let n = 0;
  const { content } = addPolygon(
    base,
    [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 3 },
    ],
    nextFigureStyle(0),
    () => `p${n++}`,
  );
  const geo = { ...base, ...content };
  const element = (fields: Record<string, unknown> = {}) =>
    el({
      id: geo.id,
      type: "embeddable",
      x: 40,
      y: 60,
      width: geo.size.width,
      height: geo.size.height,
      link: "mathcanvas:geometry",
      customData: {
        mathcanvas: {
          type: "geometry",
          unit: geo.unit,
          center: geo.center,
          background: geo.background,
          geoPoints: geo.geoPoints,
          figures: geo.figures,
          style: geo.style,
        },
      },
      ...fields,
    });

  it("reads a geometry back from its element, as a copy pasted on the board would be", () => {
    const read = elementToObject(element(), new Map(), {});
    expect(read).toEqual({ ...geo, label: "" });
    expect(objectsMatch(geo, read!)).toBe(true);
  });

  it("keeps a geometry's text size on the board", () => {
    const big = { ...geo, textSize: 24 };
    const drawn = element({
      customData: {
        mathcanvas: {
          type: "geometry",
          unit: geo.unit,
          center: geo.center,
          background: geo.background,
          geoPoints: geo.geoPoints,
          figures: geo.figures,
          style: geo.style,
          textSize: 24,
        },
      },
    });
    const read = elementToObject(drawn, new Map(), {})!;
    expect(read).toMatchObject({ type: "geometry", textSize: 24 });
    expect(diffObject(big, read)).toBeNull();
  });

  it("reports a geometry moved or resized on the board, keeping its shapes", () => {
    const read = elementToObject(element({ x: 100, width: 600 }), new Map(), {})!;
    expect(diffObject(geo, read)).toEqual({ position: { x: 100, y: 60 }, size: { width: 600, height: 360 } });
  });

  it("selects a geometry like any other object", () => {
    expect(selectedObjectIds({ geo: true }, [element()])).toEqual(["geo"]);
  });
});
