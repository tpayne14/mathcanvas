/**
 * Today, for class end and deletion dates. MathCanvas is US-only, so the date used is that of the westernmost US
 * states (UTC-10): a class stays open through its last day everywhere in the country, and never ends early.
 */
export function todayFor(now: number): string {
  return new Date(now - 10 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
