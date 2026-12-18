import type { TileKind, TileSign } from "../../doc/types";

/** What can be said inside the tile mode about the tiles in hand (roadmap 2.26, decisions 3 and 12). */
export type TileVoice =
  | { readonly kind: "done" }
  | { readonly kind: "turn" }
  | { readonly kind: "flip" }
  | { readonly kind: "delete" }
  | { readonly kind: "selectAll" }
  | { readonly kind: "selectNone" }
  | { readonly kind: "select"; readonly tile: TileKind; readonly sign?: TileSign }
  /** "move the x tile next to the x squared tile", "put the 1 tile to the left of the x tile". */
  | {
      readonly kind: "moveNext";
      readonly what: TileWord;
      readonly to: TileWord;
      readonly on?: "left" | "right" | "above" | "below";
    }
  /** "put the negative 1 tile on the right side", "put the x tile on the top edge" (an area frame). */
  | {
      readonly kind: "moveSide";
      readonly what: TileWord;
      readonly zone: "left" | "right" | "top" | "edge" | "inside";
    };

/** A tile as named aloud: its kind, and its sign if said. */
export interface TileWord {
  readonly tile: TileKind;
  readonly sign?: TileSign;
}

const IT = "(?:\\s+(?:it|them|that|this|those|the\\s+selected(?:\\s+tiles?)?|the\\s+selection|the\\s+tiles?))?";
const letter = (v: string) => v.replace(/[^a-z]/gi, "").toLowerCase() || "x";

/**
 * Reads a spoken phrase for the tile mode: "done", "rotate it", "flip them", "delete it", "take away the selected
 * tiles", "select all tiles", "select the negative x tiles", "select none". `null` for anything else (the board's
 * commands, like "add two x tiles", take it from there).
 */
export function parseTileVoice(said: string, variable = "x"): TileVoice | null {
  const text = said
    .trim()
    .toLowerCase()
    .replace(/[.!?,]+$/g, "")
    .replace(/\s+/g, " ");
  if (/^(done|close|finish|go back)$/.test(text)) return { kind: "done" };
  if (new RegExp(`^(?:rotate|turn)${IT}(?:\\s+(?:90|ninety)\\s+degrees)?$`).test(text)) return { kind: "turn" };
  if (new RegExp(`^(?:flip|negate|change the sign of)${IT}$`).test(text)) return { kind: "flip" };
  if (
    new RegExp(`^(?:delete|trash|discard|remove|take away|take off)${IT}$`).test(text) &&
    !/^(remove|take away|take off)$/.test(text)
  )
    return { kind: "delete" };
  if (/^(?:select none|deselect(?: all| everything)?|unselect(?: all)?|clear(?: the)? selection)$/.test(text))
    return { kind: "selectNone" };
  if (/^select (?:all|everything)(?: the)?(?: tiles)?$/.test(text)) return { kind: "selectAll" };
  const v = letter(variable);
  const m = new RegExp(
    `^select (?:all )?(?:the )?(?:(negative|minus|positive|plus) )?(${v}\\s*(?:squared|square|2|two)|${v}|ones?|1|units?) tiles?$`,
  ).exec(text);
  if (m) {
    const word = m[2]!;
    const tile: TileKind = /squared|square|2|two/.test(word)
      ? "xx"
      : word.startsWith(v) && word !== "one"
        ? "x"
        : "one";
    const sign: TileSign | undefined = m[1] ? (/^(negative|minus)$/.test(m[1]) ? "negative" : "positive") : undefined;
    return { kind: "select", tile, ...(sign ? { sign } : {}) };
  }
  const word = `(?:the |an? )?(?:(negative|minus|positive|plus) )?(${v}\\s*(?:squared|square|2|two)|${v}|ones?|1|units?)(?: tiles?)?`;
  const tileOf = (sign: string | undefined, kind: string): TileWord => ({
    tile: /squared|square|2|two/.test(kind) ? "xx" : kind.startsWith(v) && kind !== "one" ? "x" : "one",
    ...(sign ? { sign: /^(negative|minus)$/.test(sign) ? ("negative" as const) : ("positive" as const) } : {}),
  });
  const verb = "(?:move|put|place|slide|drag)";
  const sideMove = new RegExp(`^${verb} ${word} (?:to|on|onto|at|in) (?:the )?(left|right)(?: side)?$`).exec(text);
  if (sideMove)
    return { kind: "moveSide", what: tileOf(sideMove[1], sideMove[2]!), zone: sideMove[3] as "left" | "right" };
  const frameMove = new RegExp(
    `^${verb} ${word} (?:to|on|onto|at|in|into|along) (?:the )?(top edge|top|left edge|inside(?: the (?:frame|rectangle|box))?)$`,
  ).exec(text);
  if (frameMove) {
    const where = frameMove[3]!;
    return {
      kind: "moveSide",
      what: tileOf(frameMove[1], frameMove[2]!),
      zone: where.startsWith("top") ? "top" : where.startsWith("left") ? "edge" : "inside",
    };
  }
  const next = new RegExp(
    `^${verb} ${word} (next to|beside|against|by|near|(?:on|to) the (left|right) of|(left|right) of|above|over|on top of|below|under|underneath) ${word}$`,
  ).exec(text);
  if (next) {
    const phrase = next[3]!;
    const on =
      next[4] ??
      next[5] ??
      (/^(above|over|on top of)$/.test(phrase)
        ? "above"
        : /^(below|under|underneath)$/.test(phrase)
          ? "below"
          : undefined);
    return {
      kind: "moveNext",
      what: tileOf(next[1], next[2]!),
      to: tileOf(next[6], next[7]!),
      ...(on ? { on: on as "left" | "right" | "above" | "below" } : {}),
    };
  }
  return null;
}
