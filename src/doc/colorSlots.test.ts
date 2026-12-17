import { describe, expect, it } from "vitest";
import { sanitizeColorSlots, slotsChanged, slotsFor, withSlot, withoutSlots } from "./colorSlots";
import { HIGHLIGHTER_COLORS, STROKE_COLORS, WHITE, colorName } from "./palette";
import { DEFAULT_SETTINGS, migrateSettings } from "../settings/settings";

const ORIGINALS = STROKE_COLORS.slice(0, 5);

describe("editable color slots", () => {
  it("are the originals until one is changed", () => {
    expect(slotsFor("stroke", ORIGINALS, undefined)).toEqual(ORIGINALS);
    expect(slotsFor("stroke", ORIGINALS, {})).toEqual(ORIGINALS);
    expect(slotsChanged("stroke", ORIGINALS, {})).toBe(false);
  });

  it("change one slot, which keeps a spoken name, and leave the others and the other row", () => {
    const saved = withSlot("stroke", ORIGINALS, undefined, 3, WHITE);
    const slots = slotsFor("stroke", ORIGINALS, saved);
    expect(slots[3]).toEqual(WHITE);
    expect(colorName(slots[3]!.value)).toBe("white");
    expect(slots.filter((_, i) => i !== 3)).toEqual(ORIGINALS.filter((_, i) => i !== 3));
    expect(slotsChanged("stroke", ORIGINALS, saved)).toBe(true);
    expect(slotsFor("highlighter", HIGHLIGHTER_COLORS, saved)).toEqual(HIGHLIGHTER_COLORS);
    expect(slotsChanged("highlighter", HIGHLIGHTER_COLORS, saved)).toBe(false);
  });

  it("forget a slot set back to its original, and the whole row when none is left", () => {
    const changed = withSlot("stroke", ORIGINALS, undefined, 1, WHITE);
    const back = withSlot("stroke", ORIGINALS, changed, 1, ORIGINALS[1]!);
    expect(back).toEqual({});
    expect(slotsChanged("stroke", ORIGINALS, back)).toBe(false);
  });

  it("reset puts every slot of the row back, and only that row", () => {
    let saved = withSlot("stroke", ORIGINALS, undefined, 0, WHITE);
    saved = withSlot("stroke", ORIGINALS, saved, 2, WHITE);
    saved = withSlot("highlighter", HIGHLIGHTER_COLORS, saved, 0, WHITE);
    const reset = withoutSlots("stroke", saved);
    expect(slotsFor("stroke", ORIGINALS, reset)).toEqual(ORIGINALS);
    expect(slotsChanged("highlighter", HIGHLIGHTER_COLORS, reset)).toBe(true);
  });

  it("ignore a slot outside the row", () => {
    expect(withSlot("stroke", ORIGINALS, undefined, 9, WHITE)).toEqual({});
  });

  it("drop anything stored that is not a named color", () => {
    expect(sanitizeColorSlots("x")).toEqual({});
    expect(sanitizeColorSlots({ stroke: [null, "#123456", "#ffffff", 4] })).toEqual({
      stroke: [null, null, "#ffffff", null],
    });
    expect(sanitizeColorSlots({ stroke: [null, null], pen: ["#ffffff"] })).toEqual({});
  });
});

describe("the settings schema for color slots (version 20)", () => {
  it("starts with none, and settings saved before simply have none", () => {
    expect(DEFAULT_SETTINGS.colorSlots).toEqual({});
    expect(migrateSettings({ theme: "dark" }, 19)).toEqual({ theme: "dark" });
  });

  it("keeps saved slots and cleans bad ones", () => {
    expect(migrateSettings({ colorSlots: { stroke: ["#ffffff", null] } }, 20)).toEqual({
      colorSlots: { stroke: ["#ffffff", null] },
    });
    expect(migrateSettings({ colorSlots: "red" }, 20)).toEqual({ colorSlots: {} });
  });
});
