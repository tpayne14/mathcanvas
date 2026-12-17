import { describe, expect, it } from "vitest";
import { applyCommand } from "../../doc/commands";
import { createGeometry, createShape } from "../../doc/factories";
import type { DocObject, WorkspaceDocument } from "../../doc/types";
import { validateObject } from "../../doc/validate";
import {
  allLocked,
  geometryGridChange,
  flipChanges,
  lockChanges,
  menuShortcut,
  pasteStyleChanges,
  reorderChange,
  stepChanges,
  unlockAllChanges,
  unlockedIds,
} from "./boardActions";

/** The right-click menu's actions on the board (the owner's request, 30 November 2026). */

const box = (id: string, x: number, locked = false): DocObject => ({
  ...createShape({ id, kind: "rectangle", position: { x, y: 0 }, size: { width: 20, height: 10 } }),
  ...(locked ? { locked: true as const } : {}),
});
const docOf = (...objects: DocObject[]): WorkspaceDocument => ({
  schemaVersion: 1,
  objects: Object.fromEntries(objects.map((o) => [o.id, o])),
  order: objects.map((o) => o.id),
});

describe("locking", () => {
  it("locks, then unlocks when they're all locked; only unlocked ones change", () => {
    const doc = docOf(box("a", 0), box("b", 50, true), box("c", 100));
    expect(lockChanges(doc, ["a", "b"])).toEqual([{ kind: "update", id: "a", patch: { locked: true } }]);
    expect(allLocked(doc, ["b"])).toBe(true);
    expect(lockChanges(doc, ["b"])).toEqual([{ kind: "update", id: "b", patch: { locked: null } }]);
    expect(unlockedIds(doc, ["c", "b", "a"])).toEqual(["c", "a"]);
    expect(unlockAllChanges(doc)).toEqual([{ kind: "update", id: "b", patch: { locked: null } }]);
  });

  it("is saved in the board file and undone like any change", () => {
    const doc = docOf(box("a", 0));
    const locked = applyCommand(doc, { type: "update", id: "a", patch: { locked: true } });
    expect(locked.doc.objects.a!.locked).toBe(true);
    expect(validateObject(locked.doc.objects.a, "a")).toMatchObject({ locked: true });
    expect(validateObject({ ...box("a", 0), locked: "yes" }, "a")).not.toHaveProperty("locked");
    const unlocked = applyCommand(locked.doc, { type: "update", id: "a", patch: { locked: null } });
    expect(unlocked.doc.objects.a).not.toHaveProperty("locked");
    expect(applyCommand(locked.doc, locked.inverse).doc.objects.a).not.toHaveProperty("locked");
  });
});

describe("the order", () => {
  const doc = docOf(box("a", 0), box("b", 50), box("c", 100), box("d", 150));
  it("brings forward and sends backward one place, together, and to the front or back", () => {
    expect(reorderChange(doc, ["a", "b"], "forward")).toEqual({ kind: "reorder", order: ["c", "a", "b", "d"] });
    expect(reorderChange(doc, ["c"], "backward")).toEqual({ kind: "reorder", order: ["a", "c", "b", "d"] });
    expect(reorderChange(doc, ["b"], "front")).toEqual({ kind: "reorder", order: ["a", "c", "d", "b"] });
    expect(reorderChange(doc, ["c", "b"], "back")).toEqual({ kind: "reorder", order: ["b", "c", "a", "d"] });
    expect(reorderChange(doc, ["d"], "forward")).toBeNull();
  });
});

describe("flipping", () => {
  it("mirrors a line inside its box, and objects across the selection's middle, turned the other way", () => {
    const line = createShape({
      id: "l",
      kind: "line",
      position: { x: 0, y: 0 },
      points: [
        { x: 0, y: 0 },
        { x: 40, y: 20 },
      ],
    });
    const turned = { ...box("r", 100), rotation: 30 };
    const [l, r] = flipChanges(docOf(line, turned), ["l", "r"], "horizontal");
    // The line now runs from (40, 0) to (0, 20): measured from its first point.
    expect(l).toEqual({
      kind: "update",
      id: "l",
      patch: {
        points: [
          { x: 0, y: 0 },
          { x: -40, y: 20 },
        ],
        position: expect.objectContaining({ y: 0 }),
      },
    });
    expect(r).toMatchObject({ patch: { rotation: 330 } });
    // The rectangle moved to the left end of what the two take up, and the line to the right.
    const rx = (r as { patch: { position: { x: number } } }).patch.position.x;
    expect(rx).toBeLessThan(100);
  });

  it("leaves locked objects as they are", () => {
    expect(flipChanges(docOf(box("a", 0, true)), ["a"], "vertical")).toEqual([]);
  });
});

describe("styles and shortcuts", () => {
  it("pastes a copied style onto unlocked objects", () => {
    const style = { stroke: "#e03131", fill: null, strokeWidth: 4 };
    expect(pasteStyleChanges(docOf(box("a", 0), box("b", 50, true)), ["a", "b"], style)).toEqual([
      { kind: "update", id: "a", patch: { style } },
    ]);
  });

  it("maps Excalidraw's Ctrl shortcuts by key position", () => {
    const key = (code: string, shiftKey = false, altKey = false) => menuShortcut({ code, shiftKey, altKey });
    expect(key("KeyL", true)).toBe("lock");
    expect(key("KeyD")).toBe("duplicate");
    expect(key("BracketRight")).toBe("forward");
    expect(key("BracketRight", true)).toBe("front");
    expect(key("BracketLeft", true)).toBe("back");
    expect(key("KeyC", false, true)).toBe("copyStyles");
    expect(key("KeyV", false, true)).toBe("pasteStyles");
    expect(key("KeyK")).toBeNull();
    expect(key("KeyC")).toBeNull();
    expect(key("Quote")).toBe("grid");
  });
});

describe("a geometry's grid on the board (the owner's request)", () => {
  it("shows it, with a grid on a blank one, and hides it again", () => {
    const geo = { ...createGeometry({ id: "g", position: { x: 0, y: 0 } }), background: "blank" as const };
    expect(geometryGridChange(docOf(geo), "g")).toEqual({
      kind: "update",
      id: "g",
      patch: { backgroundOnBoard: true, background: "grid" },
    });
    const shown = { ...geo, background: "dots" as const, backgroundOnBoard: true };
    expect(geometryGridChange(docOf(shown), "g")).toMatchObject({ patch: { backgroundOnBoard: false } });
    expect(geometryGridChange(docOf(box("a", 0)), "a")).toBeNull();
  });
});

describe("moving and resizing in steps", () => {
  it("with Snap to grid, a move step goes to the next gridline, leaving the object on the grid", () => {
    const doc = docOf(box("a", 5), box("b", 40));
    expect(stepChanges(doc, ["a"], "moveRight", true)).toEqual([
      { kind: "update", id: "a", patch: { position: { x: 20, y: 0 } } },
    ]);
    expect(stepChanges(doc, ["b"], "moveRight", true)).toEqual([
      { kind: "update", id: "b", patch: { position: { x: 60, y: 0 } } },
    ]);
    expect(stepChanges(doc, ["b"], "moveLeft", true)).toEqual([
      { kind: "update", id: "b", patch: { position: { x: 20, y: 0 } } },
    ]);
  });

  it("moves by the arrow keys' step, one update each, leaving locked objects", () => {
    const doc = docOf(box("a", 0), box("b", 50, true));
    expect(stepChanges(doc, ["a", "b"], "moveRight")).toEqual([
      { kind: "update", id: "a", patch: { position: { x: 10, y: 0 } } },
    ]);
    expect(stepChanges(doc, ["a"], "moveLeft")).toEqual([
      { kind: "update", id: "a", patch: { position: { x: -10, y: 0 } } },
    ]);
    expect(stepChanges(doc, ["a"], "moveUp")).toEqual([
      { kind: "update", id: "a", patch: { position: { x: 0, y: -10 } } },
    ]);
    expect(stepChanges(doc, ["a"], "moveDown")).toEqual([
      { kind: "update", id: "a", patch: { position: { x: 0, y: 10 } } },
    ]);
  });

  it("makes an object a tenth bigger or smaller, its top left corner staying put", () => {
    const doc = docOf(box("a", 0), box("b", 50, true));
    const bigger = stepChanges(doc, ["a", "b"], "bigger");
    expect(bigger).toHaveLength(1);
    expect(bigger[0]).toMatchObject({ id: "a", patch: { size: { width: 22, height: 11 }, position: { x: 0, y: 0 } } });
    const smaller = stepChanges(doc, ["a"], "smaller");
    const patch = (smaller[0] as { patch: { size: { width: number; height: number } } }).patch;
    expect(patch.size.width).toBeCloseTo(18.18, 1);
    expect(patch.size.height).toBeCloseTo(9.09, 1);
  });

  it("does nothing to a selection that is all locked", () => {
    const doc = docOf(box("b", 50, true));
    expect(stepChanges(doc, ["b"], "bigger")).toEqual([]);
    expect(stepChanges(doc, ["b"], "moveLeft")).toEqual([]);
  });
});
