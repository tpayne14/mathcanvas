/**
 * The way into "bring a worksheet in" from anywhere but the Add object dialog (Track E step E1): the List drawer's
 * pages panel, the page bar's menu, the command box and voice. The app registers one handler; asking opens the
 * browser's own file chooser, and the file chosen goes to it. A chooser can only be opened from a press or a key,
 * so a voice command that comes without one says to press the button instead.
 */

type Handler = (file: File) => void;
let handler: Handler | null = null;

/** The app registers what happens to a chosen file. Returns a function that takes it back. */
export function registerWorksheetHandler(next: Handler): () => void {
  handler = next;
  return () => {
    if (handler === next) handler = null;
  };
}

/** Opens the file chooser for a PDF or a picture. False if nothing is registered to take the file. */
export function openWorksheetPicker(): boolean {
  if (!handler) return false;
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "application/pdf,.pdf,image/*";
  input.hidden = true;
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    input.remove();
    if (file) handler?.(file);
  });
  input.addEventListener("cancel", () => input.remove());
  document.body.append(input);
  input.click();
  return true;
}
