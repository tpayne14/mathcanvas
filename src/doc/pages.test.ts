import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { createActions } from "./actions";
import { applyCommand, CommandError, type Command } from "./commands";
import { createFrame, createShape, createText } from "./factories";
import {
  currentPageId,
  newPage,
  pageAnnouncement,
  pageObjectIds,
  pagePlace,
  pageTarget,
  pageView,
  shownDoc,
  stampPage,
} from "./pages";
import { createWorkspaceStore } from "./store";
import {
  DEFAULT_PAGE_ID,
  emptyDocument,
  PAGE_NAME_MAX,
  PAGES_MAX,
  pageName,
  pageOf,
  pagesOf,
  withPages,
  type DocObject,
  type WorkspaceDocument,
} from "./types";
import { validateDocument, validatePages } from "./validate";
import { fromYDoc, metaOf, objectsOf, pagesMapOf, toYDoc } from "./ydoc";
import { parseDocumentFile, serializeDocument } from "../persistence/file";
import { documentOf } from "../test/documents";

const rect = (id: string, page?: string): DocObject => ({
  ...createShape({ kind: "rectangle", position: { x: 0, y: 0 }, id }),
  ...(page ? { page } : {}),
});
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;

/** A board of three pages: "page-1" (Warm-up) with a and b, "pb" with c, and "pc" (empty). */
function lesson(): WorkspaceDocument {
  return {
    ...documentOf([rect("a"), rect("b", DEFAULT_PAGE_ID), rect("c", "pb")]),
    pages: [
      { id: DEFAULT_PAGE_ID, name: "Warm-up" },
      { id: "pb", name: "" },
      { id: "pc", name: "Exit ticket" },
    ],
  };
}

describe("a board saved before pages is one page", () => {
  // The document as the app saved it before this step: no `pages`, no `page` on any object.
  const old = documentOf([rect("a"), createText({ text: "hello", position: { x: 5, y: 5 }, id: "t" })]);

  it("has the one default page, every object on it, and none stored", () => {
    expect(old.pages).toBeUndefined();
    expect(pagesOf(old)).toEqual([{ id: DEFAULT_PAGE_ID, name: "" }]);
    expect(pageOf(old, old.objects.a!)).toBe(DEFAULT_PAGE_ID);
    expect(pageView(old)).toBe(old);
    expect(shownDoc({ doc: old, page: "page-that-is-gone" })).toBe(old);
    expect(pageName(old, DEFAULT_PAGE_ID)).toBe("Page 1");
    expect(pageAnnouncement(old, DEFAULT_PAGE_ID)).toBe("Page 1 of 1, 2 things");
  });

  it("loads from a saved file unchanged, and saves again without pages", () => {
    const text = JSON.stringify({ format: "mathcanvas", schemaVersion: 1, exportedAt: "2026-01-01", document: old });
    const loaded = parseDocumentFile(text);
    expect(json(loaded)).toEqual(json(old));
    expect("pages" in loaded).toBe(false);
    expect(JSON.parse(serializeDocument(loaded)).document.pages).toBeUndefined();
  });

  it("loads from a Y.Doc written before pages (no pages map at all), and from one written now", () => {
    const ydoc = new Y.Doc();
    toYDoc(old, ydoc);
    // What an older app wrote: the same update with no `pages` map in it.
    expect(pagesMapOf(ydoc).size).toBe(0);
    const older = new Y.Doc();
    Y.applyUpdate(older, Y.encodeStateAsUpdate(ydoc));
    expect(metaOf(older).get("schemaVersion")).toBe(1);
    expect(json(fromYDoc(older))).toEqual(json(old));
    expect("pages" in fromYDoc(older)).toBe(false);
  });

  it("opens in a store as one page with no page chosen, and adding a page keeps everything where it was", () => {
    const store = createWorkspaceStore(old);
    expect(store.getState().doc).toBe(old);
    const actions = createActions(store);
    const page = actions.addPage();
    expect(page).not.toBeNull();
    const doc = store.getState().doc;
    expect(pagesOf(doc).map((p) => p.id)).toEqual([DEFAULT_PAGE_ID, page!.id]);
    // The old objects are on the default page still, and the new page is empty.
    expect(pageObjectIds(doc, DEFAULT_PAGE_ID)).toEqual(["a", "t"]);
    expect(pageObjectIds(doc, page!.id)).toEqual([]);
    expect(doc.objects.a).toBe(old.objects.a);
    // Undo takes the page away and the board is saved without pages again.
    actions.undo();
    expect(store.getState().doc.pages).toBeUndefined();
    expect(json(store.getState().doc)).toEqual(json(old));
    expect(json(fromYDoc(store.getState().ydoc))).toEqual(json(old));
  });
});

describe("pages in the document", () => {
  it("withPages stores no list for just the default unnamed page", () => {
    const doc = emptyDocument();
    expect(withPages(doc, [{ id: DEFAULT_PAGE_ID, name: "" }])).toEqual(doc);
    expect("pages" in withPages(doc, [{ id: DEFAULT_PAGE_ID, name: "" }])).toBe(false);
    expect(withPages(doc, [{ id: DEFAULT_PAGE_ID, name: "Warm-up" }]).pages).toHaveLength(1);
    expect(withPages(doc, [{ id: "x", name: "" }]).pages).toEqual([{ id: "x", name: "" }]);
  });

  it("puts an object on its page, the default page, or the first page when its own is gone", () => {
    const doc = lesson();
    expect(pageOf(doc, doc.objects.a!)).toBe(DEFAULT_PAGE_ID);
    expect(pageOf(doc, doc.objects.c!)).toBe("pb");
    const ghost = { ...rect("g", "gone") };
    expect(pageOf(doc, ghost)).toBe(DEFAULT_PAGE_ID);
    // With the default page gone too, the first page is where they all are.
    const without = withPages(doc, [{ id: "pb", name: "" }]);
    expect(pageOf(without, doc.objects.a!)).toBe("pb");
  });

  it("names a page by its name, or its place", () => {
    const doc = lesson();
    expect(pageName(doc, DEFAULT_PAGE_ID)).toBe("Warm-up");
    expect(pageName(doc, "pb")).toBe("Page 2");
    expect(pageName(doc, "pc")).toBe("Exit ticket");
    expect(pagePlace(doc, "pb")).toBe("Page 2 of 3");
    expect(pageAnnouncement(doc, DEFAULT_PAGE_ID)).toBe("Warm-up, page 1 of 3, 2 things");
    expect(pageAnnouncement(doc, "pb")).toBe("Page 2 of 3, 1 thing");
    expect(pageAnnouncement(doc, "pc")).toBe("Exit ticket, page 3 of 3, nothing on it");
  });

  it("shows one page at a time, sharing the very same objects, in stacking order", () => {
    const doc = lesson();
    const first = pageView(doc, DEFAULT_PAGE_ID);
    expect(first.order).toEqual(["a", "b"]);
    expect(first.objects.a).toBe(doc.objects.a);
    expect(pageView(doc, "pb").order).toEqual(["c"]);
    expect(pageView(doc, "pc").order).toEqual([]);
    // Made once per document and page; a page that isn't there is the first.
    expect(pageView(doc, "pb")).toBe(pageView(doc, "pb"));
    expect(pageView(doc, "gone")).toBe(first);
    expect(currentPageId(doc, "gone")).toBe(DEFAULT_PAGE_ID);
    // Every object is on exactly one page.
    const all = pagesOf(doc).flatMap((p) => pageObjectIds(doc, p.id));
    expect([...all].sort()).toEqual([...doc.order].sort());
  });

  it("a view keeps an id like __proto__ as an id", () => {
    const doc = { ...documentOf([rect("__proto__", "pb"), rect("a")]), pages: lesson().pages };
    expect(Object.keys(pageView(doc, "pb").objects)).toEqual(["__proto__"]);
  });

  it("moves between pages by number, next, previous, first and last, and not past the ends", () => {
    const doc = lesson();
    const id = (to: Parameters<typeof pageTarget>[2], from = DEFAULT_PAGE_ID) => pageTarget(doc, from, to)?.id ?? null;
    expect(id("next")).toBe("pb");
    expect(id("next", "pc")).toBeNull();
    expect(id("previous", "pb")).toBe(DEFAULT_PAGE_ID);
    expect(id("previous")).toBeNull();
    expect(id("first", "pc")).toBe(DEFAULT_PAGE_ID);
    expect(id("last")).toBe("pc");
    expect(id(3)).toBe("pc");
    expect(id(0)).toBeNull();
    expect(id(4)).toBeNull();
    expect(id(1.5)).toBeNull();
  });

  it("stamps what is added with the page it is added to, and leaves the default page as nothing", () => {
    const add: Command = { type: "add", entries: [{ object: rect("n") }, { object: rect("m", "pc") }] };
    const stamped = stampPage(add, "pb");
    expect(stamped.type === "add" && stamped.entries.map((e) => e.object.page)).toEqual(["pb", "pc"]);
    expect(stampPage(add, DEFAULT_PAGE_ID)).toBe(add);
    const batch: Command = { type: "batch", commands: [add, { type: "delete", ids: ["a"] }] };
    const inBatch = stampPage(batch, "pb");
    expect(inBatch.type === "batch" && inBatch.commands[1]).toBe(batch.commands[1]);
    expect(stampPage({ type: "delete", ids: ["a"] }, "pb")).toEqual({ type: "delete", ids: ["a"] });
  });
});

describe("validation", () => {
  it("reads pages and each object's page, drops a page too long a name, and refuses a repeated id", () => {
    const doc = validateDocument(JSON.parse(JSON.stringify(lesson())));
    expect(json(doc)).toEqual(json(lesson()));
    expect(doc.objects.c!.page).toBe("pb");
    const long = validatePages([{ id: "x", name: "n".repeat(PAGE_NAME_MAX + 20) }]);
    expect(long![0]!.name).toHaveLength(PAGE_NAME_MAX);
    expect(() =>
      validatePages([
        { id: "x", name: "" },
        { id: "x", name: "" },
      ]),
    ).toThrow(/twice/);
    expect(() => validatePages([{ id: "", name: "" }])).toThrow(/empty/);
    expect(() => validatePages("pages")).toThrow(/list/);
    expect(() => validatePages([{ id: 1, name: "" }])).toThrow(/text/);
    expect(() => validatePages(Array.from({ length: PAGES_MAX + 1 }, (_, i) => ({ id: `p${i}`, name: "" })))).toThrow(
      /more than/,
    );
  });

  it("reads a board saved with just the default page as having none", () => {
    const doc = validateDocument({ ...documentOf([rect("a")]), pages: [{ id: DEFAULT_PAGE_ID, name: "" }] });
    expect("pages" in doc).toBe(false);
  });

  it("ignores a page that isn't text, and an empty one", () => {
    const doc = validateDocument({ ...documentOf([{ ...rect("a"), page: "" }, rect("b")]) });
    expect(doc.objects.a!.page).toBeUndefined();
    expect(() => validateDocument({ ...documentOf([{ ...rect("a"), page: 3 } as unknown as DocObject]) })).toThrow();
  });
});

describe("page commands", () => {
  const apply = (doc: WorkspaceDocument, cmd: Command) => applyCommand(doc, cmd);
  /** Applies the command and its inverse: the document comes back exactly. */
  function roundTrip(doc: WorkspaceDocument, cmd: Command) {
    const done = apply(doc, cmd);
    expect(done.changed).toBe(true);
    const back = apply(done.doc, done.inverse);
    expect(json(back.doc)).toEqual(json(doc));
    return done.doc;
  }

  it("adds a page at a place or last, and undoes it", () => {
    const doc = lesson();
    expect(pagesOf(roundTrip(doc, { type: "addPage", page: { id: "pd", name: "" } })).map((p) => p.id)).toEqual([
      DEFAULT_PAGE_ID,
      "pb",
      "pc",
      "pd",
    ]);
    expect(
      pagesOf(roundTrip(doc, { type: "addPage", page: { id: "pd", name: "" }, index: 1 })).map((p) => p.id),
    ).toEqual([DEFAULT_PAGE_ID, "pd", "pb", "pc"]);
    expect(
      pagesOf(roundTrip(doc, { type: "addPage", page: { id: "pd", name: "" }, index: -5 })).map((p) => p.id)[0],
    ).toBe("pd");
  });

  it("adds a second page to a board with none, and undoing goes back to none", () => {
    const old = documentOf([rect("a")]);
    const added = roundTrip(old, { type: "addPage", page: { id: "pb", name: "Next" } });
    expect(pagesOf(added).map((p) => p.id)).toEqual([DEFAULT_PAGE_ID, "pb"]);
    expect("pages" in apply(added, { type: "deletePage", id: "pb" }).doc).toBe(false);
  });

  it("refuses a page with a taken id, a long name, or past the most", () => {
    const doc = lesson();
    expect(() => apply(doc, { type: "addPage", page: { id: "pb", name: "" } })).toThrow(CommandError);
    expect(() => apply(doc, { type: "addPage", page: { id: "pd", name: "n".repeat(PAGE_NAME_MAX + 1) } })).toThrow(
      CommandError,
    );
    expect(() => apply(doc, { type: "addPage", page: { id: "", name: "" } })).toThrow(CommandError);
    const full = withPages(
      emptyDocument(),
      Array.from({ length: PAGES_MAX }, (_, i) => ({ id: `p${i}`, name: "" })),
    );
    expect(() => apply(full, { type: "addPage", page: { id: "more", name: "" } })).toThrow(/at most/);
  });

  it("deletes a page with everything on it, and undo brings both back where they were", () => {
    const doc = lesson();
    const done = apply(doc, { type: "deletePage", id: DEFAULT_PAGE_ID });
    expect(done.doc.order).toEqual(["c"]);
    expect(pagesOf(done.doc).map((p) => p.id)).toEqual(["pb", "pc"]);
    expect(json(apply(done.doc, done.inverse).doc)).toEqual(json(doc));
    roundTrip(doc, { type: "deletePage", id: "pb" });
    roundTrip(doc, { type: "deletePage", id: "pc" });
  });

  it("lets go of what a frame on a deleted page held, and a link to a graph on it", () => {
    const frame = createFrame({ position: { x: 0, y: 0 }, size: { width: 50, height: 50 }, id: "f" });
    const doc: WorkspaceDocument = {
      ...documentOf([{ ...frame, page: "pb" }, { ...rect("in", "pb"), frameId: "f" }, rect("out")]),
      pages: lesson().pages,
    };
    const done = roundTrip(doc, { type: "deletePage", id: "pb" });
    expect(done.order).toEqual(["out"]);
  });

  it("refuses to delete the last page or one that isn't there", () => {
    expect(() => apply(documentOf([rect("a")]), { type: "deletePage", id: DEFAULT_PAGE_ID })).toThrow(/last page/);
    expect(() => apply(lesson(), { type: "deletePage", id: "nope" })).toThrow(CommandError);
  });

  it("takes only the page, leaving what names it, when asked (the undo of adding a page that objects name)", () => {
    // Two objects name a page that was gone: they were shown on the first page.
    const doc: WorkspaceDocument = {
      ...documentOf([rect("a", "pz"), rect("b")]),
      pages: [
        { id: "pb", name: "" },
        { id: "pc", name: "" },
      ],
    };
    expect(pageOf(doc, doc.objects.a!)).toBe("pb");
    const added = apply(doc, { type: "addPage", page: { id: "pz", name: "" } });
    expect(pageObjectIds(added.doc, "pz")).toEqual(["a"]);
    const back = apply(added.doc, added.inverse);
    expect(back.doc.order).toEqual(["a", "b"]);
    expect(json(back.doc)).toEqual(json(doc));
  });

  it("names a page, and takes the name off", () => {
    const doc = lesson();
    expect(pageName(roundTrip(doc, { type: "renamePage", id: "pb", name: "Practice" }), "pb")).toBe("Practice");
    expect(pageName(roundTrip(doc, { type: "renamePage", id: DEFAULT_PAGE_ID, name: "" }), DEFAULT_PAGE_ID)).toBe(
      "Page 1",
    );
    expect(apply(doc, { type: "renamePage", id: "pb", name: "" }).changed).toBe(false);
    expect(() => apply(doc, { type: "renamePage", id: "nope", name: "x" })).toThrow(CommandError);
    expect(() => apply(doc, { type: "renamePage", id: "pb", name: "n".repeat(PAGE_NAME_MAX + 1) })).toThrow(
      CommandError,
    );
  });

  it("renaming the only page keeps the name, and an empty name takes it back to a board with none", () => {
    const old = documentOf([rect("a")]);
    const named = roundTrip(old, { type: "renamePage", id: DEFAULT_PAGE_ID, name: "Lesson" });
    expect(named.pages).toEqual([{ id: DEFAULT_PAGE_ID, name: "Lesson" }]);
    expect("pages" in apply(named, { type: "renamePage", id: DEFAULT_PAGE_ID, name: "" }).doc).toBe(false);
  });

  it("moves a page to a place, and not past the ends", () => {
    const doc = lesson();
    expect(pagesOf(roundTrip(doc, { type: "movePage", id: "pc", index: 0 })).map((p) => p.id)).toEqual([
      "pc",
      DEFAULT_PAGE_ID,
      "pb",
    ]);
    expect(pagesOf(roundTrip(doc, { type: "movePage", id: DEFAULT_PAGE_ID, index: 99 })).map((p) => p.id)).toEqual([
      "pb",
      "pc",
      DEFAULT_PAGE_ID,
    ]);
    expect(apply(doc, { type: "movePage", id: "pb", index: 1 }).changed).toBe(false);
    expect(() => apply(doc, { type: "movePage", id: "nope", index: 0 })).toThrow(CommandError);
  });

  it("is made of new ids that don't repeat", () => {
    expect(newPage().id).not.toBe(newPage().id);
    expect(newPage("Name").name).toBe("Name");
  });
});

describe("pages in a store", () => {
  function setup() {
    const store = createWorkspaceStore(lesson());
    return { store, actions: createActions(store) };
  }

  it("shows the first page, and what's drawn goes on the page being looked at", () => {
    const { store, actions } = setup();
    expect(shownDoc(store.getState()).order).toEqual(["a", "b"]);
    actions.goToPage(2);
    expect(shownDoc(store.getState()).order).toEqual(["c"]);
    const added = actions.addShape({ kind: "rectangle", position: { x: 1, y: 1 } });
    expect(store.getState().doc.objects[added.id]!.page).toBe("pb");
    expect(shownDoc(store.getState()).order).toEqual(["c", added.id]);
    // On the default page, nothing is written: the same as a board saved before pages.
    actions.goToPage("first");
    const first = actions.addShape({ kind: "rectangle", position: { x: 1, y: 1 } });
    expect(store.getState().doc.objects[first.id]!.page).toBeUndefined();
    // The same through every other way of adding: applyChanges (the canvas) and pasted copies.
    actions.goToPage(3);
    actions.applyChanges([{ kind: "add", object: rect("drawn") }]);
    expect(store.getState().doc.objects.drawn!.page).toBe("pc");
    actions.undo();
    expect(store.getState().doc.objects.drawn).toBeUndefined();
  });

  it("changes the page without changing the board, selecting nothing on the new page", () => {
    const { store, actions } = setup();
    const before = store.getState().doc;
    actions.select(["a"]);
    expect(actions.goToPage("next")?.id).toBe("pb");
    expect(store.getState().doc).toBe(before);
    expect(store.getState().selection).toEqual([]);
    expect(store.getState().past).toHaveLength(0);
    expect(actions.goToPage(9)).toBeNull();
    expect(actions.goToPage("pc")?.id).toBe("pc");
    expect(actions.goToPage("last")?.id).toBe("pc");
    expect(actions.goToPage("next")).toBeNull();
    expect(store.getState().setPage("nope")).toBe(false);
  });

  it("adds a page after this one and goes to it, in one undo step", () => {
    const { store, actions } = setup();
    actions.goToPage(2);
    const page = actions.addPage("Practice")!;
    expect(pagesOf(store.getState().doc).map((p) => p.id)).toEqual([DEFAULT_PAGE_ID, "pb", page.id, "pc"]);
    expect(currentPageId(store.getState().doc, store.getState().page)).toBe(page.id);
    expect(store.getState().past).toHaveLength(1);
    expect(store.getState().lastEvent?.label).toBe("Added page 3");
    actions.undo();
    // The page is gone, so the page shown is the first.
    expect(currentPageId(store.getState().doc, store.getState().page)).toBe(DEFAULT_PAGE_ID);
    actions.redo();
    expect(pagesOf(store.getState().doc)).toHaveLength(4);
  });

  it("deletes the page being looked at and goes to the next, and undo brings back the page and its work", () => {
    const { store, actions } = setup();
    actions.goToPage(2);
    expect(actions.deletePage()).toBe(true);
    expect(pagesOf(store.getState().doc).map((p) => p.id)).toEqual([DEFAULT_PAGE_ID, "pc"]);
    expect(store.getState().doc.objects.c).toBeUndefined();
    expect(currentPageId(store.getState().doc, store.getState().page)).toBe("pc");
    actions.undo();
    expect(store.getState().doc.objects.c).toBeDefined();
    expect(pagesOf(store.getState().doc)).toHaveLength(3);
    // The last page can't be deleted.
    const lone = createActions(createWorkspaceStore(documentOf([rect("a")])));
    expect(lone.deletePage()).toBe(false);
  });

  it("deleting the last page of the list goes to the one before", () => {
    const { store, actions } = setup();
    actions.goToPage("last");
    expect(actions.deletePage()).toBe(true);
    expect(currentPageId(store.getState().doc, store.getState().page)).toBe("pb");
  });

  it("names and moves pages", () => {
    const { store, actions } = setup();
    expect(actions.renamePage("  Practice  ", "pb")).toBe(true);
    expect(pageName(store.getState().doc, "pb")).toBe("Practice");
    expect(store.getState().lastEvent?.label).toBe("Named Page 2 “Practice”");
    expect(actions.renamePage("Practice", "pb")).toBe(false);
    expect(actions.movePage(1, "pc")).toBe(true);
    expect(pagesOf(store.getState().doc)[0]!.id).toBe("pc");
    expect(actions.renamePage("x", "nope")).toBe(false);
    expect(actions.movePage(1, "nope")).toBe(false);
  });

  it("a stacking change on one page leaves the others where they were", () => {
    const store = createWorkspaceStore({
      ...documentOf([rect("a"), rect("c", "pb"), rect("b"), rect("d", "pb")]),
      pages: lesson().pages,
    });
    const actions = createActions(store);
    // The view of page 1 reports a, b: send b to the back.
    actions.applyChanges([{ kind: "reorder", order: ["b", "a"] }]);
    expect(store.getState().doc.order).toEqual(["b", "c", "a", "d"]);
    expect(shownDoc(store.getState()).order).toEqual(["b", "a"]);
    expect(pageObjectIds(store.getState().doc, "pb")).toEqual(["c", "d"]);
  });

  it("clearing the board leaves one empty page", () => {
    const { store, actions } = setup();
    actions.goToPage(2);
    expect(actions.clear()).toBe(true);
    expect(store.getState().doc.order).toEqual([]);
    expect("pages" in store.getState().doc).toBe(false);
  });

  it("a page deleted on another device while it is looked at shows the first", () => {
    const { store, actions } = setup();
    actions.goToPage(3);
    store.getState().execute({ type: "deletePage", id: "pc" }, "elsewhere");
    expect(currentPageId(store.getState().doc, store.getState().page)).toBe(DEFAULT_PAGE_ID);
    expect(shownDoc(store.getState()).order).toEqual(["a", "b"]);
  });

  it("keeps the Y.Doc and the document the same through add, rename, move, delete and undo", () => {
    const { store, actions } = setup();
    const same = () => {
      const { doc, ydoc } = store.getState();
      expect(json(doc)).toEqual(json(fromYDoc(ydoc)));
      expect([...pagesMapOf(ydoc).keys()].sort()).toEqual(doc.pages ? doc.pages.map((p) => p.id).sort() : []);
      expect(Object.keys(doc.objects)).toHaveLength(objectsOf(ydoc).size);
    };
    same();
    actions.addPage("New");
    same();
    actions.renamePage("Renamed", "pb");
    same();
    actions.movePage(1, "pb");
    same();
    actions.deletePage("pc");
    same();
    for (let i = 0; i < 5; i++) {
      actions.undo();
      same();
    }
    for (let i = 0; i < 5; i++) {
      actions.redo();
      same();
    }
  });
});
