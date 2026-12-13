import type { PrintScope } from "./print";

/**
 * How the command box and voice reach printing (Track E step E2): the app registers one handler; asking with a scope
 * prints at once, and asking with none opens the dialog that asks "All pages" or "This page".
 */
type Handler = (scope: PrintScope | null, worksheet: boolean) => void;
let handler: Handler | null = null;

export function registerPrintHandler(next: Handler): () => void {
  handler = next;
  return () => {
    if (handler === next) handler = null;
  };
}

/** Asks to print. False if the app isn't ready to. */
export function requestPrint(scope: PrintScope | null = null, worksheet = false): boolean {
  if (!handler) return false;
  handler(scope, worksheet);
  return true;
}
