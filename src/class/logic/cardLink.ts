/**
 * What a student's card says: this site's joining page, with a mark of the card's kind and its secret after the `#`,
 * where they reach no server's log. Anything else a QR code says is ignored, and no address in one is ever gone to.
 * The mark only decides what is asked: the server goes by its own record of the card.
 */
import { CARD_MARKS, type CardKind } from "../../../shared/join";
const AFTER = /^([os])\.([A-Za-z0-9_-]{43})$/;

export interface Card {
  secret: string;
  /** What the link says: a card for one's own device. */
  own: boolean;
}

function read(after: string): Card | null {
  const found = AFTER.exec(after);
  return found ? { secret: found[2]!, own: found[1] === "o" } : null;
}

export const cardLink = (secret: string, kind: CardKind, origin = window.location.origin) =>
  `${origin}/join#${CARD_MARKS[kind]}${secret}`;

/** The card, if this is one of this site's; else null. */
export function cardFromScan(said: string, origin = window.location.origin): Card | null {
  const start = `${origin}/join#`;
  return said.startsWith(start) ? read(said.slice(start.length)) : null;
}

export type FromAddress = { kind: "none" } | { kind: "card"; card: Card } | { kind: "unreadable" };

/** Reads what is after the `#`, and takes it out of the address at once, so it isn't left in the bar or in history. */
export function takeCardFromAddress(): FromAddress {
  const after = window.location.hash.slice(1);
  if (!after) return { kind: "none" };
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  const card = read(after);
  return card ? { kind: "card", card } : { kind: "unreadable" };
}
