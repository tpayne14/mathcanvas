import { afterEach, describe, expect, it, vi } from "vitest";
import { createActions } from "../doc/actions";
import { createWorkspaceStore } from "../doc/store";
import { DocumentFormatError } from "../doc/validate";
import { loadSavedDocument, MathCanvasDB, saveDocument, startAutosave, useSaveStatus } from "./autosave";
import { exportFileName, parseDocumentFile, serializeDocument } from "./file";

function sampleDoc() {
  const store = createWorkspaceStore();
  const actions = createActions(store);
  actions.addText({ text: "y = 2x + 1", position: { x: 10, y: 10 } });
  actions.addShape({ kind: "rectangle", position: { x: 50, y: 60 }, text: "box" });
  actions.addShape({ kind: "arrow", position: { x: 0, y: 0 } });
  actions.addPicture({
    position: { x: 200, y: 0 },
    size: { width: 40, height: 30 },
    src: "data:image/png;base64,iVBORw0KGgo=",
    alt: "A right triangle with legs 3 and 4",
  });
  actions.addGraph({ position: { x: 0, y: 300 }, functions: ["-2\\le x<5"] });
  return store.getState().doc;
}

describe("export and import", () => {
  it("round-trips a document through a file", () => {
    const doc = sampleDoc();
    expect(parseDocumentFile(serializeDocument(doc))).toEqual(doc);
  });

  it.each([
    ["not json", "{oops", /isn't valid JSON/],
    ["another app's JSON", JSON.stringify({ hello: 1 }), /isn't a MathCanvas file/],
    ["a newer version", JSON.stringify({ format: "mathcanvas", document: { schemaVersion: 2 } }), /version 2/],
    [
      "an unknown object type",
      JSON.stringify({
        format: "mathcanvas",
        document: {
          schemaVersion: 1,
          order: ["a"],
          objects: { a: { id: "a", type: "sticky-note", position: { x: 0, y: 0 } } },
        },
      }),
      /"sticky-note" is not an object type/,
    ],
    [
      "a picture that links to the web instead of being in the file",
      JSON.stringify({
        format: "mathcanvas",
        document: {
          schemaVersion: 1,
          order: ["a"],
          objects: {
            a: {
              id: "a",
              type: "image",
              position: { x: 0, y: 0 },
              size: { width: 10, height: 10 },
              src: "https://example.com/cat.png",
            },
          },
        },
      }),
      /a picture saved in the file/,
    ],
    [
      "an order that names a missing object",
      JSON.stringify({ format: "mathcanvas", document: { schemaVersion: 1, order: ["a"], objects: {} } }),
      /no such object/,
    ],
    [
      "a bad number",
      JSON.stringify({
        format: "mathcanvas",
        document: {
          schemaVersion: 1,
          order: ["a"],
          objects: { a: { id: "a", type: "text", text: "hi", position: { x: "1", y: 0 } } },
        },
      }),
      /position\.x should be a number/,
    ],
  ])("rejects %s with a readable message", (_name, text, message) => {
    expect(() => parseDocumentFile(text)).toThrow(DocumentFormatError);
    expect(() => parseDocumentFile(text)).toThrow(message);
  });

  it("fills in optional fields a hand-edited file left out", () => {
    const doc = parseDocumentFile(
      JSON.stringify({
        format: "mathcanvas",
        document: {
          schemaVersion: 1,
          order: ["a"],
          objects: { a: { id: "a", type: "text", text: "hi", position: { x: 1, y: 2 } } },
        },
      }),
    );
    expect(doc.objects.a).toMatchObject({ label: "", rotation: 0, fontSize: 28, style: { fill: null } });
    // A file from before frames: nothing is in a frame.
    expect(doc.objects.a).not.toHaveProperty("frameId");
  });

  it("round-trips frames and what's in them, pictures and graphs included", () => {
    const store = createWorkspaceStore();
    const actions = createActions(store);
    const rect = actions.addShape({ kind: "rectangle", position: { x: 0, y: 0 } });
    const graph = actions.addGraph({ position: { x: 200, y: 0 }, functions: ["y=x"] });
    const picture = actions.addPicture({
      position: { x: 0, y: 400 },
      size: { width: 40, height: 30 },
      src: "data:image/png;base64,iVBORw0KGgo=",
    });
    const frame = actions.wrapInFrame([rect.id, graph.id, picture.id], { minX: 0, minY: 0, maxX: 560, maxY: 430 })!;
    const doc = store.getState().doc;
    const back = parseDocumentFile(serializeDocument(doc));
    expect(back).toEqual(doc);
    expect(back.objects[frame.id]).toMatchObject({ type: "frame", label: "Frame 1" });
    for (const id of [rect.id, graph.id, picture.id]) expect(back.objects[id]).toMatchObject({ frameId: frame.id });
  });

  it("round-trips an equation's steps, and turns away steps that aren't", () => {
    const store = createWorkspaceStore();
    const actions = createActions(store);
    const eq = actions.addEquation({ latex: "2x+3=7", position: { x: 0, y: 0 } });
    actions.addSolveStep(eq.id, "2x=4", "x");
    const doc = store.getState().doc;
    expect(parseDocumentFile(serializeDocument(doc))).toEqual(doc);

    const broken = JSON.parse(serializeDocument(doc));
    broken.document.objects[eq.id].solving.variable = "xy";
    expect(() => parseDocumentFile(JSON.stringify(broken))).toThrow(DocumentFormatError);
    broken.document.objects[eq.id].solving = { variable: "x", steps: [{ id: "s" }] };
    expect(() => parseDocumentFile(JSON.stringify(broken))).toThrow(/steps\[0\]\.latex/);
  });

  it("opens a file whose frame ids point nowhere, leaving those objects in no frame", () => {
    const text = JSON.stringify({
      format: "mathcanvas",
      document: {
        schemaVersion: 1,
        order: ["a", "b", "f"],
        objects: {
          a: { id: "a", type: "text", text: "hi", position: { x: 1, y: 2 }, frameId: "missing" },
          // Only a frame can hold things.
          b: { id: "b", type: "text", text: "there", position: { x: 1, y: 2 }, frameId: "a" },
          f: { id: "f", type: "frame", position: { x: 0, y: 0 }, size: { width: 9, height: 9 }, frameId: "f" },
        },
      },
    });
    const doc = parseDocumentFile(text);
    expect(doc.objects.a).not.toHaveProperty("frameId");
    expect(doc.objects.b).not.toHaveProperty("frameId");
    expect(doc.objects.f).toEqual({
      id: "f",
      type: "frame",
      position: { x: 0, y: 0 },
      rotation: 0,
      label: "",
      style: { stroke: "#1e1e1e", fill: null, strokeWidth: 2 },
      size: { width: 9, height: 9 },
    });
    expect(() => parseDocumentFile(text.replace('"frameId":"missing"', '"frameId":3'))).toThrow(
      /frameId should be text/,
    );
  });

  it("names exported files by date", () => {
    expect(exportFileName(new Date(2026, 10, 9, 8, 5))).toBe("mathcanvas-2026-11-09-0805.mathcanvas.json");
  });
});

describe("autosave", () => {
  let db: MathCanvasDB | undefined;
  afterEach(async () => {
    vi.useRealTimers();
    await db?.delete();
  });

  it("saves after changes and loads the same document back", async () => {
    db = new MathCanvasDB(`test-${Math.random()}`);
    const store = createWorkspaceStore();
    const stop = startAutosave(store, db, 10);
    createActions(store).addText({ text: "saved", position: { x: 0, y: 0 } });
    await vi.waitFor(async () => expect(await loadSavedDocument(db!)).toEqual(store.getState().doc));
    expect(useSaveStatus.getState().status).toBe("saved");
    stop();
  });

  it("sets aside a saved document it can't read instead of crashing", async () => {
    db = new MathCanvasDB(`test-${Math.random()}`);
    await db.documents.put({ id: "current", doc: { schemaVersion: 1, objects: 5 }, savedAt: 1 });
    expect(await loadSavedDocument(db)).toBeNull();
    expect(await db.documents.get("unreadable-1")).toBeTruthy();
  });

  it("keeps the last edit even if the page closes before IndexedDB finishes", async () => {
    db = new MathCanvasDB(`test-${Math.random()}`);
    const store = createWorkspaceStore();
    const stop = startAutosave(store, db, 60_000); // the timer never fires in this test
    createActions(store).addText({ text: "typed just before closing", position: { x: 0, y: 0 } });
    window.dispatchEvent(new Event("pagehide"));
    // The backup is written synchronously, before the page could go away.
    const backup = localStorage.getItem("mathcanvas-unsaved");
    expect(backup).toContain("typed just before closing");
    stop();
    // Simulate the async IndexedDB save never landing, then a fresh page load.
    await vi.waitFor(async () => expect(await db!.documents.count()).toBe(1));
    await db.documents.clear();
    localStorage.setItem("mathcanvas-unsaved", backup!);
    expect(await loadSavedDocument(db)).toEqual(store.getState().doc);
    expect(localStorage.getItem("mathcanvas-unsaved")).toBeNull();
  });

  it("ignores a backup that is older than the full save", async () => {
    db = new MathCanvasDB(`test-${Math.random()}`);
    const newer = sampleDoc();
    localStorage.setItem(
      "mathcanvas-unsaved",
      JSON.stringify({ savedAt: 1, doc: { schemaVersion: 1, objects: {}, order: [] } }),
    );
    await saveDocument(db, newer);
    expect(await loadSavedDocument(db)).toEqual(newer);
  });

  it("returns null when nothing was saved", async () => {
    db = new MathCanvasDB(`test-${Math.random()}`);
    expect(await loadSavedDocument(db)).toBeNull();
    await saveDocument(db, sampleDoc());
    expect(await loadSavedDocument(db)).not.toBeNull();
  });
});
