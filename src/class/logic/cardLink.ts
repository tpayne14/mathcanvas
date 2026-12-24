/**
 * What a student's card says: this site's joining page, with the card's secret after the `#`, where it reaches no
 * server's log. Anything else a QR code says is ignored, and no address in one is ever gone to.
 */
const SECRET = /^[A-Za-z0-9_-]{43}$/;

export const cardLink = (secret: string, origin = window.location.origin) => `${origin}/join#${secret}`;

/** The secret, if this is a card of this site; else null. */
export function secretFromScan(said: string, origin = window.location.origin): string | null {
  const start = `${origin}/join#`;
  if (!said.startsWith(start)) return null;
  const secret = said.slice(start.length);
  return SECRET.test(secret) ? secret : null;
}

export type FromAddress = { kind: "none" } | { kind: "card"; secret: string } | { kind: "unreadable" };

/** Reads what is after the `#`, and takes it out of the address at once, so it isn't left in the bar or in history. */
export function takeCardFromAddress(): FromAddress {
  const after = window.location.hash.slice(1);
  if (!after) return { kind: "none" };
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  return SECRET.test(after) ? { kind: "card", secret: after } : { kind: "unreadable" };
}
