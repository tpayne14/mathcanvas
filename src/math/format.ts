/** A number as a student would write it: at most two decimals, no "-0", no trailing zeros. */
export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  const rounded = Math.round(n * 100) / 100;
  if (Object.is(rounded, -0) || Math.abs(rounded) < 1e-9) return "0";
  return String(rounded);
}

export function formatPair(x: number, y: number): string {
  return `(${formatNumber(x)}, ${formatNumber(y)})`;
}

/** Joins a list for speech: "a", "a and b", "a, b and c". */
export function listPhrase(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/**
 * Reads a number a student typed: "2.5", "-3", "2,5", "−4" (a typeset minus)
 * or a fraction like "1/2". Null if it isn't one.
 */
export function parseTypedNumber(text: string): number | null {
  const t = text.trim().replace(/−/g, "-").replace(",", ".");
  const fraction = /^(-?\d*\.?\d+)\s*\/\s*(-?\d*\.?\d+)$/.exec(t);
  const n = fraction ? Number(fraction[1]) / Number(fraction[2]) : t === "" ? Number.NaN : Number(t);
  return Number.isFinite(n) ? n : null;
}
