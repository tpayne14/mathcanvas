/** How many frames (about half a second) a new field keeps asking for focus. */
const TRIES = 30;

/**
 * Puts focus in a math field that has just appeared, and keeps asking each
 * frame for a moment until it has it. MathLive moves focus in on a timer and
 * gives up if anything else took focus in between, so on a busy computer a
 * new field could otherwise be left without it, and what's typed or said next
 * would go somewhere else. Stops once the field has focus, or `done()` says
 * editing ended (focus was taken on purpose). Returns a function that stops it.
 */
export function focusField(el: HTMLElement, done: () => boolean = () => false): () => void {
  let frame = 0;
  let tries = 0;
  const attempt = () => {
    frame = 0;
    if (done() || document.activeElement === el) return;
    el.focus();
    if (++tries < TRIES) frame = requestAnimationFrame(attempt);
  };
  el.focus();
  frame = requestAnimationFrame(attempt);
  return () => cancelAnimationFrame(frame);
}
