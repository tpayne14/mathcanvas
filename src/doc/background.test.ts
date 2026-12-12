import { describe, expect, it } from "vitest";
import { createActions } from "./actions";
import { applyCommand } from "./commands";
import { describeInDocument } from "./describe";
import { createGraph, createShape } from "./factories";
import { backdropDoc, backdropOf, backgroundSpeech, hasBackground, liveDoc, liveView, pageAnnouncement } from "./pages";
import { createWorkspaceStore } from "./store";
import { DEFAULT_PAGE_ID, type DocObject, type WorkspaceDocument } from "./types";
import { validateDocument, validateObject } from "./validate";
import { fromYDoc, toYDoc } from "./ydoc";
import { textForBoard } from "../audio/useReadAloud";
import { readingOrder } from "../canvas/svg/readingOrder";
import { documentOf } from "../test/documents";

const rect = (id: string, x = 0): DocObject => createShape({ kind: "rectangle", position: { x, y: 0 }, id });
const behind = (o: DocObject): DocObject => ({ ...o, onBackground: true }) as DocObject;
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;

/** Graph paper (a graph) and a rectangle on the background, with two things of a student's. */
function worksheet(): WorkspaceDocument {
  return documentOf([
    behind(createGraph({ position: { x: 0, y: 0 }, id: "paper", functions: [] })),
    rect("a", 10),
    behind(rect("frame", 20)),
    rect("b", 30),
  ]);
}

describe("an object on the background (the model)", () => {
  it("is kept by validation only as true, and old boards load unchanged", () => {
    expect(validateObject(behind(rect("a")), "a")).toMatchObject({ onBackground: true });
    expect(validateObject({ ...rect("a"), onBackground: "yes" }, "a")).not.toHaveProperty("onBackground");
    expect(validateObject({ ...rect("a"), onBackground: false }, "a")).not.toHaveProperty("onBackground");
    const old = documentOf([rect("a"), rect("b")]);
    expect(hasBackground(old)).toBe(false);
    expect(json(validateDocument(json(old)))).toEqual(json(old));
    expect(JSON.stringify(old)).not.toContain("onBackground");
  });

  it("is put there and taken off by an update, each with its inverse", () => {
    const doc = documentOf([rect("a")]);
    const on = applyCommand(doc, { type: "update", id: "a", patch: { onBackground: true } });
    expect(on.doc.objects.a!.onBackground).toBe(true);
    const off = applyCommand(on.doc, { type: "update", id: "a", patch: { onBackground: null } });
    expect(off.doc.objects.a).not.toHaveProperty("onBackground");
    expect(json(applyCommand(on.doc, on.inverse).doc)).toEqual(json(doc));
    expect(json(applyCommand(off.doc, off.inverse).doc)).toEqual(json(on.doc));
    // Putting it where it is, or taking it off what is not there, changes nothing.
    expect(applyCommand(on.doc, { type: "update", id: "a", patch: { onBackground: true } }).changed).toBe(false);
    expect(applyCommand(doc, { type: "update", id: "a", patch: { onBackground: null } }).changed).toBe(false);
  });

  it("survives the Yjs form, and a field set on one object leaves the others", () => {
    const doc = worksheet();
    expect(json(fromYDoc(toYDoc(doc)))).toEqual(json(doc));
  });

  it("is said in the object's description", () => {
    const doc = worksheet();
    expect(describeInDocument(doc, doc.objects.frame!)).toContain("On the background");
    expect(describeInDocument(doc, doc.objects.a!)).not.toContain("background");
  });
});

describe("what a student reaches (the views)", () => {
  it("leaves the background out of the live view, and keeps every other object as it is", () => {
    const doc = worksheet();
    const live = liveView(doc);
    expect(live.order).toEqual(["a", "b"]);
    expect(Object.keys(live.objects)).toEqual(["a", "b"]);
    expect(live.objects.a).toBe(doc.objects.a);
    expect(liveView(doc)).toBe(live);
    const back = backdropOf(doc)!;
    expect(back.order).toEqual(["paper", "frame"]);
    expect(backdropOf(doc)).toBe(back);
  });

  it("is the page itself when there is no background, and has no backdrop", () => {
    const doc = documentOf([rect("a")]);
    expect(liveView(doc)).toBe(doc);
    expect(liveView(doc, true)).toBe(doc);
    expect(backdropOf(doc)).toBeNull();
  });

  it("with the background unlocked shows everything, the background first so it stays under", () => {
    const doc = worksheet();
    expect(liveView(doc, true).order).toEqual(["paper", "frame", "a", "b"]);
  });

  it("skips the background in the reading order, which Tab and scanning follow", () => {
    const doc = worksheet();
    expect(readingOrder(liveView(doc))).toEqual(["a", "b"]);
    expect(readingOrder(liveView(doc, true))).toHaveLength(4);
  });

  it("follows the store: locked by default, unlocked by the switch, and locks again", () => {
    const store = createWorkspaceStore(worksheet());
    const actions = createActions(store);
    expect(liveDoc(store.getState()).order).toEqual(["a", "b"]);
    expect(backdropDoc(store.getState())?.order).toEqual(["paper", "frame"]);
    actions.editBackground(true);
    expect(liveDoc(store.getState()).order).toEqual(["paper", "frame", "a", "b"]);
    expect(backdropDoc(store.getState())).toBeNull();
    actions.editBackground(false);
    expect(liveDoc(store.getState()).order).toEqual(["a", "b"]);
  });

  it("is read as one line, with the object count leaving the background out", () => {
    const doc = worksheet();
    const text = textForBoard(liveView(doc), DEFAULT_PAGE_ID, backdropOf(doc));
    expect(text).toContain("This page has a worksheet behind it");
    expect(text).toContain("has 2 objects");
    expect(backgroundSpeech(backdropOf(doc)!)).toMatch(/^Background: /);
    expect(pageAnnouncement(doc, DEFAULT_PAGE_ID)).toBe("Page 1 of 1, 2 things");
    expect(textForBoard(documentOf([]), undefined, null)).toBe("The board is empty.");
  });
});

describe("moving objects to and from the background (actions)", () => {
  const setup = () => {
    const store = createWorkspaceStore(documentOf([rect("a"), rect("b", 50)]));
    return { store, actions: createActions(store) };
  };

  it("puts them there in one undo step, selecting nothing while it is locked, and says so", () => {
    const { store, actions } = setup();
    actions.select(["a", "b"]);
    expect(actions.setBackground(["a", "b"], true)).toBe(true);
    expect(store.getState().selection).toEqual([]);
    expect(store.getState().lastEvent?.label).toBe("Put 2 objects on the background");
    expect(store.getState().past).toHaveLength(1);
    expect(actions.setBackground(["a"], true)).toBe(false);
    expect(store.getState().undo()).toBe(true);
    expect(hasBackground(store.getState().doc)).toBe(false);
  });

  it("keeps them selected while the background is unlocked, and takes one off by name", () => {
    const { store, actions } = setup();
    actions.setBackground(["a"], true);
    actions.editBackground(true);
    actions.select(["a"]);
    expect(actions.setBackground(["a"], false)).toBe(true);
    expect(store.getState().selection).toEqual(["a"]);
    expect(store.getState().lastEvent?.label).toMatch(/^Took .* off the background$/);
  });

  it("is kept by Clear board unless the background is unlocked, and holds a page that has one", () => {
    const { store, actions } = setup();
    actions.setBackground(["a"], true);
    expect(actions.clear()).toBe(true);
    expect(store.getState().doc.order).toEqual(["a"]);
    expect(actions.clear()).toBe(false);
    actions.editBackground(true);
    expect(actions.clear()).toBe(true);
    expect(store.getState().doc.order).toEqual([]);
  });

  it("keeps a page with a locked background from being deleted by a student", () => {
    const { store, actions } = setup();
    actions.addPage();
    actions.goToPage("first");
    actions.setBackground(["a"], true);
    expect(actions.deletePage()).toBe(false);
    expect(store.getState().doc.pages).toHaveLength(2);
    actions.editBackground(true);
    expect(actions.deletePage()).toBe(true);
  });
});
