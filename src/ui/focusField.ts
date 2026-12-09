/** How many frames (about half a second) a new field keeps asking for focus. */
const TRIES = 30;

/**
 * Puts focus in a math field that has just appeared, and keeps asking each
 * frame for a moment until it has it. MathLive moves focus in on a timer and
 * gives up if anything else took focus in between, so on a busy computer a
 * new field could otherwise be left without it, and what's typed or said next
 * would go somewhere else. Stops once the field has focus, or `done()` says
 * editing ended (focus was taken on purpose), or the person presses somewhere else (a menu opened in that
 * half second would otherwise lose focus to the field and close). Returns a function that stops it.
 */
export function focusField(el: HTMLElement, done: () => boolean = () => false): () => void {
  let frame = 0;
  let tries = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    document.removeEventListener("pointerdown", stop, true);
  };
  const attempt = () => {
    frame = 0;
    if (done() || document.activeElement === el) return stop();
    focusNow(el);
    if (++tries < TRIES) frame = requestAnimationFrame(attempt);
    else stop();
  };
  document.addEventListener("pointerdown", stop, true);
  focusNow(el);
  frame = requestAnimationFrame(attempt);
  return stop;
}

/**
 * Focuses a math field now. MathLive puts focus in the hidden input that takes
 * its typing a moment later, on a timer, but an iPad only lets focus move while
 * a tap is being handled: from the timer it stayed where it was, and what was
 * typed next went to the board. So that input is focused here and now too.
 */
function focusNow(el: HTMLElement) {
  el.focus();
  el.shadowRoot?.querySelector<HTMLElement>(".ML__keyboard-sink")?.focus({ preventScroll: true });
}
