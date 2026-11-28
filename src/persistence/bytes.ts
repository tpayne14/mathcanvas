/**
 * The one path saved Yjs bytes take on their way into and out of storage
 * (docs/yjs-plan.md, section 4): IndexedDB rows and the page-close backup both
 * go through `sealUpdate` and `openUpdate`. Today they pass the bytes through
 * unchanged. When local copies of class work are encrypted with the device's
 * storage key (docs/security-design.md, section 8), this is where that wraps
 * them, and nothing else that saves or loads has to change.
 */

/** Bytes as they go into storage. */
export function sealUpdate(update: Uint8Array): Uint8Array {
  return update;
}

/**
 * Bytes as they come out of storage, or null if what's stored isn't bytes at
 * all. IndexedDB may hand back a Uint8Array from another realm (structured
 * clone), so it's checked by its tag rather than with `instanceof`.
 */
export function openUpdate(stored: unknown): Uint8Array | null {
  if (Object.prototype.toString.call(stored) !== "[object Uint8Array]") return null;
  const view = stored as Uint8Array;
  return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
}

/** Base64 for the localStorage backup, which holds only text. */
export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary);
}

/** The bytes of a base64 string; throws if it isn't base64. */
export function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
