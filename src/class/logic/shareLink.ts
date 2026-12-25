/**
 * A share link: this site's copy page with the link's token after the `#`, where it reaches no server's log. The page
 * takes it out of the address at once and keeps it in this tab's sessionStorage, only until it is used, so that it
 * outlasts signing in first. It is sent only in a request's body.
 */
const AFTER = /^[A-Za-z0-9_-]{43}$/;
const KEY = "mathcanvas-share-link";

export const shareLink = (token: string, origin = window.location.origin) => `${origin}/class/copy#${token}`;

/** Held here too, for a browser that won't keep anything. */
let held: string | null = null;
let unreadable = false;

/** Reads what is after the `#`, keeps it and takes it out of the address. Nothing there changes nothing. */
export function takeShareLink(): void {
  const after = window.location.hash.slice(1);
  if (!after) return;
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  forgetShareLink();
  if (!AFTER.test(after)) {
    unreadable = true;
    return;
  }
  held = after;
  try {
    sessionStorage.setItem(KEY, after);
  } catch {
    // Kept while the page is open.
  }
}

/** The token waiting to be used, "unreadable" for a link that isn't one, or null. */
export function sharedToken(): string | null {
  if (unreadable) return "unreadable";
  if (held) return held;
  try {
    const kept = sessionStorage.getItem(KEY);
    return kept && AFTER.test(kept) ? kept : null;
  } catch {
    return null;
  }
}

/** Used, found not to work, or signed out. */
export function forgetShareLink(): void {
  held = null;
  unreadable = false;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // There was nothing to forget.
  }
}
