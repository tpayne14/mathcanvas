/**
 * Stickers (Phase 3, Q4c): a few fixed things a teacher says about a piece of work, each with words that are always
 * shown (an icon or a color is never the only cue). There is no free text: a comment is a sticky note.
 */
import type { Size } from "./types";

export const STICKER_KINDS = [
  "wellDone",
  "goodEffort",
  "greatThinking",
  "checkThis",
  "nearlyThere",
  "neatWork",
] as const;
export type StickerKind = (typeof STICKER_KINDS)[number];

export const STICKER_WORDS: Record<StickerKind, string> = {
  wellDone: "Well done",
  goodEffort: "Good effort",
  greatThinking: "Great thinking",
  checkThis: "Check this",
  nearlyThere: "Nearly there",
  neatWork: "Neat work",
};

/** A new sticker's size in board units. The drawing is laid out at this size and scaled to the sticker's own. */
export const STICKER_SIZE: Size = { width: 220, height: 64 };
/** The least a sticker can be made: its words stay at 14 units or more. */
export const STICKER_MIN_SIZE: Size = { width: 176, height: 52 };
export const STICKER_MAX_SIZE: Size = { width: 880, height: 256 };
/** The size of the words in STICKER_SIZE. */
export const STICKER_FONT_SIZE = 18;

/**
 * The colors a sticker is drawn in: literal, as a note's are, so a printed or copied picture keeps them, and the
 * dark board inverts them with the rest of the drawing. The --mc-sticker-* tokens hold the same (tokens.test.ts).
 */
export const STICKER_COLORS = {
  card: "#ffffff",
  ink: "#16181d",
  edge: "#5f6675",
  badge: "#ffe8a3",
} as const;

export const isStickerKind = (value: unknown): value is StickerKind =>
  (STICKER_KINDS as readonly unknown[]).includes(value);

/** A sticker's name: "Sticker: Well done". */
export const stickerName = (kind: StickerKind): string => `Sticker: ${STICKER_WORDS[kind]}`;
