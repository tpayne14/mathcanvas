/**
 * Plain words for what a math field says as the cursor moves (roadmap 2.16, Track G step G1).
 *
 * MathLive writes "start of denominator: <mark name="9p750"/>" and "plus <break time="150ms"/>" to the live region a
 * screen reader reads, markup included, so it is read out as it is written. `cleanSpeech` turns it into words, and
 * `cleanAnnouncements` rewrites each live region of a field as MathLive writes it.
 */
import type { MathfieldElement } from "mathlive";

/** The words of an announcement, with speech markup taken out. */
export function cleanSpeech(text: string): string {
  return text
    .replace(/<break[^>]*\/?>/gi, ", ")
    .replace(/<[^>]*>/g, "")
    .replace(/'([A-Za-z0-9])'/g, "$1")
    .replace(/\s+/g, " ")
    .replace(/\s+([,;:.])/g, "$1")
    .replace(/,\s*,/g, ",")
    .replace(/^[,;:\s]+|[,;:\s]+$/g, "")
    .trim();
}

const watched = new WeakSet<MathfieldElement>();

/** Keeps a field's live regions in plain words. Safe to call more than once for the same field. */
export function cleanAnnouncements(field: MathfieldElement): void {
  if (watched.has(field)) return;
  const root = field.shadowRoot;
  if (!root) return;
  watched.add(field);
  const observer = new MutationObserver(() => {
    for (const region of root.querySelectorAll("[aria-live]")) {
      const text = region.textContent ?? "";
      if (!text.includes("<")) continue;
      const clean = cleanSpeech(text);
      if (clean !== text) region.textContent = clean;
    }
  });
  observer.observe(root, { subtree: true, childList: true, characterData: true });
}
