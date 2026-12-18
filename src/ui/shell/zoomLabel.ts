/**
 * The zoom as the percentage button shows it, and in full. The button shows the number without its % sign ("100"),
 * so even "400" has room round it in a button as wide as the others at 14px (--mc-text-sm); from 1000% up it is
 * "10×". The full value, with the %, is in the button's name and tooltip (owner list 17 December 2026, T8).
 */
export function zoomLabel(zoom: number): { shown: string; full: string } {
  const percent = Math.round(zoom * 100);
  return { full: `${percent}%`, shown: percent >= 1000 ? `${Math.round(percent / 100)}\u00d7` : `${percent}` };
}
