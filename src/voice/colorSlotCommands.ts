/**
 * "Change color" and "reset colors" (owner list item 16): the voice and command box ways into the color-slot
 * palette. They press the same buttons a click would: the chosen swatch of a row whose places can change (which
 * opens the palette), and the row's "Reset colors" button, so the button's own rules apply.
 */

export type ColorSlotResult = { readonly ok: boolean; readonly message: string };

const visible = (el: Element) => !el.closest("[hidden],[inert],[aria-hidden=true]");

/** Opens the palette for the chosen color of the color row on screen. */
export function editChosenColor(root: ParentNode = document): ColorSlotResult {
  const chosen = [
    ...root.querySelectorAll<HTMLButtonElement>('button[data-swatch][data-changeable][aria-pressed="true"]'),
  ].find((b) => !b.disabled && visible(b));
  if (!chosen) {
    return { ok: false, message: "Choose a pen, highlighter or color first: there is no chosen color to change." };
  }
  chosen.click();
  return { ok: true, message: "Pick the new color for this place" };
}

/** Puts every color place back to its original, if any differs. */
export function resetColors(root: ParentNode = document): ColorSlotResult {
  const button = [...root.querySelectorAll<HTMLButtonElement>('button[aria-label="Reset colors"]')].find(
    (b) => !b.disabled && visible(b),
  );
  if (button) {
    button.click();
    return { ok: true, message: "Colors reset to the originals" };
  }
  const row = root.querySelector("button[data-swatch][data-changeable]");
  return row
    ? { ok: true, message: "The colors are already the originals" }
    : { ok: false, message: "There is no color row on the screen to reset." };
}
