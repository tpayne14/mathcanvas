import { describe, expect, it } from "vitest";
import { parseTileVoice } from "./tileVoice";

describe("what can be said in the tile mode", () => {
  it("reads the gestures", () => {
    expect(parseTileVoice("Rotate it.")).toEqual({ kind: "turn" });
    expect(parseTileVoice("turn them")).toEqual({ kind: "turn" });
    expect(parseTileVoice("flip it")).toEqual({ kind: "flip" });
    expect(parseTileVoice("delete it")).toEqual({ kind: "delete" });
    expect(parseTileVoice("take away the selected tiles")).toEqual({ kind: "delete" });
    expect(parseTileVoice("done")).toEqual({ kind: "done" });
  });
  it("reads selecting", () => {
    expect(parseTileVoice("select all tiles")).toEqual({ kind: "selectAll" });
    expect(parseTileVoice("select none")).toEqual({ kind: "selectNone" });
    expect(parseTileVoice("select the x tile")).toEqual({ kind: "select", tile: "x" });
    expect(parseTileVoice("select all the negative x squared tiles")).toEqual({
      kind: "select",
      tile: "xx",
      sign: "negative",
    });
    expect(parseTileVoice("select the 1 tiles")).toEqual({ kind: "select", tile: "one" });
    expect(parseTileVoice("select the n tiles", "n")).toEqual({ kind: "select", tile: "x" });
  });
  it("reads moving a tile", () => {
    expect(parseTileVoice("move the x tile next to the x squared tile")).toEqual({
      kind: "moveNext",
      what: { tile: "x" },
      to: { tile: "xx" },
    });
    expect(parseTileVoice("put the negative 1 tile on the right side")).toEqual({
      kind: "moveSide",
      what: { tile: "one", sign: "negative" },
      zone: "right",
    });
    expect(parseTileVoice("move the 1 tile to the left of the negative x tile")).toEqual({
      kind: "moveNext",
      what: { tile: "one" },
      to: { tile: "x", sign: "negative" },
      on: "left",
    });
    expect(parseTileVoice("place the x tile above the x squared tile")).toMatchObject({ on: "above" });
    expect(parseTileVoice("slide the x tile under the x squared tile")).toMatchObject({ on: "below" });
  });
  it("leaves the rest to the board", () => {
    expect(parseTileVoice("add two x tiles")).toBeNull();
    expect(parseTileVoice("take away the x tile")).toBeNull();
    expect(parseTileVoice("remove")).toBeNull();
    expect(parseTileVoice("select equation 1")).toBeNull();
  });
});
