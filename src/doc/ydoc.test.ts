/** The Y.Doc bridge (docs/yjs-plan.md, section 2; step 1 of section 9). */
import fc from "fast-check";
import { generateNKeysBetween } from "fractional-indexing";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  createEquation,
  createFrame,
  createFreehand,
  createGeometry,
  createGraph,
  createPicture,
  createShape,
  createText,
} from "./factories";
import type { DocObject, WorkspaceDocument } from "./types";
import { DocumentFormatError, validateDocument } from "./validate";
import {
  compareOrder,
  fromYDoc,
  GEO_CONTENT_KEY,
  LOAD_ORIGIN,
  objectsOf,
  SHAPE_CONTENT_KEY,
  toYDoc,
  Z_KEY,
} from "./ydoc";
import { documentOf, sampleDocument, validDocument } from "../test/documents";

const RUNS = Number(import.meta.env.FUZZ_RUNS ?? 150);

/** Compared after a save and load, as the fuzz test does (which turns -0 into 0). */
const json = (doc: WorkspaceDocument) => JSON.parse(JSON.stringify(doc)) as unknown;

/** The Y.Doc's state sent through an encoded update into a fresh Y.Doc, as storage and the network will. */
function throughUpdate(ydoc: Y.Doc): Y.Doc {
  const copy = new Y.Doc();
  Y.applyUpdate(copy, Y.encodeStateAsUpdate(ydoc));
  return copy;
}

/** Reads back, failing the test if any object is left out. */
function readAll(ydoc: Y.Doc): WorkspaceDocument {
  return fromYDoc(ydoc, (id, error) => {
    throw new Error(`${id} was left out: ${error.message}`);
  });
}

function objectMap(ydoc: Y.Doc, id: string): Y.Map<unknown> {
  return objectsOf(ydoc).get(id) as Y.Map<unknown>;
}

describe("toYDoc and fromYDoc", () => {
  it("round-trips the sample document", () => {
    const doc = validateDocument(sampleDocument());
    expect(readAll(toYDoc(doc))).toEqual(doc);
    expect(readAll(throughUpdate(toYDoc(doc)))).toEqual(doc);
  });

  it("round-trips any valid document, in memory and through an encoded update", () => {
    fc.assert(
      fc.property(validDocument(), (doc) => {
        const ydoc = toYDoc(doc);
        const direct = readAll(ydoc);
        const decoded = readAll(throughUpdate(ydoc));
        expect(json(direct)).toEqual(json(doc));
        expect(json(decoded)).toEqual(json(doc));
        // Yjs keeps -0 too, so they're equal before a JSON round trip as well.
        expect(direct).toEqual(doc);
        expect(decoded).toEqual(doc);
      }),
      { numRuns: RUNS },
    );
  });

  it("stores the shape of the plan: meta, one Y.Map per object, fields as keys, geoContent and z", () => {
    const doc = validateDocument(sampleDocument());
    const ydoc = toYDoc(doc);
    expect(ydoc.getMap("meta").get("schemaVersion")).toBe(1);
    expect([...objectsOf(ydoc).keys()].sort()).toEqual([...doc.order].sort());
    const text = objectMap(ydoc, "t");
    expect(text).toBeInstanceOf(Y.Map);
    expect(text.get("position")).toEqual({ x: 10, y: 20 });
    expect(text.get("link")).toBe("https://example.com/");
    expect(typeof text.get(Z_KEY)).toBe("string");
    // An equation without steps has no `solving` key, rather than an undefined one.
    expect(objectMap(ydoc, "e").has("solving")).toBe(false);
    const geo = objectMap(ydoc, "geo");
    expect(geo.has("geoPoints")).toBe(false);
    expect(geo.has("figures")).toBe(false);
    expect(geo.get(GEO_CONTENT_KEY)).toEqual({ geoPoints: [], figures: [] });
    const shape = objectMap(ydoc, "s");
    expect(shape.has("kind")).toBe(false);
    expect(shape.has("points")).toBe(false);
    expect(shape.get(SHAPE_CONTENT_KEY)).toEqual({ kind: "rectangle", points: [] });
  });

  it("reads a board saved before shapeContent, and moves a shape's kind and points under it on their next change", async () => {
    const { writeDiff } = await import("./ydiff");
    const { applyCommand } = await import("./commands");
    const doc = validateDocument(sampleDocument());
    const ydoc = toYDoc(doc);
    // As a board saved before 28 November 2026 stored a shape.
    for (const id of doc.order) {
      const map = objectMap(ydoc, id);
      const content = map.get(SHAPE_CONTENT_KEY) as { kind: string; points: unknown } | undefined;
      if (!content) continue;
      map.delete(SHAPE_CONTENT_KEY);
      map.set("kind", content.kind);
      map.set("points", content.points);
    }
    expect(fromYDoc(ydoc)).toEqual(doc);
    const after = applyCommand(doc, { type: "update", id: "s", patch: { kind: "ellipse" } }).doc;
    writeDiff(ydoc, doc, after, "test");
    const shape = objectMap(ydoc, "s");
    expect(shape.has("kind")).toBe(false);
    expect(shape.get(SHAPE_CONTENT_KEY)).toEqual({ kind: "ellipse", points: [] });
    expect(fromYDoc(ydoc)).toEqual(after);
  });

  it("writes the whole document in one transaction, with LOAD_ORIGIN", () => {
    const ydoc = new Y.Doc();
    const origins: unknown[] = [];
    ydoc.on("afterTransaction", (tr: Y.Transaction) => origins.push(tr.origin));
    toYDoc(validateDocument(sampleDocument()), ydoc);
    expect(origins).toEqual([LOAD_ORIGIN]);
  });

  it("replaces whatever the Y.Doc held", () => {
    const ydoc = toYDoc(validateDocument(sampleDocument()));
    const small = documentOf([createText({ text: "only", position: { x: 1, y: 2 }, id: "only" })]);
    expect(readAll(toYDoc(small, ydoc))).toEqual(small);
  });

  it("keeps -0, nested arrays and an object called __proto__ through an update", () => {
    const doc = validateDocument(
      documentOf([
        createFreehand({
          position: { x: -0, y: 0 },
          points: [
            { x: 0, y: -0 },
            { x: 3, y: 4 },
          ],
          id: "__proto__",
        }),
      ]),
    );
    const back = readAll(throughUpdate(toYDoc(doc)));
    expect(back).toEqual(doc);
    expect(Object.is(back.objects["__proto__"]!.position.x, -0)).toBe(true);
    expect(Object.getPrototypeOf(back.objects)).toBe(Object.prototype);
  });

  it("makes text with a lone surrogate well formed, so every copy reads the same", () => {
    const doc = documentOf([createText({ text: "a\uD800b", position: { x: 0, y: 0 }, label: "\uDC00", id: "t" })]);
    const ydoc = toYDoc(doc);
    const direct = readAll(ydoc);
    expect(direct.objects.t).toMatchObject({ text: "a�b", label: "�" });
    expect(readAll(throughUpdate(ydoc))).toEqual(direct);
  });

  it("an object whose frame is missing is read back in no frame", () => {
    const frame = createFrame({ position: { x: 0, y: 0 }, size: { width: 100, height: 100 }, id: "fr" });
    const inside = { ...createText({ text: "in", position: { x: 5, y: 5 }, id: "in" }), frameId: "fr" };
    const ydoc = toYDoc(documentOf([frame, inside]));
    expect(readAll(ydoc).objects.in?.frameId).toBe("fr");
    objectsOf(ydoc).delete("fr");
    expect(readAll(ydoc).objects.in).not.toHaveProperty("frameId");
  });
});

describe("fromYDoc with bad data", () => {
  function boardWithBadObjects(): Y.Doc {
    const ydoc = toYDoc(validateDocument(sampleDocument()));
    ydoc.transact(() => {
      objectMap(ydoc, "p").set("src", "javascript:alert(1)");
      objectMap(ydoc, "s").set(SHAPE_CONTENT_KEY, { kind: "hexagon", points: [] });
      objectsOf(ydoc).set("junk", "not an object");
      objectsOf(ydoc).set(
        "wrongId",
        new Y.Map<unknown>([
          ["id", "other"],
          ["type", "text"],
        ]),
      );
      // A geometry whose figure names a point it doesn't have.
      objectMap(ydoc, "geo").set(GEO_CONTENT_KEY, {
        geoPoints: [],
        figures: [{ id: "c", type: "circle", centerId: "nope", radius: 1, style: { color: "#000" } }],
      });
    });
    return ydoc;
  }

  it("leaves bad objects out, reports each, and loads the rest", () => {
    const reported: [string, unknown][] = [];
    const doc = fromYDoc(boardWithBadObjects(), (id, error) => reported.push([id, error]));
    expect(reported.map(([id]) => id).sort()).toEqual(["geo", "junk", "p", "s", "wrongId"]);
    for (const [, error] of reported) expect(error).toBeInstanceOf(DocumentFormatError);
    expect(doc.order).toEqual(["t", "a", "j", "f", "e", "g", "fr"]);
    expect(validateDocument(json(doc))).toEqual(json(doc));
    // The joined line keeps its join to the text, and lets go of the rectangle that couldn't be read.
    expect(doc.objects.j).toMatchObject({ to: "t" });
    expect(doc.objects.j).not.toHaveProperty("from");
  });

  it("works without a callback", () => {
    expect(fromYDoc(boardWithBadObjects()).order).toHaveLength(7);
  });

  it("drops unknown keys and a stray geoPoints key; keeps only what validation accepts", () => {
    const ydoc = toYDoc(validateDocument(sampleDocument()));
    objectMap(ydoc, "t").set("script", "<script>");
    objectMap(ydoc, "t").set("__proto__", { polluted: true });
    objectMap(ydoc, "geo").set("geoPoints", [{ id: "X", name: "X", x: 1, y: 1 }]);
    const doc = readAll(ydoc);
    expect(doc.objects.t).not.toHaveProperty("script");
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(doc.objects.geo).toMatchObject({ geoPoints: [], figures: [] });
  });

  it("throws DocumentFormatError for a Y.Doc that isn't a version 1 board", () => {
    expect(() => fromYDoc(new Y.Doc())).toThrow(DocumentFormatError);
    const later = toYDoc(validateDocument(sampleDocument()));
    later.getMap("meta").set("schemaVersion", 2);
    expect(() => fromYDoc(later)).toThrow(/version 2/);
  });

  it("any junk value in an object's keys reads back clean or is left out, never a crash", () => {
    const doc = validateDocument(sampleDocument());
    const keys = [
      "position",
      "style",
      "label",
      "type",
      "id",
      "size",
      "points",
      "src",
      "frameId",
      "z",
      GEO_CONTENT_KEY,
      SHAPE_CONTENT_KEY,
    ];
    fc.assert(
      fc.property(
        fc.constantFrom(...doc.order),
        fc.constantFrom(...keys),
        fc.jsonValue({ maxDepth: 3 }),
        (id, key, value) => {
          const ydoc = toYDoc(doc);
          objectMap(ydoc, id).set(key, value);
          for (const copy of [ydoc, throughUpdate(ydoc)]) {
            const back = fromYDoc(copy);
            expect(validateDocument(json(back))).toEqual(json(back));
          }
        },
      ),
      { numRuns: RUNS * 2 },
    );
  });
});

describe("stacking order", () => {
  it("z keys made for N objects sort in document order", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 300 }), (n) => {
        const keys = generateNKeysBetween(null, null, n);
        const sorted = [...keys].sort((a, b) => compareOrder({ id: "", z: a }, { id: "", z: b }));
        expect(sorted).toEqual(keys);
      }),
      { numRuns: 30 },
    );
  });

  it("is by z, ties broken by id, missing or malformed z last", () => {
    const objs = ["d", "c", "b", "a", "e", "f"].map((id) => createText({ text: id, position: { x: 0, y: 0 }, id }));
    const ydoc = toYDoc(documentOf(objs));
    ydoc.transact(() => {
      objectMap(ydoc, "d").set(Z_KEY, "a1");
      objectMap(ydoc, "c").set(Z_KEY, "a1"); // a tie with d: c first
      objectMap(ydoc, "b").set(Z_KEY, "a0");
      objectMap(ydoc, "a").set(Z_KEY, "a2");
      objectMap(ydoc, "e").set(Z_KEY, 7); // not a key: last
      objectMap(ydoc, "f").delete(Z_KEY); // missing: last, by id after e
    });
    expect(readAll(ydoc).order).toEqual(["b", "c", "d", "a", "e", "f"]);
    expect(readAll(throughUpdate(ydoc)).order).toEqual(["b", "c", "d", "a", "e", "f"]);
  });

  it("a malformed key (a trailing zero) sorts last", () => {
    const objs = ["x", "y"].map((id) => createText({ text: id, position: { x: 0, y: 0 }, id }));
    const ydoc = toYDoc(documentOf(objs));
    objectMap(ydoc, "x").set(Z_KEY, "a00");
    expect(readAll(ydoc).order).toEqual(["y", "x"]);
  });
});

describe("a large board", () => {
  /** 500 objects of every type, among them pictures of about 50 KB. */
  function largeDocument(): WorkspaceDocument {
    const objects: DocObject[] = [];
    const bigPicture = `data:image/png;base64,${"QUJD".repeat(12_500)}`;
    for (let i = 0; i < 500; i++) {
      const position = { x: (i % 25) * 50, y: Math.floor(i / 25) * 50 };
      const id = `obj${String(i).padStart(4, "0")}`;
      const make = [
        () => createText({ text: `Note ${i}`, position, id }),
        () => createShape({ kind: "rectangle", position, id }),
        () =>
          createFreehand({
            position,
            points: Array.from({ length: 200 }, (_, k) => ({ x: k, y: Math.sin(k / 10) * 20 })),
            id,
          }),
        () => createEquation({ latex: `${i}x+3=7`, position, id }),
        () => createGraph({ position, functions: ["y=2x+1"], id }),
        () => createGeometry({ position, id }),
        () => createPicture({ position, src: bigPicture, size: { width: 50, height: 50 }, id }),
        () => createFrame({ position, size: { width: 40, height: 40 }, id }),
      ][i % 8]!;
      objects.push(make());
    }
    return validateDocument(documentOf(objects));
  }

  it("converts both ways in well under 2 seconds", () => {
    const doc = largeDocument();
    const start = performance.now();
    const ydoc = toYDoc(doc);
    const written = performance.now();
    const update = Y.encodeStateAsUpdate(ydoc);
    const copy = new Y.Doc();
    Y.applyUpdate(copy, update);
    const decoded = performance.now();
    const back = fromYDoc(copy);
    const read = performance.now();
    console.info(
      `500 objects: toYDoc ${(written - start).toFixed(0)} ms, encode and apply ${(decoded - written).toFixed(0)} ms, ` +
        `fromYDoc ${(read - decoded).toFixed(0)} ms, update ${(update.byteLength / 1024).toFixed(0)} KB`,
    );
    expect(back).toEqual(doc);
    expect(read - start).toBeLessThan(2000);
  });
});
