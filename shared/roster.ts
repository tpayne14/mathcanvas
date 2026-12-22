/**
 * Student names, class lists read from CSV or pasted text, and CSV written back out. Used by the app (to show a list
 * before it is sent) and by the server (which checks every name again).
 */

export const NAME_MAX = 80;
export const ROSTER_MAX = 200;
const TEXT_MAX = 100_000;

// Control characters, line separators, and the marks that reorder text on screen.
const HIDDEN = /[\p{Cc}\u200E\u200F\u2028\u2029\u202A-\u202E\u2066-\u2069]/u;

export type NameProblem = "control-character" | "empty" | "too-long";

/** The name as it is kept (spaces tidied), or what is wrong with it. */
export function checkName(raw: string): { name: string } | { problem: NameProblem } {
  if (HIDDEN.test(raw)) return { problem: "control-character" };
  const name = raw.normalize("NFC").replace(/\s+/g, " ").trim();
  if (!/[\p{L}\p{N}\p{P}\p{S}]/u.test(name)) return { problem: "empty" };
  return [...name].length > NAME_MAX ? { problem: "too-long" } : { name };
}

/** For telling whether two names are probably one person. Never used to join records by itself. */
export const nameKey = (name: string) => name.normalize("NFC").replace(/\s+/g, " ").trim().toLocaleLowerCase("en-US");

export interface RosterRow {
  name: string;
  line: number;
  /** The same name appeared higher up. Kept: two students can share a name. */
  duplicate: boolean;
}

export interface Roster {
  rows: RosterRow[];
  problems: { line: number; problem: NameProblem | "quote" | "needs-header" }[];
  /** More than ROSTER_MAX names: the rest were not read, and the list shouldn't be sent. */
  tooMany: boolean;
}

interface Line {
  line: number;
  cells: string[];
}

function delimiterOf(text: string): string {
  const counts = new Map([",", ";", "\t"].map((d) => [d, 0]));
  let quoted = false;
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && (char === "\n" || char === "\r")) {
      if ([...counts.values()].some((n) => n > 0)) break;
    } else if (!quoted && counts.has(char)) counts.set(char, counts.get(char)! + 1);
  }
  return [...counts].reduce((best, next) => (next[1] > best[1] ? next : best))[0];
}

function split(text: string, delimiter: string): { lines: Line[]; unclosed: number | null } {
  const lines: Line[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let startedOn = 1;
  const endRow = () => {
    cells.push(cell);
    if (cells.some((c) => c.trim() !== "")) lines.push({ line: startedOn, cells });
    cells = [];
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') quoted = false;
      else {
        cell += char;
        if (char === "\n") line++;
      }
    } else if (char === '"' && cell.trim() === "") {
      cell = "";
      quoted = true;
    } else if (char === delimiter) {
      cells.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      endRow();
      line++;
      startedOn = line;
    } else cell += char;
  }
  if (quoted) return { lines, unclosed: startedOn };
  endRow();
  return { lines, unclosed: null };
}

const FIRST = ["first", "first name", "firstname", "given name"];
const LAST = ["last", "last name", "lastname", "surname", "family name"];
const WHOLE = ["name", "student", "student name", "full name"];

/** Comma, semicolon or tab; with or without a header row; one name column, or first and last. */
export function parseRoster(input: string): Roster {
  const roster: Roster = { rows: [], problems: [], tooMany: input.length > TEXT_MAX };
  const text = input.slice(0, TEXT_MAX).replace(/^\uFEFF/, "");
  const { lines, unclosed } = split(text, delimiterOf(text));
  if (unclosed !== null) roster.problems.push({ line: unclosed, problem: "quote" });
  if (lines.length === 0) return roster;

  const heads = lines[0]!.cells.map((c) => c.trim().toLowerCase());
  const column = (words: string[]) => heads.findIndex((head) => words.includes(head));
  const [whole, first, last] = [column(WHOLE), column(FIRST), column(LAST)];
  const header = whole >= 0 || first >= 0 || last >= 0;
  // Without a header, a third column could be anything (an address, a number), so none of it is guessed at.
  if (!header && lines.some((l) => l.cells.length > 2)) {
    roster.problems.push({ line: lines[0]!.line, problem: "needs-header" });
    return roster;
  }

  const seen = new Set<string>();
  for (const { line, cells } of header ? lines.slice(1) : lines) {
    const parts = !header ? cells : first >= 0 || last >= 0 ? [cells[first], cells[last]] : [cells[whole]];
    // A cell that was escaped on export ('=…) comes back as it was.
    const raw = parts.map((p) => (p ?? "").replace(/^ *'(?=[=+\-@])/, "")).filter((p) => p !== "");
    if (raw.length === 0) continue;
    if (roster.rows.length >= ROSTER_MAX) {
      roster.tooMany = true;
      break;
    }
    const checked = checkName(raw.join(" "));
    if ("problem" in checked) {
      roster.problems.push({ line, problem: checked.problem });
      continue;
    }
    const key = nameKey(checked.name);
    roster.rows.push({ name: checked.name, line, duplicate: seen.has(key) });
    seen.add(key);
  }
  return roster;
}

/** A spreadsheet would run a cell starting with = + - or @ as a formula, so it is written as text. */
export function csvCell(value: string): string {
  const formula = /^[=+\-@\t\r]/.test(value);
  const safe = formula ? `'${value}` : value;
  return formula || /[",;\t\r\n]|^ | $/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function classListCsv(names: readonly string[]): string {
  return "\uFEFF" + ["Name", ...names.map(csvCell)].map((line) => `${line}\r\n`).join("");
}
