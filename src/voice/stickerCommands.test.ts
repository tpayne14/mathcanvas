// "add a sticker well done", said or typed: only on a board that offers stickers (Phase 3, Q4c).
import { describe, expect, it } from "vitest";
import { createWorkspace } from "../doc/workspace";
import { STICKER_ITEMS, addItemsFor, matchAddItems } from "../ui/addObject";
import { STICKER_KINDS, STICKER_WORDS } from "../doc/stickers";
import { boardCommand } from "./commands";
import { runBoardCommand, type BoardContext } from "./boardCommands";

function board(stickers: boolean) {
  const workspace = createWorkspace();
  const ctx = { workspace, canvas: null, stickers, editOnBoard: () => {} } as unknown as BoardContext;
  const say = (text: string) => {
    const parsed = boardCommand([text]);
    if (parsed?.kind !== "command") throw new Error(`not a command: ${text}`);
    return runBoardCommand(parsed.command, ctx);
  };
  const all = () => Object.values(workspace.store.getState().doc.objects);
  return { say, all };
}

describe("stickers said aloud", () => {
  it("adds each one by its words, on a board that offers them", () => {
    for (const kind of STICKER_KINDS) {
      const { say, all } = board(true);
      expect(say(`add a sticker ${STICKER_WORDS[kind].toLowerCase()}`)).toMatchObject({ ok: true });
      expect(all()).toMatchObject([{ type: "sticker", sticker: kind }]);
    }
  });

  it("takes the words first too, and asks which when none is said", () => {
    const { say, all } = board(true);
    expect(say("add a good effort sticker")).toMatchObject({ ok: true });
    expect(say("add a sticker")).toMatchObject({ ok: false, message: expect.stringContaining("Say which") });
    expect(all()).toHaveLength(1);
  });

  it("isn't offered on a board without them", () => {
    const { say, all } = board(false);
    expect(say("add a sticker well done")).toMatchObject({ ok: false });
    expect(all()).toHaveLength(0);
  });

  it("leaves a sticky note alone", () => {
    const { say, all } = board(true);
    say("add a sticky note");
    expect(all()).toMatchObject([{ type: "note" }]);
  });
});

describe("stickers in the + menu", () => {
  it("are not among the free app's rows, for a student or a teacher", () => {
    for (const teacher of [true, false])
      expect(matchAddItems(addItemsFor(teacher), "sticker").filter((i) => i.kind === "sticker")).toEqual([]);
  });

  it("are one row for each, found by their words", () => {
    expect(STICKER_ITEMS.map((i) => i.label)).toEqual(Object.values(STICKER_WORDS));
    expect(matchAddItems(STICKER_ITEMS, "good effort")[0]?.sticker).toBe("goodEffort");
  });
});
