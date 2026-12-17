import { describe, expect, it } from "vitest";
import { boardCommand, withAddRepaired } from "./commands";
import { geometryCommand } from "./geometryCommands";
import { graphingCommand } from "./graphingCommands";

const board = (...heard: string[]) => {
  const r = boardCommand(heard);
  return r?.kind === "command" ? r.command : r;
};

describe("T46: 'at', 'and', 'ad' and 'had' heard for 'add' at the start of a command", () => {
  it.each(["at", "and", "ad", "had", "And", "AT"])("%s a graph is add a graph", (word) => {
    expect(board(`${word} a graph`)).toEqual(board("add a graph"));
    expect(board(`${word} a graph`)).toMatchObject({ kind: "addGraph" });
  });

  it.each([
    ["and a note", "add a note"],
    ["had a page", "add a page"],
    ["at a new page", "add a new page"],
    ["and a rectangle", "add a rectangle"],
    ["ad a calculator", "add a calculator"],
  ])("%s works like %s", (said, meant) => {
    expect(board(said)).toEqual(board(meant));
    expect(board(said)).not.toBeNull();
  });

  it("only changes the first word, and only when an object follows", () => {
    expect(withAddRepaired("and a graph")).toBe("add a graph");
    expect(withAddRepaired("solve x and y")).toBeNull();
    expect(withAddRepaired("point at 3")).toBeNull();
    expect(withAddRepaired("at 3")).toBeNull();
    expect(withAddRepaired("add a graph")).toBeNull();
    expect(withAddRepaired("had enough")).toBeNull();
  });

  it("leaves other commands and dictation alone", () => {
    expect(board("solve x and y")).toMatchObject({ kind: "solve" });
    expect(board("and a banana")).toBeNull();
    expect(board("point at 3")).toBeNull();
    expect(board("at 3")).toBeNull();
  });

  it("works in Geometry and Graphing modes as well", () => {
    const g = (said: string) => {
      const r = geometryCommand([said]);
      return r?.kind === "command" ? r.command : r;
    };
    // Whatever "add a point" does there, the confusion does the same.
    expect(g("and a point")).toEqual(g("add a point"));
    const line = (said: string) => {
      const r = graphingCommand([said], false);
      return r?.kind === "command" ? r.command : r;
    };
    expect(line("and a point at 1, 2")).toEqual(line("add a point at 1, 2"));
    expect(line("and a point at 1, 2")).not.toBeNull();
  });

  it("takes the first guess that parses, whichever the recognizer ranks higher", () => {
    expect(board("and the cat", "and a graph")).toMatchObject({ kind: "addGraph" });
  });
});
