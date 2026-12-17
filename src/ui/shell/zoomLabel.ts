/**
 * The zoom as the percentage button shows it, and in full. It is small (--mc-text-sm, 14px) so the button is as wide as
 * the others; from 1000% up it is "10×", so five characters never outgrow the target (the full value is in the
 * button's name and tooltip).
 */
export function zoomLabel(zoom: number): { shown: string; full: string } {
  const percent = Math.round(zoom * 100);
  return { full: `${percent}%`, shown: percent >= 1000 ? `${Math.round(percent / 100)}\u00d7` : `${percent}%` };
}
