import { describe, expect, it } from "vitest";
import { createActions } from "./actions";
import { describeInDocument } from "./describe";
import { displayName } from "./naming";
import { backdropOf, backgroundSpeech, liveDoc, pageObjectIds, shownDoc } from "./pages";
import { createWorkspaceStore } from "./store";
import { createTemplate, TEMPLATE_IDS, TEMPLATES, templateInfo, templateNamed } from "./templates";
import { pagesOf, type WorkspaceDocument } from "./types";
import { validateDocument } from "./validate";
import { documentOf } from "../test/documents";

const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown;

describe("templates", () => {
  it.each(TEMPLATE_IDS)("%s is valid, all on the background, with a name that says what it is", (id) => {
    const objects = createTemplate(id, { x: 10, y: 20 });
    expect(objects.length).toBeGreaterThan(0);
    expect(new Set(objects.map((o) => o.id)).size).toBe(objects.length);
    for (const o of objects) {
      expect(o.onBackground).toBe(true);
      expect(o.label.trim().length).toBeGreaterThan(0);
    }
    const doc: WorkspaceDocument = documentOf(objects);
    expect(json(validateDocument(json(doc)))).toEqual(json(doc));
    // Ids are fresh every time, so the same template twice never clashes.
    expect(createTemplate(id, { x: 10, y: 20 })[0]!.id).not.toBe(objects[0]!.id);
  });

  it("names the Frayer model's four boxes, and Cornell notes' three parts, aloud", () => {
    const frayer = documentOf(createTemplate("frayer", { x: 0, y: 0 }));
    const names = frayer.order.map((id) => displayName(frayer.objects[id]!));
    for (const part of ["definition", "characteristics", "examples", "non-examples"])
      expect(names.some((n) => n.toLowerCase().includes(`${part} box`))).toBe(true);
    const cornell = documentOf(createTemplate("cornell", { x: 0, y: 0 }));
    const cornellNames = cornell.order.map((id) => displayName(cornell.objects[id]!)).join("|");
    for (const part of ["cue column", "notes area", "summary row"]) expect(cornellNames).toContain(part);
    // The frame's description lists what is in it.
    const frame = frayer.objects[frayer.order[0]!]!;
    expect(frame.type).toBe("frame");
    expect(describeInDocument(frayer, frame)).toMatch(/Definition/i);
  });

  it("is told by its structure: a frame stands for its parts", () => {
    const store = createWorkspaceStore(documentOf([]));
    const actions = createActions(store);
    actions.addTemplate("frayer");
    const back = backdropOf(shownDoc(store.getState()))!;
    expect(back.order.length).toBeGreaterThan(1);
    expect(backgroundSpeech(back)).toBe(
      "Background: Frayer model: definition, characteristics, examples, non-examples",
    );
    expect(liveDoc(store.getState()).order).toEqual([]);
  });

  it("is found by the names people say", () => {
    expect(templateNamed("the Frayer model")).toBe("frayer");
    expect(templateNamed("a graph paper template")).toBe("graphPaper");
    expect(templateNamed("Cornell")).toBe("cornell");
    expect(templateNamed("coordinate plane")).toBe("coordinatePlane");
    expect(templateNamed("number line")).toBe("numberLine");
    expect(templateNamed("a graph")).toBeNull();
    for (const t of TEMPLATES) expect(templateNamed(t.name)).toBe(t.id);
    expect(templateInfo("cornell").name).toBe("Cornell notes");
  });

  it("is added in one undo step to the page looked at, or to a new page", () => {
    const store = createWorkspaceStore(documentOf([]));
    const actions = createActions(store);
    const first = actions.addTemplate("graphPaper")!;
    expect(first).toHaveLength(1);
    expect(store.getState().past).toHaveLength(1);
    expect(store.getState().selection).toEqual([]);
    const second = actions.addTemplate("cornell", { newPage: true })!;
    expect(pagesOf(store.getState().doc)).toHaveLength(2);
    expect(store.getState().past).toHaveLength(2);
    const state = store.getState();
    // We are on the new page, and it holds only the template; the first page is as it was.
    expect(pageObjectIds(state.doc, pagesOf(state.doc)[1]!.id)).toEqual(second.map((o) => o.id));
    expect(pageObjectIds(state.doc, pagesOf(state.doc)[0]!.id)).toEqual(first.map((o) => o.id));
    actions.undo();
    expect(pagesOf(store.getState().doc)).toHaveLength(1);
    expect(store.getState().doc.order).toEqual(first.map((o) => o.id));
  });
});
