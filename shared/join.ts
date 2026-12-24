/** How students join, as it crosses the network. */
import { ApiFormatError, record } from "./api";
import { checkName } from "./roster";

/** The wording of what teachers can see, which a student confirms once. Change it when the words change. */
export const NOTICE_VERSION = "2026-12-draft-1";

/** 31 symbols: the digits and capitals without the ones read for one another (0 O, 1 I L). */
export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const PERSONAL_CODE_LENGTH = 8;
export const CLASS_CODE_LENGTH = 6;

export type CardKind = "own" | "shared";
/** How a card's link marks its kind, before the secret. Not secret, and the server goes by its own record. */
export const CARD_MARKS: Record<CardKind, string> = { own: "o.", shared: "s." };
export type JoinWay = "card" | "shared-card" | "code" | "class-code";

/** As typed: any case, with or without spaces. Null if it couldn't be a code of that length. */
export function normalizeCode(typed: string, length: number): string | null {
  const code = typed.replace(/\s+/g, "").toUpperCase();
  return code.length === length && [...code].every((c) => CODE_ALPHABET.includes(c)) ? code : null;
}

function shortText(value: unknown, what: string): string {
  if (typeof value !== "string" || value.length > 100) throw new ApiFormatError(`${what} should be short text.`);
  return value;
}

function flag(value: unknown, otherwise: boolean): boolean {
  if (value === undefined) return otherwise;
  if (typeof value !== "boolean") throw new ApiFormatError("should be a boolean.");
  return value;
}

/**
 * A card's secret, from the part of its address after the `#`, and whether the device is shared. Unsaid, it is. The
 * answer counts for a card for one's own device only: a shared card's sign-in is always a shared one.
 */
export function parseCardSecret(value: unknown): { secret: string; shared: boolean } {
  const body = record(value);
  return { secret: shortText(body.secret, "secret"), shared: flag(body.shared, true) };
}

/** Unsaid, a device is taken to be shared. */
export function parsePersonalCode(value: unknown): { code: string; shared: boolean } {
  const body = record(value);
  return { code: shortText(body.code, "code"), shared: flag(body.shared, true) };
}

export function parseClassCode(value: unknown): { code: string; name: string | null; shared: boolean } {
  const body = record(value);
  let name: string | null = null;
  if (body.name !== undefined) {
    const checked = typeof body.name === "string" ? checkName(body.name) : null;
    if (!checked || "problem" in checked) throw new ApiFormatError("name is not a name.");
    name = checked.name;
  }
  return { code: shortText(body.code, "code"), name, shared: flag(body.shared, true) };
}

export function parseCardKind(value: unknown): CardKind {
  const kind = record(value).kind;
  if (kind !== "own" && kind !== "shared") throw new ApiFormatError("kind should be own or shared.");
  return kind;
}

/** A teacher's answer to someone waiting. `studentId`: they are this student, already in the class. */
export function parseAnswer(value: unknown): { admit: boolean; studentId: string | null } {
  const body = record(value);
  if (typeof body.admit !== "boolean") throw new ApiFormatError("admit should be a boolean.");
  const studentId = body.studentId === undefined ? null : shortText(body.studentId, "studentId");
  return { admit: body.admit, studentId };
}

export function parseNoticeVersion(value: unknown): { version: string } {
  return { version: shortText(record(value).version, "version") };
}
