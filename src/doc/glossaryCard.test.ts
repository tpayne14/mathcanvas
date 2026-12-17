import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { describe as describeObject, readAloudText } from "./describe";
import { createGlossaryCard } from "./factories";
import { displayName, typeName } from "./naming";
import { styleParts } from "./style";
import {
  GLOSSARY_CARD_DEFAULT_FONT_SIZE,
  GLOSSARY_CARD_DEFAULT_WIDTH,
  GLOSSARY_CARD_MAX_WIDTH,
  GLOSSARY_CARD_MIN_WIDTH,
  type GlossaryCard,
} from "./types";
import { validateObject } from "./validate";
import { createWorkspace } from "./workspace";
import { runBoardCommand, type BoardContext } from "../voice/boardCommands";
import { glossaryCardLayout, localBox } from "../canvas/svg/drawing";
import { resizeBy, resizeChange, sidesOf } from "../canvas/svg/resizing";
import { GLOSSARY } from "../math/glossary";
import { searchGlossary } from "../ui/glossary/glossaryState";
import { boardCommand } from "../voice/commands";

const at = { x: 10, y: 20 };

describe("a glossary card (Phase 2, P14)", () => {
  it("starts at the usual width and size, with its own ink", () => {
    const c = createGlossaryCard({ position: at, term: "slope" });
    expect(c).toMatchObject({
      type: "glossaryCard",
      term: "slope",
      width: GLOSSARY_CARD_DEFAULT_WIDTH,
      fontSize: GLOSSARY_CARD_DEFAULT_FONT_SIZE,
    });
    expect(styleParts(c)).toEqual({ stroke: true, fill: false, width: false });
  });

  it("is named and described by its word, its meaning and where it is, for a screen reader", () => {
    const c = createGlossaryCard({ position: at, term: "slope" });
    expect(typeName(c)).toBe("Glossary card");
    expect(displayName(c)).toBe("Glossary card: slope");
    expect(describeObject(c)).toMatch(/^Glossary card: slope, at \(10, 20\)\. slope\. /);
    expect(readAloudText(c)).toMatch(/^Glossary card: slope\. .*Example|^Glossary card: slope\. /);
    expect(readAloudText(c)).toContain("The line");
  });

  it("says so, and stays, when its word isn't in the glossary any more", () => {
    const c = createGlossaryCard({ position: at, term: "zzz" });
    expect(describeObject(c)).toContain("This word isn't in the glossary any more");
    expect(readAloudText(c)).toContain("isn't in the glossary any more");
    const laid = glossaryCardLayout(c);
    expect(laid.entry).toBeUndefined();
    expect(laid.picture).toBeNull();
    expect(laid.blocks.map((b) => b.kind)).toEqual(["heading", "missing"]);
    expect(laid.blocks[1]!.lines.join(" ")).toContain("isn't in the glossary any more");
  });

  it("lays out a heading, the meaning, the example and a picture in one column that fits its width", () => {
    for (const entry of GLOSSARY) {
      const c = createGlossaryCard({ position: at, term: entry.word });
      const laid = glossaryCardLayout(c);
      expect(laid.blocks.map((b) => b.kind)).toEqual(["heading", "body", "label", "body"]);
      expect(laid.picture).not.toBeNull();
      expect(laid.picture!.x + laid.picture!.width).toBeLessThanOrEqual(laid.width - laid.padding + 0.001);
      expect(laid.height).toBeGreaterThan(laid.picture!.y + laid.picture!.height);
      // Nothing is under 14.
      for (const b of laid.blocks) expect(b.size).toBeGreaterThanOrEqual(14);
      const box = localBox(c);
      expect([box.maxX, box.maxY]).toEqual([laid.width, laid.height]);
    }
  });

  it("gets taller as the writing gets bigger or the card narrower", () => {
    const base = createGlossaryCard({ position: at, term: "slope" });
    const h = (c: GlossaryCard) => glossaryCardLayout(c).height;
    expect(h({ ...base, fontSize: 32 })).toBeGreaterThan(h(base));
    expect(h({ ...base, width: GLOSSARY_CARD_MIN_WIDTH })).toBeGreaterThan(h(base));
  });

  it("is checked when a board is loaded: a missing width and size become the usual, a width is kept in range, an unknown word is kept", () => {
    const c = createGlossaryCard({ id: "c", position: at, term: "slope" });
    expect(validateObject(JSON.parse(JSON.stringify(c)), "c")).toEqual(c);
    const { width: _w, fontSize: _f, ...bare } = c;
    expect(validateObject(JSON.parse(JSON.stringify(bare)), "c")).toMatchObject({
      width: GLOSSARY_CARD_DEFAULT_WIDTH,
      fontSize: GLOSSARY_CARD_DEFAULT_FONT_SIZE,
    });
    expect(validateObject({ ...c, width: 5 }, "c")).toMatchObject({ width: GLOSSARY_CARD_MIN_WIDTH });
    expect(validateObject({ ...c, width: 99999 }, "c")).toMatchObject({ width: GLOSSARY_CARD_MAX_WIDTH });
    expect(validateObject({ ...c, term: "nonsense" }, "c")).toMatchObject({ term: "nonsense" });
    expect(() => validateObject({ ...c, term: 3 }, "c")).toThrow();
  });

  it("is added, its word changed (one undo step), and resized by its sides only", () => {
    const { actions, store } = createWorkspace();
    const c = actions.addGlossaryCard({ term: "slope", position: at });
    const card = () => store.getState().doc.objects[c.id] as GlossaryCard;
    expect(actions.setGlossaryTerm(c.id, "vertex")).toBe(true);
    expect(card().term).toBe("vertex");
    actions.undo();
    expect(card().term).toBe("slope");
    expect(actions.setGlossaryTerm("nope", "vertex")).toBe(false);
    expect(actions.setFontSize(c.id, 24)).toBe(true);
    expect(card().fontSize).toBe(24);
    expect(sidesOf(card())).toEqual(["e", "w"]);
    const wider = resizeChange(card(), resizeBy(card(), 2, { x: 600, y: 300 }, true));
    expect(wider).toMatchObject({ kind: "update" });
  });
});

describe("the glossary card's word search (P14)", () => {
  it("lists words that start with what was typed first, then those that have it, then by meaning, six at most", () => {
    expect(searchGlossary("slo")[0]!.word).toBe("slope");
    const all = searchGlossary("");
    expect(all).toHaveLength(6);
    const results = searchGlossary("e");
    expect(results.length).toBeLessThanOrEqual(6);
    // Words starting with e come before words that only have an e in them.
    const firstInside = results.findIndex((r) => !r.word.startsWith("e") && !r.also.some((a) => a.startsWith("e")));
    const lastStart = results.map((r) => r.word.startsWith("e")).lastIndexOf(true);
    if (firstInside >= 0 && lastStart >= 0) expect(lastStart).toBeLessThan(firstInside);
    expect(searchGlossary("zzzzqq")).toEqual([]);
    // Short forms count: "terms" for "term".
    expect(searchGlossary("like")[0]!.word).toBe("like terms");
    // A word found only in a meaning.
    expect(searchGlossary("multiplies").map((r) => r.word)).toContain("coefficient");
  });
});

describe("glossary cards by voice and the command box (P14)", () => {
  function board() {
    const workspace = createWorkspace();
    const opened: unknown[][] = [];
    const ctx = {
      workspace,
      canvas: null,
      read() {},
      openGlossaryCardPicker: (...args: unknown[]) => opened.push(args),
    } as unknown as BoardContext;
    const run = (command: Parameters<typeof runBoardCommand>[0]) => runBoardCommand(command, ctx);
    const cards = () =>
      Object.values(workspace.store.getState().doc.objects).filter((o): o is GlossaryCard => o.type === "glossaryCard");
    return { workspace, run, opened, cards };
  }

  it("is understood from what is said", () => {
    const cmd = (text: string) => (boardCommand([text]) as { command?: unknown } | null)?.command;
    expect(cmd("add a glossary card for slope")).toEqual({ kind: "addGlossaryCard", word: "slope" });
    expect(cmd("add a glossary card")).toEqual({ kind: "addGlossaryCard", word: "" });
    expect(cmd("new glossary card about the vertex")).toEqual({ kind: "addGlossaryCard", word: "vertex" });
    expect(cmd("change the word")).toEqual({ kind: "glossaryCardWord", word: "" });
    expect(cmd("change the word to vertex")).toEqual({ kind: "glossaryCardWord", word: "vertex" });
    expect(cmd("make the glossary card bold")).toEqual({ kind: "glossaryCardFormat", format: "bold" });
    expect(cmd("make the card underlined")).toEqual({ kind: "glossaryCardFormat", format: "underline" });
    // The glossary and the sticky note are still theirs.
    expect(cmd("open the glossary")).toEqual({ kind: "glossary", word: "" });
    expect(cmd("add a note")).toMatchObject({ kind: "addNote" });
  });

  it("adds a card for a word it knows, and opens the picker for no word or an unknown one", () => {
    const { run, opened, cards } = board();
    expect(run({ kind: "addGlossaryCard", word: "slope" })).toMatchObject({ ok: true });
    expect(cards().map((c) => c.term)).toEqual(["slope"]);
    run({ kind: "addGlossaryCard", word: "" });
    run({ kind: "addGlossaryCard", word: "banana" });
    expect(cards()).toHaveLength(1);
    expect(opened).toEqual([
      [{ kind: "new" }, ""],
      [{ kind: "new" }, "banana"],
    ]);
  });

  it("changes the selected card's word, or opens the picker, and toggles its formatting", () => {
    const { workspace, run, opened, cards } = board();
    expect(run({ kind: "glossaryCardWord", word: "vertex" })).toMatchObject({ ok: false });
    run({ kind: "addGlossaryCard", word: "slope" });
    run({ kind: "glossaryCardWord", word: "vertex" });
    expect(cards()[0]!.term).toBe("vertex");
    run({ kind: "glossaryCardWord", word: "" });
    expect(opened).toEqual([[{ kind: "change", id: cards()[0]!.id }, ""]]);
    workspace.actions.select([cards()[0]!.id]);
    run({ kind: "glossaryCardFormat", format: "bold" });
    expect(cards()[0]!.bold).toBe(true);
    run({ kind: "glossaryCardFormat", format: "bold" });
    expect(cards()[0]!.bold).toBeFalsy();
    workspace.actions.undo();
    expect(cards()[0]!.bold).toBe(true);
  });

  it("is chosen by name as a glossary card", () => {
    const { workspace, run } = board();
    workspace.actions.addText({ text: "t", position: at });
    run({ kind: "addGlossaryCard", word: "root" });
    run({ kind: "select", target: { by: "name", name: "glossary card" } });
    const picked = workspace.store.getState().selection.map((id) => workspace.store.getState().doc.objects[id]!.type);
    expect(picked).toEqual(["glossaryCard"]);
  });
});

describe("any board with glossary cards survives being saved and loaded", () => {
  it("keeps every card exactly", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...GLOSSARY.map((e) => e.word), "gone"),
        fc.integer({ min: 14, max: 60 }),
        (term, fontSize) => {
          const c = createGlossaryCard({ id: "c", position: at, term, fontSize });
          expect(validateObject(JSON.parse(JSON.stringify(c)), "c")).toEqual(c);
        },
      ),
    );
  });
});
