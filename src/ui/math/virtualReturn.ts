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
    window.mathVirtualKeyboard?.hide();
    // On a touch screen MathLive shows the keyboard again 300 ms after any focus in a field it still has focused
    // (and hiding refocuses it), so the keyboard came straight back (the owner's report from an iPhone): the
    // field has to let go of focus too.
    (field as HTMLElement).blur();
    requestAnimationFrame(run);
  };
  field.addEventListener("beforeinput", handler);
  return () => field.removeEventListener("beforeinput", handler);
}
