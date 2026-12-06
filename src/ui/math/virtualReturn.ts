/**
 * The Return key on MathLive's on-screen keyboard (the owner's report from an iPhone: it did nothing, and the
 * keyboard had no way to close). It asks the field to commit, as a line break typed in it; a physical Enter is
 * caught before that by each editor's own key handler. This makes the on-screen one do what Enter does there,
 * a frame later (once the field has taken in the keys before it), and puts the keyboard away.
 */
export function onVirtualReturn(field: HTMLElement, run: () => void): () => void {
  const handler = (e: Event) => {
    if ((e as InputEvent).inputType !== "insertLineBreak") return;
    e.preventDefault();
    requestAnimationFrame(run);
    window.mathVirtualKeyboard?.hide();
  };
  field.addEventListener("beforeinput", handler);
  return () => field.removeEventListener("beforeinput", handler);
}
