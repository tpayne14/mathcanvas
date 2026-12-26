/**
 * What a board's live socket carries (docs/pm/phase3-handoff.md, step L1a): never content, only that there is
 * something new. The server sends `{"seq": n}` after an update is kept; the device may send a ping, nothing else.
 */
export const PING = '{"type":"ping"}';
export const PONG = '{"type":"pong"}';

export const pokeMessage = (seq: number) => JSON.stringify({ seq });

/** The latest number a poke says, or null if it isn't a poke. */
export function parsePoke(text: unknown): number | null {
  if (typeof text !== "string" || text.length > 100) return null;
  try {
    const value = JSON.parse(text) as unknown;
    const seq = typeof value === "object" && value !== null ? (value as { seq?: unknown }).seq : undefined;
    return Number.isSafeInteger(seq) && (seq as number) >= 0 ? (seq as number) : null;
  } catch {
    return null;
  }
}
