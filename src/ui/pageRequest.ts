/**
 * How the command box and voice reach the dialog that names a page: the app registers one handler, which opens the
 * dialog on the page being looked at (owner list item 48).
 */
type Handler = () => void;
let handler: Handler | null = null;

export function registerRenamePageHandler(next: Handler): () => void {
  handler = next;
  return () => {
    if (handler === next) handler = null;
  };
}

/** Asks to name the page being looked at. False if the app isn't ready to. */
export function requestRenamePage(): boolean {
  if (!handler) return false;
  handler();
  return true;
}
