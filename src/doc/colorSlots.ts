import { ALL_COLORS, colorName, type NamedColor } from "./palette";

/**
 * Editable color slots (owner list item 16). A color row (the pen's, the highlighter's) is a list of slots, each
 * starting as one of the palette's named colors. A person can change a slot; the change is kept in Settings
 * (this browser only) as `colorSlots`: for each row, one entry per slot, a color value or `null` for "the original".
 * A board never depends on them: an object stores its color value as it always did.
 */

/** The rows whose slots can change. The pen, text and shapes share one row; the highlighter has its own. */
export type SlotRow = "stroke" | "highlighter";

/** What Settings keeps: per row, a color per slot, or null where the slot is still the original. */
export type ColorSlots = Partial<Record<SlotRow, readonly (string | null)[]>>;

const BY_VALUE = new Map(ALL_COLORS.map((c) => [c.value.toLowerCase(), c] as const));

/** The palette color with this value, if it is one (so every slot keeps a spoken name). */
export function paletteColor(value: string): NamedColor | undefined {
  return BY_VALUE.get(value.toLowerCase());
}

/** A row's slots: the originals, with each changed slot replaced by the color chosen for it. */
export function slotsFor(
  row: SlotRow,
  originals: readonly NamedColor[],
  saved: ColorSlots | undefined,
): readonly NamedColor[] {
  const changes = saved?.[row];
  if (!changes) return originals;
  return originals.map((original, i) => {
    const value = changes[i];
    return (typeof value === "string" ? paletteColor(value) : undefined) ?? original;
  });
}

/** True when any slot of the row is not the original. */
export function slotsChanged(row: SlotRow, originals: readonly NamedColor[], saved: ColorSlots | undefined): boolean {
  return slotsFor(row, originals, saved).some((c, i) => c.value !== originals[i]!.value);
}

/** The saved slots after slot `index` of `row` is set to `color`. A slot set back to its original is not kept. */
export function withSlot(
  row: SlotRow,
  originals: readonly NamedColor[],
  saved: ColorSlots | undefined,
  index: number,
  color: NamedColor,
): ColorSlots {
  if (index < 0 || index >= originals.length) return saved ?? {};
  const next = originals.map((_, i) => (saved?.[row]?.[i] ?? null) as string | null);
  next[index] = color.value.toLowerCase() === originals[index]!.value.toLowerCase() ? null : color.value;
  const { [row]: _gone, ...rest } = saved ?? {};
  return next.some((v) => v !== null) ? { ...rest, [row]: next } : rest;
}

/** The saved slots with every slot of `row` back to its original. */
export function withoutSlots(row: SlotRow, saved: ColorSlots | undefined): ColorSlots {
  const { [row]: _gone, ...rest } = saved ?? {};
  return rest;
}

/** What a stored value may be: anything else (an old or edited file) is dropped. */
export function sanitizeColorSlots(value: unknown): ColorSlots {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  const out: Record<string, readonly (string | null)[]> = {};
  for (const row of ["stroke", "highlighter"] as const) {
    const list = (value as Record<string, unknown>)[row];
    if (!Array.isArray(list)) continue;
    const cleaned = list.slice(0, 12).map((v) => (typeof v === "string" && paletteColor(v) ? v : null));
    if (cleaned.some((v) => v !== null)) out[row] = cleaned;
  }
  return out;
}

/** "Blue" for a slot's spoken description, e.g. "Blue, slot 4 of 5". */
export const slotName = (color: NamedColor): string => colorName(color.value);
