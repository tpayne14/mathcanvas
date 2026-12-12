import { describe, expect, it } from "vitest";
import { doneTyping, switchKey, type SwitchKeyContext } from "./typing";

const press = (key: string, extra: { altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean } = {}) => ({
  key,
  code: key === " " ? "Space" : key.length === 1 ? `Key${key.toUpperCase()}` : key,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  ...extra,
});

const base: SwitchKeyContext = {
  inField: false,
  active: true,
  scanning: "two",
  typingKeys: "type",
  scanKeyNext: " ",
  scanKeySelect: "Enter",
};

describe("switchKey: outside a box", () => {
  it("is the select key, and with two switches the key that moves on", () => {
    expect(switchKey(press("Enter"), base)).toBe("select");
    expect(switchKey(press(" "), base)).toBe("next");
    expect(switchKey(press("a"), base)).toBeNull();
  });

  it("has no key that moves on with one switch", () => {
    expect(switchKey(press(" "), { ...base, scanning: "one" })).toBeNull();
    expect(switchKey(press("Enter"), { ...base, scanning: "one" })).toBe("select");
  });

  it("ignores a key held with Alt, Ctrl or Meta", () => {
    expect(switchKey(press("Enter", { altKey: true }), base)).toBeNull();
    expect(switchKey(press("Enter", { ctrlKey: true }), base)).toBeNull();
    expect(switchKey(press(" ", { metaKey: true }), base)).toBeNull();
  });

  it("starts scanning from a press when it is not running", () => {
    expect(switchKey(press("Enter"), { ...base, active: false })).toBe("select");
  });
});

describe("switchKey: in a box, with 'type'", () => {
  const typing = { ...base, inField: true, typingKeys: "type" } as const;

  it("lets the plain keys type", () => {
    expect(switchKey(press("Enter"), typing)).toBeNull();
    expect(switchKey(press(" "), typing)).toBeNull();
  });

  it("takes Alt + a switch key, and Alt + K, while scanning is running", () => {
    expect(switchKey(press("Enter", { altKey: true }), typing)).toBe("select");
    expect(switchKey(press(" ", { altKey: true }), typing)).toBe("next");
    expect(switchKey(press("k", { altKey: true }), typing)).toBe("keyboard");
    expect(switchKey(press("Enter", { altKey: true }), { ...typing, active: false })).toBeNull();
  });

  it("has no Alt + the move key with one switch", () => {
    expect(switchKey(press(" ", { altKey: true }), { ...typing, scanning: "one" })).toBeNull();
  });
});

describe("switchKey: in a box, with 'keep scanning'", () => {
  const keep = { ...base, inField: true, typingKeys: "scan" } as const;

  it("makes the plain switch keys scan, so one switch that cannot hold Alt is enough", () => {
    expect(switchKey(press("Enter"), keep)).toBe("select");
    expect(switchKey(press(" "), keep)).toBe("next");
    expect(switchKey(press(" "), { ...keep, scanning: "one" })).toBeNull();
    expect(switchKey(press("Enter"), { ...keep, scanning: "one" })).toBe("select");
  });

  it("starts scanning from a press in a box when it is not running", () => {
    expect(switchKey(press("Enter"), { ...keep, active: false })).toBe("select");
  });

  it("leaves other keys to type, and keeps Alt + K as the keyboard", () => {
    expect(switchKey(press("a"), keep)).toBeNull();
    expect(switchKey(press("k", { altKey: true }), keep)).toBe("keyboard");
    expect(switchKey(press("k", { altKey: true }), { ...keep, active: false })).toBeNull();
    expect(switchKey(press("Enter", { altKey: true }), keep)).toBeNull();
  });
});

describe("doneTyping in a dialog", () => {
  it("leaves the box for the dialog's main button, and does not send Escape (which would cancel the dialog)", () => {
    document.body.innerHTML = `<dialog open><form id="f"><textarea id="t"></textarea></form><button type="submit" form="f" id="go">Add</button></dialog>`;
    const field = document.getElementById("t") as HTMLTextAreaElement;
    const escapes: string[] = [];
    document.addEventListener("keydown", (e) => escapes.push(e.key));
    field.focus();
    expect(document.activeElement).toBe(field);
    doneTyping();
    expect(escapes).toEqual([]);
    expect(document.activeElement).toBe(document.getElementById("go"));
  });
});
