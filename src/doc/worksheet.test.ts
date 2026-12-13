import { describe, expect, it } from "vitest";
import { createActions } from "./actions";
import { backdropDoc, backgroundSpeech, pageAnnouncement } from "./pages";
import { createWorkspaceStore } from "./store";
import { pagesOf } from "./types";
import { validateDocument } from "./validate";
import {
  SHEET_BOARD_WIDTH,
  WORKSHEET_ALT_MAX,
  WORKSHEET_MAX_BYTES,
  WORKSHEET_MAX_SHEETS,
  sheetAlt,
  sheetSize,
  worksheetPageName,
  worksheetRefusal,
  type Sheet,
} from "./worksheet";

const sheet = (text = "", width = 1224, height = 1584): Sheet => ({
  src: "data:image/png;base64,iVBORw0KGgo=",
  width,
  height,
  text,
});
const pdf = { name: "w.pdf", type: "application/pdf", size: 1000 };

describe("what a worksheet file may be", () => {
  it("takes a PDF or a picture", () => {
    expect(worksheetRefusal(pdf)).toBeNull();
    expect(worksheetRefusal({ name: "w.png", type: "image/png", size: 10 })).toBeNull();
    expect(worksheetRefusal({ name: "noType.PDF", type: "", size: 10 })).toBeNull();
  });
  it("refuses anything else, a file too big and a PDF with too many pages, each with its reason", () => {
    expect(worksheetRefusal({ name: "a.docx", type: "application/msword", size: 10 })).toMatch(
      /isn't a PDF or a picture/,
    );
    expect(worksheetRefusal({ ...pdf, size: WORKSHEET_MAX_BYTES + 1 })).toMatch(/too big.*25 MB/);
    expect(worksheetRefusal(pdf, WORKSHEET_MAX_SHEETS)).toBeNull();
    expect(worksheetRefusal(pdf, WORKSHEET_MAX_SHEETS + 1)).toMatch(/has 31 pages.*up to 30/);
  });
});

describe("a sheet on the board", () => {
  it("names its page from its number", () => expect(worksheetPageName(3)).toBe("Worksheet p. 3"));
  it("is drawn at most SHEET_BOARD_WIDTH wide in its own proportions, and never stretched", () => {
    expect(sheetSize(1224, 1584)).toEqual({ width: SHEET_BOARD_WIDTH, height: 1056 });
    expect(sheetSize(400, 300)).toEqual({ width: 400, height: 300 });
    expect(sheetSize(0, 0)).toEqual({ width: 1, height: 1 });
  });
  it("keeps its words as the description, tidied, and cut at a word when long", () => {
    expect(sheetAlt("  Solve\n  for   x. ")).toBe("Solve for x.");
    expect(sheetAlt("")).toBe("");
    const long = sheetAlt("word ".repeat(1000));
    expect(long.length).toBeLessThanOrEqual(WORKSHEET_ALT_MAX + 2);
    expect(long.endsWith(" …")).toBe(true);
    expect(long).not.toMatch(/wor\s…$/);
  });
});

describe("bringing a worksheet in", () => {
  it("makes a page for each sheet after this one, each with its sheet on the locked background, in one undo step", () => {
    const store = createWorkspaceStore();
    const actions = createActions(store);
    const added = actions.addWorksheet([sheet("Solve 2x = 4"), sheet("")]);
    expect(added).toHaveLength(2);
    let state = store.getState();
    const pages = pagesOf(state.doc);
    expect(pages.map((p) => p.name)).toEqual(["", "Worksheet p. 1", "Worksheet p. 2"]);
    expect(state.page).toBe(pages[1]!.id);
    for (const [i, picture] of added!.entries()) {
      expect(picture).toMatchObject({ type: "image", onBackground: true, page: pages[i + 1]!.id });
      expect(validateDocument(JSON.parse(JSON.stringify(state.doc)))).toBeTruthy();
    }
    expect(added![0]).toMatchObject({ alt: "Solve 2x = 4" });
    expect(added![1]).toMatchObject({ alt: "" });
    // Read aloud: the page says it has a worksheet behind it.
    expect(pageAnnouncement(state.doc, pages[1]!.id)).toContain("Worksheet p. 1");
    // Read aloud: the background says what the sheet says, and a sheet with no words is told by its name.
    store.getState().setPage(pages[1]!.id);
    expect(backgroundSpeech(backdropDoc(store.getState())!)).toBe("Background: Worksheet p. 1: Solve 2x = 4");
    store.getState().setPage(pages[2]!.id);
    expect(backgroundSpeech(backdropDoc(store.getState())!)).toBe("Background: Worksheet p. 2");
    state.undo();
    state = store.getState();
    expect(pagesOf(state.doc)).toHaveLength(1);
    expect(state.doc.order).toHaveLength(0);
    state.redo();
    expect(pagesOf(store.getState().doc)).toHaveLength(3);
  });

  it("numbers pages from the PDF's own number, and refuses none, too many, or more pages than a board can have", () => {
    const actions = createActions(createWorkspaceStore());
    expect(actions.addWorksheet([sheet()], { firstSheet: 7 })).toHaveLength(1);
    expect(actions.addWorksheet([])).toBeNull();
    expect(actions.addWorksheet(Array.from({ length: WORKSHEET_MAX_SHEETS + 1 }, () => sheet()))).toBeNull();
    for (let i = 0; i < 3; i++) actions.addWorksheet(Array.from({ length: WORKSHEET_MAX_SHEETS }, () => sheet()));
    expect(actions.addWorksheet(Array.from({ length: WORKSHEET_MAX_SHEETS }, () => sheet()))).toBeNull();
  });
});
