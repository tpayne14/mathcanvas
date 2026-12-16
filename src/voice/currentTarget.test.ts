import { afterEach, describe, expect, it } from "vitest";
import { currentTarget } from "./voice";

describe("where voice sends words", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("types into an ordinary text input", () => {
    document.body.innerHTML = '<input id="a" type="text" />';
    document.getElementById("a")!.focus();
    expect(currentTarget().kind).toBe("text");
  });

  it("runs what is said as a command when the command box has focus, as the voice shortcut does from the board", () => {
    document.body.innerHTML = '<input id="a" type="text" data-command-input="" />';
    document.getElementById("a")!.focus();
    expect(currentTarget().kind).toBe("board");
  });
});
