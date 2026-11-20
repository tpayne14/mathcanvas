import { describe, expect, it } from "vitest";
import {
  exportedElements,
  mathElements,
  pictureFileIdFor,
  withMathAsPictures,
  type OverlappingFrame,
} from "./exportScene";
import { EMBED_SCHEME, type Element } from "./mapping";

/** A minimal stand-in for an Excalidraw element; only fields these helpers read matter. */
function el(fields: Record<string, unknown>): Element {
  return {
    x: 0,
    y: 0,
    width: 100,
    height: 50,
    angle: 0,
    isDeleted: false,
    frameId: null,
    groupIds: [],
    link: null,
    customData: undefined,
    ...fields,
  } as unknown as Element;
}

const graph = (id: string, fields: Record<string, unknown> = {}) =>
  el({
    id,
    type: "embeddable",
    link: `${EMBED_SCHEME}graph`,
    customData: { mathcanvas: { type: "graph", functions: [], plotPoints: [], parameters: [] } },
    ...fields,
  });
const equation = (id: string) =>
  el({
    id,
    type: "embeddable",
    link: `${EMBED_SCHEME}equation`,
    customData: { mathcanvas: { type: "equation", latex: "x", fontSize: 32, builtHeight: 40 } },
  });

const noOverlap: OverlappingFrame = () => [];
const ids = (elements: readonly Element[]) => elements.map((e) => e.id);

describe("exportedElements", () => {
  const rect = el({ id: "r", type: "rectangle", boundElements: [{ type: "text", id: "t" }] });
  const label = el({ id: "t", type: "text", containerId: "r" });
  const g = graph("g");
  const gone = el({ id: "x", type: "rectangle", isDeleted: true });

  it("copies the whole board when nothing is selected, without deleted elements", () => {
    const { elements, exportingFrame } = exportedElements([rect, label, g, gone], {}, noOverlap);
    expect(ids(elements)).toEqual(["r", "t", "g"]);
    expect(exportingFrame).toBeNull();
  });

  it("copies the selection, with the text inside a selected shape", () => {
    expect(ids(exportedElements([rect, label, g], { r: true }, noOverlap).elements)).toEqual(["r", "t"]);
    expect(ids(exportedElements([rect, label, g], { g: true }, noOverlap).elements)).toEqual(["g"]);
  });

  it("copies a frame selected on its own as the frame, with what overlaps it", () => {
    const frame = el({ id: "f", type: "frame" });
    const inside = el({ id: "in", type: "rectangle", frameId: "f" });
    const elsewhere = el({ id: "other", type: "rectangle", frameId: "f2" });
    const overlapping: OverlappingFrame = (all) => all.filter((e) => e.id !== "far");
    const far = el({ id: "far", type: "rectangle" });
    const { elements, exportingFrame } = exportedElements([frame, inside, elsewhere, g, far], { f: true }, overlapping);
    expect(exportingFrame?.id).toBe("f");
    expect(ids(elements)).toEqual(["f", "in", "g"]);
  });

  it("brings a frame's contents along when it's selected with other things", () => {
    const frame = el({ id: "f", type: "frame" });
    const inside = el({ id: "in", type: "rectangle", frameId: "f" });
    const { elements } = exportedElements([inside, frame, g], { f: true, g: true }, noOverlap);
    expect(ids(elements)).toEqual(["in", "f", "g"]);
  });
});

describe("withMathAsPictures", () => {
  it("swaps equations and graphs that have pictures for images in the same place", () => {
    const g = graph("g", { x: 10, y: 20, width: 400, height: 300, angle: 0.5, groupIds: ["group"], frameId: "f" });
    const e = equation("e");
    const rect = el({ id: "r", type: "rectangle" });
    const pictures = new Map([
      ["g", "data:image/svg+xml;base64,AAA"],
      ["r", "data:image/svg+xml;base64,BBB"],
    ]);
    const { elements, files } = withMathAsPictures([rect, g, e], {}, pictures, 1234);

    // Only the graph had a picture; the rectangle isn't math, and the equation is left as it was.
    expect(elements[0]).toBe(rect);
    expect(elements[2]).toBe(e);
    const image = elements[1] as Element & { fileId: string; status: string; scale: number[]; crop: null };
    expect(image).toMatchObject({
      id: "g",
      type: "image",
      x: 10,
      y: 20,
      width: 400,
      height: 300,
      angle: 0.5,
      groupIds: ["group"],
      frameId: "f",
      fileId: pictureFileIdFor("g"),
      status: "saved",
      scale: [1, 1],
      crop: null,
      link: null,
    });
    expect(Object.keys(files)).toEqual([pictureFileIdFor("g")]);
    expect(files[pictureFileIdFor("g")]).toEqual({
      id: pictureFileIdFor("g"),
      dataURL: "data:image/svg+xml;base64,AAA",
      mimeType: "image/svg+xml",
      created: 1234,
    });
  });

  it("keeps the board's own pictures", () => {
    const photo = { id: "p", dataURL: "data:image/png;base64,P", mimeType: "image/png", created: 1 };
    const { files } = withMathAsPictures([graph("g")], { p: photo } as never, new Map([["g", "data:x"]]));
    expect(Object.keys(files).sort()).toEqual(["g-picture", "p"]);
  });
});

describe("mathElements", () => {
  it("finds the equations and graphs, not other embeds", () => {
    const web = el({ id: "w", type: "embeddable", link: "https://example.com" });
    expect(ids(mathElements([graph("g"), equation("e"), web, el({ id: "r", type: "rectangle" })]))).toEqual(["g", "e"]);
  });
});
