import { describe, expect, it } from "vitest";
import type { Question } from "../../../../shared/questions";
import { boardAddress, helpBoard } from "../boards/device";
import { parsePath, pathOf } from "../router";
import { answerWords } from "./answerWords";
import { answerOrder, wallTiles } from "./wall";

const roster = [
  { id: "a", name: "Cleo" },
  { id: "b", name: "Ada" },
  { id: "c", name: "Bo" },
];
const live = (id: string, more: Partial<{ here: boolean; stuck: boolean; answer: { text: string } | null }> = {}) => ({
  id,
  here: true,
  stuck: false,
  answer: null,
  ...more,
});

describe("the wall", () => {
  it("puts those stuck first, then sorts by name, and says who is away", () => {
    const tiles = wallTiles(roster, [{ studentId: "a", workId: "w" }], [live("a", { stuck: true }), live("b")]);
    expect(tiles.map((t) => [t.name, t.presence, t.workId])).toEqual([
      ["Cleo", "stuck", "w"],
      ["Ada", "here", null],
      ["Bo", "away", null],
    ]);
  });

  it("counts a hidden page as away, stuck or not", () => {
    expect(wallTiles(roster, [], [live("c", { here: false, stuck: true })])[1]).toMatchObject({ presence: "away" });
  });

  it("keeps answers in the order they came", () => {
    const answered = (id: string) => live(id, { answer: { text: "x" } });
    const first = answerOrder([], [answered("c")]);
    expect(answerOrder(first, [answered("a"), answered("c")])).toEqual(["c", "a"]);
    expect(answerOrder(["c", "a"], [answered("a"), live("c")])).toEqual(["a"]);
  });

  it("says an answer in words", () => {
    const question: Question = {
      id: "q",
      prompt: "?",
      points: null,
      type: "choice",
      several: false,
      choices: [{ id: "y", text: "Yes" }],
    };
    expect(answerWords(question, { chosen: ["y"] })).toBe("Yes");
    expect(answerWords(question, { text: "Four" })).toBe("Four");
  });
});

describe("the live screens' addresses", () => {
  it("reads and writes them", () => {
    for (const route of [
      { name: "live", classId: "c1" },
      { name: "live-board", classId: "c1", workId: "w1" },
    ] as const)
      expect(parsePath(pathOf(route))).toEqual(route);
    expect(parsePath("/class/c1/live/w1/more")).toEqual({ name: "not-found" });
  });

  it("sends a teacher's help to its own layer of the student's work", () => {
    expect(boardAddress("t", helpBoard("w1"))).toEqual({ path: "work/w1", as: "t", clocks: true, layer: "help" });
  });
});
