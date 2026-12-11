/**
 * "Press <button name>" (roadmap 2.6, Step M7): any button in the tool dock or the contextual bar, by the name a
 * screen reader gives it (its aria-label, or else its words). Said or typed, it is the same as a click, so the
 * button's own rules (a menu that opens, a repeat guard) apply.
 */

/** Where "press" looks: the dock of tools, and the bar that follows the selected object. */
const PRESSABLE = 'nav[aria-label="Tools"] button, [role="toolbar"][data-floating-bar] button';

/** A name as it might be said: lower case, letters and digits only, one space between words. */
export function spokenButtonName(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** What a screen reader calls the button: its label, else its words. */
export function accessibleName(button: Element): string {
  const label = button.getAttribute("aria-label");
  return (label ?? button.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** Every button that can be pressed now: not disabled, and not hidden or behind something inert. */
export function pressableButtons(root: ParentNode = document): HTMLButtonElement[] {
  return [...root.querySelectorAll<HTMLButtonElement>(PRESSABLE)].filter(
    (b) =>
      !b.disabled && b.getAttribute("aria-disabled") !== "true" && !b.closest("[hidden],[inert],[aria-hidden=true]"),
  );
}

export type PressResult =
  { readonly ok: true; readonly name: string } | { readonly ok: false; readonly message: string };

/**
 * Presses the button the words name. An exact name wins; otherwise the words may begin the name or sit inside it, if
 * only one button fits. Several fits are not guessed between: the message lists them.
 */
export function pressButton(words: string, root: ParentNode = document): PressResult {
  const wanted = spokenButtonName(words);
  if (!wanted) return { ok: false, message: "Say which button to press, like “press undo”." };
  const named = pressableButtons(root).map((button) => ({ button, name: accessibleName(button) }));
  const pick = (fits: (spoken: string) => boolean) => named.filter((n) => fits(spokenButtonName(n.name)));
  const fits =
    [
      pick((s) => s === wanted),
      pick((s) => s.startsWith(`${wanted} `)),
      pick((s) => ` ${s} `.includes(` ${wanted} `)),
    ].find((c) => c.length > 0) ?? [];
  const names = [...new Set(fits.map((f) => f.name))];
  if (!fits.length) {
    return { ok: false, message: `There's no button called “${words}” in the tools or the bar over what's selected.` };
  }
  if (names.length > 1) {
    return { ok: false, message: `Which one: ${names.join(", ")}? Say “press” and the whole name.` };
  }
  fits[0]!.button.click();
  return { ok: true, name: names[0]! };
}
