/**
 * Something being typed into (a text or number field, a math field): letter
 * keys are left to it. Checkboxes, buttons and lists of choices aren't: there,
 * a letter is a tool's shortcut (a list's own type-ahead gives way to it; its
 * arrow keys still choose).
 */
export function takesText(el: Element | null): boolean {
  if (!el) return false;
  if (el.closest("textarea, math-field, [contenteditable=true], [contenteditable='']")) return true;
  const input = el.closest("input");
  return Boolean(
    input && !["checkbox", "radio", "button", "submit", "reset", "range", "color", "file"].includes(input.type),
  );
}
