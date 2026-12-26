import { afterEach, describe, expect, it } from "vitest";
import { linksOf } from "../doc/connections";
import { createEquation, createTable } from "../doc/factories";
import { liveDoc, shownDoc } from "../doc/pages";
import { reconcile, tileCountsOf } from "../doc/tilePieces";
import { NO_TILES, pagesOf, type TileCounts, type Tiles } from "../doc/types";
import { useSettings } from "../settings/settings";
import { createWorkspace } from "../doc/workspace";
import { findObjects, runBoardCommand, type BoardContext } from "./boardCommands";
import { boardCommand } from "./commands";

function board() {
  const { store, actions } = createWorkspace();
  const at = { x: 0, y: 0 };
  const g1 = actions.addGraph({ position: at, functions: ["y=2x+1"] });
  const eq = actions.addEquation({ latex: "x^2+3x=10", position: at });
  const g2 = actions.addGraph({ position: at, functions: ["y=x^2"] });
  const text = actions.addText({ text: "The slope is 2", position: at });
  const rect = actions.addShape({ kind: "rectangle", position: at });
  const line = actions.addGraph({ position: at, functions: ["x>3"] });
  return {
    doc: () => store.getState().doc,
    ids: { g1: g1.id, eq: eq.id, g2: g2.id, text: text.id, rect: rect.id, line: line.id },
  };
}

describe("finding what a student named", () => {
  const { doc, ids } = board();
  it.each([
    ["graph 1", "g1"],
    ["Graph one", "g1"],
    ["graph to", "g2"],
    ["the second graph", "g2"],
    ["the last graph", "g2"],
    ["graph number 2", "g2"],
    ["the equation", "eq"],
    ["equation 1", "eq"],
    ["x squared plus 3x equals 10", "eq"],
    ["y equals x squared", "g2"],
    ["the slope is 2", "text"],
    ["the slope", "text"],
    ["the text box", "text"],
    ["rectangle 1", "rect"],
    ["the box", "rect"],
    ["number line 1", "line"],
    ["the number line", "line"],
  ] as const)("“%s”", (spoken, key) => {
    expect(findObjects(doc(), spoken)).toEqual({ ids: [ids[key]] });
  });

  it.each([
    ["the graph", "There are 2 graphs. Say which one, like “the first graph” or “the last graph”."],
    ["the third graph", "There are only 2 graphs."],
    ["the circle", "There's no oval on the board."],
    ["the elephant", "Couldn't find “the elephant” on the board."],
  ])("“%s” says why it can't", (spoken, error) => {
    expect(findObjects(doc(), spoken)).toEqual({ error });
  });
});

const left = (o: unknown) => tileCountsOf(o as Tiles).left;
const right = (o: unknown) => tileCountsOf(o as Tiles).right;
const six = (c: Partial<TileCounts>): TileCounts => ({ ...NO_TILES, ...c });

describe("algebra tiles by voice and the command box", () => {
  const setup = () => {
    const workspace = createWorkspace();
    const ctx = { workspace, canvas: null, openTiles: () => {} } as unknown as BoardContext;
    const say = (text: string) => {
      const parsed = boardCommand([text]);
      if (parsed?.kind !== "command") throw new Error(`not a command: ${text}`);
      return runBoardCommand(parsed.command, ctx);
    };
    const sets = () => {
      const doc = workspace.store.getState().doc;
      return doc.order.map((id) => doc.objects[id]!).filter((o) => o.type === "tiles");
    };
    return { workspace, say, sets };
  };

  it("makes a set with the tiles in it when there is none, as one undo step", () => {
    const { workspace, say, sets } = setup();
    const result = say("add two x tiles");
    expect(result).toMatchObject({ ok: true });
    expect(sets()).toHaveLength(1);
    expect(sets()[0]).toMatchObject({ label: "Algebra tiles 1" });
    expect(left(sets()[0])).toEqual(six({ x: 2 }));
    expect(workspace.store.getState().selection).toEqual([sets()[0]!.id]);
    workspace.actions.undo();
    expect(sets()).toHaveLength(0);
  });

  it("makes a set when an equation is selected and there are no tiles yet", () => {
    const { workspace, say, sets } = setup();
    const [equation] = workspace.actions.addObjects([createEquation({ position: { x: 0, y: 0 }, latex: "2x+3=7" })]);
    workspace.actions.select([equation!.id]);
    expect(say("add two x tiles")).toMatchObject({ ok: true });
    expect(sets()).toHaveLength(1);
    expect(left(sets()[0])).toEqual(six({ x: 2 }));
    // With a set on the board, another object selected is still refused: it is not clear which set is meant.
    workspace.actions.select([equation!.id]);
    expect(say("add two x tiles")).toMatchObject({ ok: false, message: expect.stringContaining("Select the tiles") });
  });

  it("adds to and takes from the selected set, and says what it adds up to", () => {
    const { say, sets } = setup();
    say("add an x squared tile");
    const result = say("add three negative ones");
    expect(result).toMatchObject({ ok: true, message: expect.stringContaining("Together: x squared minus 3") });
    expect(left(sets()[0])).toEqual(six({ xx: 1, negOne: 3 }));
    say("remove a negative one tile");
    expect(left(sets()[0])).toEqual(six({ xx: 1, negOne: 2 }));
    expect(say("remove five x tiles")).toEqual({ ok: false, message: "There are no x tiles to take away." });
  });

  it("removes the zero pairs that touch, and says when none do", () => {
    const { say, sets, workspace } = setup();
    say("add an x tile");
    say("add a negative x tile");
    say("add one tile");
    // Added tiles are put apart: nothing touches, so nothing goes.
    expect(say("remove zero pairs")).toEqual({ ok: true, message: "No zero pairs are touching", announce: true });
    expect(left(sets()[0])).toEqual(six({ x: 1, negX: 1, one: 1 }));
    // Move the negative x tile against the x tile: now they touch.
    const mat = sets()[0]!;
    const [pos, neg] = Object.entries(mat.pieces).filter(([, p]) => p.kind === "x");
    workspace.actions.update(
      mat.id,
      { pieces: { ...mat.pieces, [neg![0]]: { ...neg![1], x: pos![1].x, y: pos![1].y + 1 } } },
      "Move",
    );
    expect(say("remove zero pairs")).toMatchObject({ ok: true });
    expect(left(sets()[0])).toEqual(six({ one: 1 }));
    expect(say("remove zero pairs")).toMatchObject({ message: "No zero pairs are touching" });
  });

  it("asks which set when there are two and none is selected, and finds one by name", () => {
    const { workspace, say, sets } = setup();
    say("add tiles");
    say("add tiles");
    workspace.actions.select([]);
    expect(say("add an x tile")).toMatchObject({ ok: false });
    expect(say("select algebra tiles 2")).toMatchObject({ ok: true });
    expect(say("add an x tile")).toMatchObject({ ok: true });
    expect(sets().map((s) => left(s).x)).toEqual([0, 1]);
  });
});

describe("the equation mat by voice and the command box", () => {
  const setup = () => {
    const workspace = createWorkspace();
    const ctx = { workspace, canvas: null, openTiles: () => {} } as unknown as BoardContext;
    const say = (text: string) => {
      const parsed = boardCommand([text]);
      if (parsed?.kind !== "command") throw new Error(`not a command: ${text}`);
      return runBoardCommand(parsed.command, ctx);
    };
    const state = () => workspace.store.getState();
    const mats = () =>
      state()
        .doc.order.map((id) => state().doc.objects[id]!)
        .filter((o) => o.type === "tiles");
    const equations = () =>
      state()
        .doc.order.map((id) => state().doc.objects[id]!)
        .filter((o) => o.type === "equation");
    return { workspace, say, mats, equations, state };
  };

  it("makes a mat from the equation, then solves 2x + 3 = 7 by checked moves, one undo step each", () => {
    const { workspace, say, mats } = setup();
    const eq = workspace.actions.addEquation({ latex: "2x+3=7", position: { x: 0, y: 0 } });
    workspace.actions.select([eq.id]);
    expect(say("make a mat from the equation")).toMatchObject({ ok: true });
    expect(mats()).toHaveLength(1);
    expect(Object.values(workspace.store.getState().doc.links ?? {})).toEqual([
      { from: { object: eq.id }, to: { object: mats()[0]!.id } },
    ]);
    expect(left(mats()[0])).toEqual(six({ x: 2, one: 3 }));
    expect(right(mats()[0])).toEqual(six({ one: 7 }));
    expect(say("remove three one tiles from both sides")).toMatchObject({ ok: true });
    expect(left(mats()[0])).toEqual(six({ x: 2 }));
    expect(right(mats()[0])).toEqual(six({ one: 4 }));
    // The equation follows the tiles at once, in the same undo step.
    expect(workspace.store.getState().doc.objects[eq.id]).toMatchObject({ latex: "2x=4" });
    expect(say("split into 2 equal groups")).toMatchObject({ ok: true });
    expect(left(mats()[0])).toEqual(six({ x: 1 }));
    expect(right(mats()[0])).toEqual(six({ one: 2 }));
    expect(workspace.store.getState().doc.objects[eq.id]).toMatchObject({ latex: "x=2" });
    expect(say("write the mat as an equation")).toMatchObject({
      ok: true,
      message: expect.stringContaining("already"),
    });
    workspace.actions.undo();
    expect(workspace.store.getState().doc.objects[eq.id]).toMatchObject({ latex: "2x=4" });
    expect(left(mats()[0])).toEqual(six({ x: 2 }));
    expect(right(mats()[0])).toEqual(six({ one: 4 }));
  });

  it("says why a move can't be done, and changes nothing", () => {
    const { workspace, say, mats } = setup();
    const eq = workspace.actions.addEquation({ latex: "2x+3=7", position: { x: 0, y: 0 } });
    workspace.actions.select([eq.id]);
    say("make a mat from the equation");
    expect(say("remove an x tile from both sides")).toMatchObject({ ok: false });
    expect(say("add two x tiles")).toMatchObject({ ok: false, message: expect.stringContaining("which side") });
    const m = mats()[0] as Tiles;
    workspace.actions.update(m.id, {
      pieces: reconcile(m, { left: left(m), right: six({ one: 8 }) }).pieces,
    });
    expect(say("split into 2 equal groups")).toMatchObject({ ok: false });
    expect(left(mats()[0])).toEqual(six({ x: 2, one: 3 }));
    expect(right(mats()[0])).toEqual(six({ one: 8 }));
  });

  it("sets an empty mat up one side at a time, and writes it as a new equation", () => {
    const { say, mats, equations, state } = setup();
    expect(say("make an equation mat")).toMatchObject({ ok: true });
    expect(right(mats()[0])).toEqual(NO_TILES);
    say("add two x tiles to the left side");
    say("add four one tiles to the right side");
    expect(say("write the mat as an equation")).toMatchObject({ ok: true });
    expect(equations()).toHaveLength(1);
    expect(equations()[0]).toMatchObject({ latex: "2x=4" });
    expect(Object.values(state().doc.links ?? {})).toHaveLength(1);
    // Linked, the equation follows the mat: a second time there is no other equation.
    say("split into 2 equal groups");
    say("write the mat as an equation");
    expect(equations()).toHaveLength(1);
    expect(equations()[0]).toMatchObject({ latex: "x=2" });
  });

  it("keeps a mat following its equation, and says why an equation can't be tiled", () => {
    const { workspace, say, mats } = setup();
    const eq = workspace.actions.addEquation({ latex: "2x+3=7", position: { x: 0, y: 0 } });
    workspace.actions.select([eq.id]);
    say("make a mat from the equation");
    say("remove three one tiles from both sides");
    workspace.actions.select([mats()[0]!.id]);
    expect(say("update the mat from the equation")).toMatchObject({
      ok: true,
      message: expect.stringContaining("already"),
    });
    expect(left(mats()[0])).toEqual(six({ x: 2 }));
    expect(right(mats()[0])).toEqual(six({ one: 4 }));
    // Typing an equation tiles can't show pauses the link: the mat keeps its tiles.
    workspace.actions.setLatex(eq.id, "x/2=1");
    expect(left(mats()[0])).toEqual(six({ x: 2 }));
    expect(say("update the mat from the equation")).toMatchObject({ ok: false });
  });
});

describe("the X-box by voice and the command box", () => {
  const setup = () => {
    const workspace = createWorkspace();
    const ctx = { workspace, canvas: null, openTiles: () => {} } as unknown as BoardContext;
    const say = (text: string) => {
      const parsed = boardCommand([text]);
      if (parsed?.kind !== "command") throw new Error(`not a command: ${text}`);
      return runBoardCommand(parsed.command, ctx);
    };
    const state = () => workspace.store.getState();
    const boxes = () =>
      state()
        .doc.order.map((id) => state().doc.objects[id]!)
        .filter((o) => o.type === "xbox");
    return { workspace, say, boxes, state };
  };

  it("is made from the selected equation, filled in box by box with each check said, and written back", () => {
    const { workspace, say, boxes, state } = setup();
    const eq = workspace.actions.addEquation({ latex: "x^2+5x+6=0", position: { x: 0, y: 0 } });
    workspace.actions.select([eq.id]);
    expect(say("make an x box")).toMatchObject({ ok: true });
    expect(boxes()[0]).toMatchObject({ a: 1, b: 5, c: 6, entries: {}, equation: eq.id });
    expect(say("x box hint")).toMatchObject({ ok: true, message: expect.stringContaining("Multiply") });
    expect(say("x box product 5")).toMatchObject({ ok: true, message: expect.stringContaining("Not yet") });
    expect(say("x box product 6")).toMatchObject({ ok: true, message: expect.stringContaining("Right") });
    expect(say("x box sum 5")).toMatchObject({ ok: true });
    expect(say("write the factored form")).toMatchObject({ ok: false, message: expect.stringContaining("Not yet") });
    expect(say("x box factors 2 and 3")).toMatchObject({
      ok: true,
      message: expect.stringContaining("All four boxes are right"),
    });
    expect(say("write the factored form")).toMatchObject({ ok: true });
    expect(state().doc.objects[eq.id]).toMatchObject({ latex: "(x+2)(x+3)=0" });
    workspace.actions.undo();
    expect(state().doc.objects[eq.id]).toMatchObject({ latex: "x^2+5x+6=0" });
  });

  it("changes a box one at a time, from empty and from a number, and into the negatives", () => {
    const { say, boxes } = setup();
    say("x box for x squared plus 5 x plus 6");
    say("x box top add 1");
    say("x box top add 1");
    expect(boxes()[0]).toMatchObject({ entries: { top: 2 } });
    say("x box top take away 3");
    expect(boxes()[0]).toMatchObject({ entries: { top: -1 } });
    expect(say("x box left add 2")).toMatchObject({ ok: true, message: expect.stringContaining("Left box") });
    expect(boxes()[0]).toMatchObject({ entries: { top: -1, left: 2 } });
  });

  it("is made from a quadratic that was said, and writes a new equation when none is linked", () => {
    const { say, boxes, state } = setup();
    expect(say("x box for x squared minus x minus 12")).toMatchObject({ ok: true });
    expect(boxes()[0]).toMatchObject({ a: 1, b: -1, c: -12 });
    say("x box product negative 12");
    say("x box sum negative 1");
    say("x box factors negative 4 and 3");
    expect(say("write the factored form")).toMatchObject({ ok: true });
    const eq = state()
      .doc.order.map((id) => state().doc.objects[id]!)
      .find((o) => o.type === "equation");
    expect(eq).toMatchObject({ latex: "(x-4)(x+3)=0" });
    expect(boxes()[0]).toMatchObject({ equation: eq!.id });
  });

  it("says why an equation can't be factored, and what to select", () => {
    const { workspace, say } = setup();
    expect(say("x box hint")).toMatchObject({ ok: false, message: expect.stringContaining("no X-box") });
    expect(say("make an x box")).toMatchObject({ ok: false });
    const eq = workspace.actions.addEquation({ latex: "2x+3=7", position: { x: 0, y: 0 } });
    workspace.actions.select([eq.id]);
    expect(say("make an x box")).toMatchObject({ ok: false });
  });

  it("explains a quadratic that does not factor with whole numbers", () => {
    const { say } = setup();
    say("x box for x squared plus x plus 1");
    say("x box product 1");
    say("x box sum 1");
    expect(say("x box hint")).toMatchObject({ message: expect.stringContaining("quadratic formula") });
  });
});

describe("pages by voice and the command box", () => {
  const setup = () => {
    const workspace = createWorkspace();
    const ctx = { workspace, canvas: null, openTiles: () => {} } as unknown as BoardContext;
    const say = (text: string) => {
      const parsed = boardCommand([text]);
      if (parsed?.kind !== "command") throw new Error(`not a command: ${text}`);
      return runBoardCommand(parsed.command, ctx);
    };
    const shown = () => shownDoc(workspace.store.getState());
    return { workspace, say, shown };
  };

  it("adds pages, goes between them by number and name, and says where it is", () => {
    const { workspace, say, shown } = setup();
    workspace.actions.addText({ text: "First", position: { x: 0, y: 0 } });
    expect(say("add a page")).toMatchObject({
      ok: true,
      message: expect.stringContaining("Page 2 of 2, nothing on it"),
    });
    workspace.actions.addText({ text: "Second", position: { x: 0, y: 0 } });
    expect(shown().order).toHaveLength(1);
    expect(say("first page")).toMatchObject({ ok: true, message: "Page 1 of 2, 1 thing" });
    expect(shown().order).toHaveLength(1);
    expect((shown().objects[shown().order[0]!] as { text: string }).text).toBe("First");
    expect(say("go to page 2")).toMatchObject({ ok: true, message: "Page 2 of 2, 1 thing" });
    expect(say("next page")).toEqual({ ok: false, message: "That's the last page." });
    expect(say("go to page 7")).toEqual({ ok: false, message: "There is no page 7. This board has 2 pages." });
    expect(say("previous page")).toMatchObject({ ok: true });
    expect(say("previous page")).toEqual({ ok: false, message: "That's the first page." });
  });

  it("names a page, and says the name on arriving", () => {
    const { say } = setup();
    say("add a page");
    expect(say("rename this page to Warm-up")).toMatchObject({ ok: true });
    expect(say("first page")).toMatchObject({ message: "Page 1 of 2, nothing on it" });
    expect(say("last page")).toMatchObject({ message: "Warm-up, page 2 of 2, nothing on it" });
    expect(say("rename this page to Warm-up")).toMatchObject({ ok: false });
  });

  it("names a page by its number, in one undo step, and refuses a page the board doesn't have", () => {
    const { workspace, say } = setup();
    say("add a page");
    say("add a page");
    expect(say("rename page 2 to Warm-up")).toMatchObject({ ok: true });
    expect(pagesOf(workspace.store.getState().doc).map((p) => p.name)).toEqual(["", "Warm-up", ""]);
    // The page being looked at (3) is still the one shown.
    expect(say("rename page 9 to Nope")).toEqual({ ok: false, message: "This board has no page 9. It has 3." });
    workspace.store.getState().undo();
    expect(pagesOf(workspace.store.getState().doc).map((p) => p.name)).toEqual(["", "", ""]);
  });

  it("deletes the page being looked at, says undo brings it back, and refuses the last page", () => {
    const { workspace, say } = setup();
    expect(say("delete this page")).toEqual({ ok: false, message: "A board always keeps at least one page." });
    say("add a page");
    workspace.actions.addText({ text: "Gone", position: { x: 0, y: 0 } });
    const done = say("delete this page");
    expect(done).toMatchObject({ ok: true, message: expect.stringContaining("Say undo to bring it back") });
    expect(workspace.store.getState().doc.order).toHaveLength(0);
    workspace.actions.undo();
    expect(workspace.store.getState().doc.order).toHaveLength(1);
  });

  it("reads the page, with where it is, when there is more than one", () => {
    const { workspace, say } = setup();
    workspace.actions.addText({ text: "Hello", position: { x: 0, y: 0 } });
    const spoken: string[] = [];
    const ctx = { workspace, canvas: null, read: (text: string) => spoken.push(text) } as unknown as BoardContext;
    runBoardCommand({ kind: "read", what: "board" }, ctx);
    expect(spoken[0]).toMatch(/^The board has 1 object\./);
    say("add a page");
    workspace.actions.addText({ text: "Second page", position: { x: 0, y: 0 } });
    runBoardCommand({ kind: "read", what: "board" }, ctx);
    expect(spoken[1]).toMatch(/^Page 2 of 2\. The page has 1 object\./);
    expect(spoken[1]).toContain("Second page");
    expect(spoken[1]).not.toContain("Hello");
  });

  it("finds and selects only what is on this page", () => {
    const { workspace, say } = setup();
    workspace.actions.addShape({ kind: "rectangle", position: { x: 0, y: 0 } });
    say("add a page");
    expect(say("select all")).toMatchObject({ ok: false });
    workspace.actions.addShape({ kind: "ellipse", position: { x: 0, y: 0 } });
    expect(say("select all")).toMatchObject({ ok: true });
    expect(workspace.store.getState().selection).toHaveLength(1);
  });
});

describe("the locked background by voice and the command box", () => {
  const setup = () => {
    const workspace = createWorkspace();
    const spoken: string[] = [];
    const ctx = { workspace, canvas: null, read: (t: string) => spoken.push(t) } as unknown as BoardContext;
    const say = (text: string) => {
      const parsed = boardCommand([text]);
      if (parsed?.kind !== "command") throw new Error(`not a command: ${text}`);
      return runBoardCommand(parsed.command, ctx);
    };
    const sheet = workspace.actions.addShape({ kind: "rectangle", position: { x: 0, y: 0 } });
    workspace.actions.rename(sheet.id, "Graph paper");
    workspace.actions.addText({ text: "Mine", position: { x: 10, y: 10 } });
    const live = () => liveDoc(workspace.store.getState());
    return { workspace, say, spoken, sheet, live };
  };
  const mode = (m: "student" | "teacher") => useSettings.getState().update({ mode: m });
  afterEach(() => mode("student"));

  it("is for a teacher: a student is told to switch, and nothing changes", () => {
    const { workspace, say, sheet } = setup();
    mode("student");
    workspace.actions.select([sheet.id]);
    expect(say("edit the background")).toMatchObject({ ok: false, message: expect.stringContaining("Teacher") });
    expect(say("edit the background")).toMatchObject({ ok: false });
    expect(workspace.store.getState().doc.objects[sheet.id]!.onBackground).toBeUndefined();
  });

  it("a background set up by code leaves what a student reaches; a teacher unlocks it and locks it again", () => {
    const { workspace, say, sheet, live } = setup();
    mode("teacher");
    workspace.actions.setBackground([sheet.id], true);
    expect(workspace.store.getState().doc.objects[sheet.id]!.onBackground).toBe(true);
    expect(live().order).not.toContain(sheet.id);
    expect(say("select all")).toMatchObject({ ok: true });
    expect(workspace.store.getState().selection).not.toContain(sheet.id);
    expect(say("edit the background")).toMatchObject({ ok: true });
    expect(live().order).toContain(sheet.id);
    expect(say("lock the background")).toMatchObject({ ok: true });
    expect(say("lock the background")).toMatchObject({ ok: true, message: expect.stringContaining("already") });
  });

  it("has no command to put things on the background or take them off", () => {
    expect(boardCommand(["put this on the background"])).toBeNull();
    expect(boardCommand(["take this off the background"])).toBeNull();
  });

  it("reads the background, and says what is on it, to anyone", () => {
    const { workspace, say, spoken, sheet } = setup();
    expect(say("read the background")).toMatchObject({ ok: true, message: "This page has nothing on its background." });
    workspace.actions.setBackground([sheet.id], true);
    expect(say("show the background")).toMatchObject({ ok: true, message: "Background: Graph paper" });
    expect(spoken).toEqual(["Background: Graph paper"]);
    // The board reading says there is a worksheet, and does not read it as an object.
    say("read this");
    runBoardCommand({ kind: "read", what: "board" }, {
      workspace,
      canvas: null,
      read: (t: string) => spoken.push(t),
    } as unknown as BoardContext);
    const board = spoken[spoken.length - 1]!;
    expect(board).toContain("This page has a worksheet behind it");
    expect(board).toContain("The board has 1 object");
    expect(board).not.toContain("Graph paper");
  });

  it("finds by name only what is not on the background", () => {
    const { workspace, say, sheet } = setup();
    workspace.actions.setBackground([sheet.id], true);
    expect(say("select graph paper")).toMatchObject({ ok: false });
  });

  it("won't delete a page with a locked background until a teacher unlocks it", () => {
    const { workspace, say, sheet } = setup();
    say("add a page");
    say("first page");
    workspace.actions.setBackground([sheet.id], true);
    expect(say("delete this page")).toMatchObject({ ok: false, message: expect.stringContaining("locked background") });
    expect(pagesOf(workspace.store.getState().doc)).toHaveLength(2);
    mode("teacher");
    say("edit the background");
    expect(say("delete this page")).toMatchObject({ ok: true });
  });

  it("adds a template to the background, or to a new page, for a teacher, and tells its structure", () => {
    const { workspace, say, live } = setup();
    mode("student");
    expect(say("add graph paper")).toMatchObject({ ok: false, message: expect.stringContaining("Teacher") });
    mode("teacher");
    const before = live().order.length;
    expect(say("add the frayer model template")).toMatchObject({
      ok: true,
      message: expect.stringContaining("definition, characteristics, examples, non-examples"),
    });
    expect(live().order).toHaveLength(before);
    expect(say("read the background")).toMatchObject({
      message: "Background: Frayer model: definition, characteristics, examples, non-examples",
    });
    expect(say("new page with cornell notes")).toMatchObject({ ok: true });
    expect(pagesOf(workspace.store.getState().doc)).toHaveLength(2);
    expect(live().order).toEqual([]);
    expect(say("read the background")).toMatchObject({
      message: "Background: Cornell notes: cue column, notes, summary",
    });
  });
});

describe("connecting by voice and the command box (Track N)", () => {
  const setup = () => {
    const workspace = createWorkspace();
    const ctx = { workspace, canvas: null, openTiles: () => {} } as unknown as BoardContext;
    const at = { x: 0, y: 0 };
    workspace.actions.addGraph({ position: at, functions: ["y=2x+1", "y=x^2"] });
    workspace.actions.addEquation({ latex: "y=3x", position: at });
    workspace.actions.addObjects([
      createTable({
        position: at,
        cells: [
          ["x", "y", "z"],
          ["", "", ""],
        ],
      }),
    ]);
    const say = (text: string) => {
      const parsed = boardCommand([text]);
      if (parsed?.kind !== "command") throw new Error(`not a command: ${text}`);
      return runBoardCommand(parsed.command, ctx);
    };
    return { workspace, say, links: () => linksOf(workspace.store.getState().doc) };
  };

  it("connects an equation to a graph, a function to a column, and a column to a graph, each as said", () => {
    const { say, links } = setup();
    expect(say("connect equation 1 to graph 1")).toMatchObject({ ok: true });
    expect(say("connect graph 1 function 2 to table 1 column y")).toMatchObject({ ok: true });
    expect(say("plot table 1 column z on graph 1")).toMatchObject({ ok: true });
    expect(links()).toHaveLength(3);
  });

  it("says why a pair can't be connected, and what it couldn't find", () => {
    const { say, links } = setup();
    expect(say("connect equation 1 to table 1 column y")).toMatchObject({ ok: false });
    expect(say("connect graph 1 function 3 to table 1 column y")).toEqual({
      ok: false,
      message: "Graph 1 has no function 3.",
    });
    expect(say("connect graph 1 function 1 to table 1 column q")).toMatchObject({
      ok: false,
      message: expect.stringContaining("no column “q”"),
    });
    expect(links()).toHaveLength(0);
  });

  it("disconnects a point, and says when it isn't connected", () => {
    const { say, links } = setup();
    expect(say("disconnect table 1 column y")).toMatchObject({ ok: false });
    say("plot table 1 column y on graph 1");
    expect(links()).toHaveLength(1);
    expect(say("disconnect table 1 column y")).toMatchObject({ ok: true });
    expect(links()).toHaveLength(0);
  });
});

describe("color commands by voice and the command box (owner follow-up, 17 December 2026)", () => {
  const setup = () => {
    const workspace = createWorkspace();
    const ctx = { workspace, canvas: null, openTiles: () => {} } as unknown as BoardContext;
    const say = (text: string) => {
      const parsed = boardCommand([text]);
      if (parsed?.kind !== "command") throw new Error(`not a command: ${text}`);
      return runBoardCommand(parsed.command, ctx);
    };
    const at = { x: 0, y: 0 };
    const rect = workspace.actions.addShape({ kind: "rectangle", position: at });
    const text = workspace.actions.addText({ text: "Hi", position: at });
    const note = workspace.actions.addNote({ position: at });
    const graph = workspace.actions.addGraph({ position: at, functions: ["y=x"] });
    const geo = workspace.actions.addGeometry({ position: at });
    const get = (id: string) => workspace.store.getState().doc.objects[id]!;
    return { workspace, say, rect, text, note, graph, geo, get };
  };

  it("colors the selected shape, then a text, as one undo step each, and says what changed", () => {
    const { workspace, say, rect, text, get } = setup();
    workspace.actions.select([rect.id]);
    expect(say("make it red")).toEqual({ ok: true, message: "Colored Rectangle 1 red", announce: false });
    expect(get(rect.id).style.stroke).toBe("#e03131");
    workspace.actions.select([rect.id, text.id]);
    expect(say("color it blue")).toMatchObject({ ok: true, message: "Colored 2 objects blue" });
    expect(get(text.id).style.stroke).toBe("#1971c2");
    workspace.actions.undo();
    expect(get(text.id).style.stroke).not.toBe("#1971c2");
    expect(get(rect.id).style.stroke).toBe("#e03131");
  });

  it("colors a sticky note with its own colors and a geometry's shapes with any", () => {
    const { workspace, say, note, geo, get } = setup();
    workspace.actions.select([note.id]);
    expect(say("make it pink")).toMatchObject({ ok: true });
    expect(get(note.id)).toMatchObject({ color: "pink" });
    expect(say("make it red")).toEqual({
      ok: false,
      message: "A sticky note can't be red. Its colors are yellow, pink, blue, green, orange, purple.",
    });
    // A geometry with no shapes has no color to change.
    workspace.actions.select([geo.id]);
    expect(say("make it red")).toMatchObject({ ok: false, message: expect.stringContaining("Nothing selected") });
  });

  it("answers politely when nothing is selected, nothing can take a color, or the color is unknown", () => {
    const { workspace, say, rect, graph, note } = setup();
    // With one note on the board and nothing selected, "make it pink" means that note; so take it away here.
    workspace.actions.remove([note.id]);
    workspace.actions.select([]);
    expect(say("make it red")).toMatchObject({ ok: false, message: expect.stringContaining("Select something first") });
    workspace.actions.select([graph.id]);
    expect(say("make it green")).toMatchObject({ ok: false, message: expect.stringContaining("Nothing selected") });
    workspace.actions.select([rect.id]);
    expect(say("color it banana")).toEqual({
      ok: false,
      message: expect.stringContaining("I don't know the color “banana”"),
    });
    expect(say("make it red")).toMatchObject({ ok: true });
    expect(say("make it red")).toEqual({ ok: true, message: "Already red", announce: false });
  });
});

describe("a student's test that turns the calculator and hints off", () => {
  const setup = (rules: { noCalculator?: boolean; noHints?: boolean }, workspace = createWorkspace()) => {
    const ctx = { workspace, canvas: null, ...rules } as unknown as BoardContext;
    const say = (text: string) => {
      const parsed = boardCommand([text]);
      if (parsed?.kind !== "command") throw new Error(`not a command: ${text}`);
      return runBoardCommand(parsed.command, ctx);
    };
    const count = (type: string) =>
      Object.values(workspace.store.getState().doc.objects).filter((o) => o.type === type).length;
    return { say, count };
  };

  it("refuses a calculator, said or typed, and a sum that would add one", () => {
    const { say, count } = setup({ noCalculator: true });
    const off = { ok: false, message: "Your teacher has turned the calculator off." };
    expect(say("add a calculator")).toEqual(off);
    expect(say("calculate 3 times 4")).toEqual(off);
    expect(count("calculator")).toBe(0);
  });

  it("doesn't work a calculator already on the board, until it is turned on again", () => {
    const workspace = createWorkspace();
    setup({}, workspace).say("add a calculator");
    const off = { ok: false, message: "Your teacher has turned the calculator off." };
    const { say, count } = setup({ noCalculator: true }, workspace);
    expect(say("calculate 3 times 4")).toEqual(off);
    expect(say("clear the calculator")).toEqual(off);
    expect(count("calculator")).toBe(1);
    expect(setup({}, workspace).say("calculate 3 times 4")).toMatchObject({ ok: true });
  });

  it("gives no X-box hint, and says so", () => {
    const { say } = setup({ noHints: true });
    expect(say("make an x box for x squared plus 5x plus 6")).toMatchObject({
      ok: true,
      message: expect.not.stringContaining("Multiply"),
    });
    expect(say("x box hint")).toEqual({ ok: false, message: "Your teacher turned hints off." });
  });

  it("shows and hides the teacher's marks in class work, and only there", () => {
    const asked: boolean[] = [];
    const work = setup({ teacherMarks: (show: boolean) => (asked.push(show), "Done.") } as never);
    expect(work.say("hide marks")).toMatchObject({ ok: true, message: "Done." });
    expect(work.say("show the marks")).toMatchObject({ ok: true });
    expect(asked).toEqual([false, true]);
    expect(setup({}).say("hide marks")).toEqual({ ok: false, message: "Your teacher's marks are only in class work." });
  });

  it('tells the teacher "I\'m stuck" in class work, and only there', () => {
    const said: boolean[] = [];
    const work = setup({ stuck: (on: boolean) => (said.push(on), "Asked.") } as never);
    expect(work.say("I'm stuck")).toMatchObject({ ok: true, message: "Asked." });
    expect(work.say("I'm not stuck any more")).toMatchObject({ ok: true });
    expect(said).toEqual([true, false]);
    expect(setup({}).say("I'm stuck")).toEqual({
      ok: false,
      message: "Asking your teacher for help is only in class work.",
    });
  });

  it("changes nothing without a keeper", () => {
    const { say } = setup({});
    expect(say("make an x box for x squared plus 5x plus 6")).toMatchObject({ ok: true });
    expect(say("x box hint")).toMatchObject({ ok: true, message: expect.stringContaining("Multiply") });
  });
});

describe("read board with a teacher's marks and a student's work drawn with the board", () => {
  const made = (text: string) => {
    const other = createWorkspace();
    other.actions.addText({ text, position: { x: 0, y: 0 } });
    return other.store.getState().doc;
  };
  const read = (spoken: string, extra: Partial<BoardContext>) => {
    const workspace = createWorkspace();
    workspace.actions.addText({ text: "My own words", position: { x: 0, y: 0 } });
    let said = "";
    const ctx = { workspace, canvas: null, read: (t: string) => (said = t), ...extra } as unknown as BoardContext;
    const parsed = boardCommand([spoken]);
    if (parsed?.kind !== "command") throw new Error(`not a command: ${spoken}`);
    runBoardCommand(parsed.command, ctx);
    return said;
  };

  it("says the board's own objects, then the teacher's marks", () => {
    const said = read("read the board", { over: made("Check line 2") });
    expect(said).toContain("My own words");
    expect(said).toMatch(/My own words[\s\S]*Your teacher's marks: .*Check line 2/);
  });

  it("says a student's locked work as the List names it, to the teacher", () => {
    const said = read("read the board", { under: made("Their answer"), over: made("Nice") });
    expect(said).toMatch(/My own words[\s\S]*The student's work: [\s\S]*Your teacher's marks: /);
  });

  it("adds nothing when nothing is drawn with the board", () => {
    expect(read("read the board", {})).not.toContain("teacher");
  });
});
