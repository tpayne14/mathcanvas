/**
 * Checking one answer against its key. Pure, and the same on the device (practice checked right away) and on the
 * server (which always checks again itself, and alone for anything held back).
 *
 * "look": the computer can't tell, so the teacher looks. It is never "wrong" for something it couldn't read.
 */
import { COMPARE_BUDGET, compareMath, compareRead, mathValue, type Budget } from "./mathCompare";
import { readAnswer } from "./mathRead";
import type { Answer, Key, Question } from "./questions";

export type Verdict = "right" | "wrong" | "partly" | "look" | "none";

/** One line, cell, point or pair. "form": right value, not the form asked for. */
export type Part = "right" | "wrong" | "look" | "form" | "none";

export interface Checked {
  verdict: Verdict;
  /** 0 to 1 of the question's points. */
  share: number;
  /** For each line, cell (by "row,column"), item (by id) or point, where there are several. */
  parts?: Record<string, Part>;
  /** The right value, not the form the teacher asked for. */
  form?: boolean;
}

const RIGHT: Checked = { verdict: "right", share: 1 };
const WRONG: Checked = { verdict: "wrong", share: 0 };
const LOOK: Checked = { verdict: "look", share: 0 };
const NONE: Checked = { verdict: "none", share: 0 };

/** From the right and wrong parts of an answer. */
function together(parts: Record<string, Part>, right: number, total: number, partial: boolean): Checked {
  const all = Object.values(parts);
  if (right === total && all.every((p) => p === "right")) return { ...RIGHT, parts };
  const unsure = all.includes("look");
  const share = partial ? Math.max(0, Math.min(right, total)) / total : 0;
  // All or nothing: one part plainly wrong settles it, whatever can't be read elsewhere.
  if (!partial && all.some((p) => p === "wrong" || p === "form" || p === "none")) return { ...WRONG, parts };
  if (unsure) return { verdict: "look", share, parts };
  return share > 0 && share < 1 ? { verdict: "partly", share, parts } : { ...WRONG, parts };
}

const PART: Record<ReturnType<typeof compareMath>, Part> = {
  equal: "right",
  different: "wrong",
  unsure: "look",
  form: "form",
};

function math(text: string, key: Key, budget: Budget): Checked {
  if (!text.trim()) return NONE;
  const result = compareMath(
    text,
    key.answer ?? "",
    { form: key.form ?? "equal", tolerance: key.tolerance ?? 0 },
    budget,
  );
  if (result === "equal") return RIGHT;
  if (result === "unsure") return LOOK;
  return result === "form" ? { ...WRONG, form: true } : WRONG;
}

function picks(chosen: string[], correct: string[], partial: boolean): Checked {
  if (chosen.length === 0) return NONE;
  const hits = chosen.filter((id) => correct.includes(id)).length;
  if (hits === correct.length && chosen.length === correct.length) return RIGHT;
  const share = partial ? Math.max(0, hits - (chosen.length - hits)) / correct.length : 0;
  return share > 0 ? { verdict: "partly", share } : WRONG;
}

function points(given: [number, number][], key: Key, partial: boolean, budget: Budget): Checked {
  if (given.length === 0) return NONE;
  const tolerance = key.tolerance ?? 0.25;
  const near = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= tolerance + 1e-9;
  const parts: Record<string, Part> = {};
  if (key.line !== undefined) {
    const line = readAnswer(key.line);
    if (line?.kind !== "one") return LOOK;
    // Only points apart from each other show a line.
    const apart = given.filter((p, i) => given.findIndex((q) => near(p, q)) === i);
    given.forEach((p, i) => (parts[i] = onLine(p, key.line!, tolerance, budget)));
    if (Object.values(parts).includes("look")) return { ...LOOK, parts };
    const on = given.filter((p, i) => apart.includes(p) && parts[i] === "right").length;
    return together(parts, on, Math.max(2, apart.length), partial);
  }
  const wanted = key.points ?? [];
  const free = [...wanted];
  let extra = 0;
  given.forEach((p, i) => {
    const at = free.findIndex((q) => near(p, q));
    if (at >= 0) free.splice(at, 1);
    else extra++;
    parts[i] = at >= 0 ? "right" : "wrong";
  });
  const hits = wanted.length - free.length;
  return together(parts, Math.max(0, hits - extra), wanted.length, partial);
}

/** Whether the point is on the line (or curve) the key writes, to within the tolerance up and down or across. */
function onLine([x, y]: [number, number], line: string, tolerance: number, budget: Budget): Part {
  const written = readAnswer(line);
  if (written?.kind !== "one") return "look";
  const s = written.s;
  if (s.kind !== "rel" || s.op !== "=") return "look";
  // left − right at a point.
  const off = (px: number, py: number) =>
    mathValue(s.l, { x: px, y: py }, budget) - mathValue(s.r, { x: px, y: py }, budget);
  const here = off(x, y);
  if (!Number.isFinite(here)) return "look";
  const slack = 1e-6 * Math.max(1, Math.abs(x), Math.abs(y));
  if (Math.abs(here) <= slack) return "right";
  if (tolerance > 0) {
    for (const [dx, dy] of [
      [tolerance, 0],
      [0, tolerance],
    ] as const) {
      const ends = [off(x - dx, y - dy), off(x + dx, y + dy)];
      if (ends.every(Number.isFinite) && Math.sign(ends[0]!) !== Math.sign(ends[1]!)) return "right";
    }
  }
  return "wrong";
}

function steps(lines: string[], given: string, key: Key, partial: boolean, budget: Budget): Checked {
  const written = lines.map((line) => line.trim()).filter(Boolean);
  if (written.length === 0) return NONE;
  const form = { form: "equal", tolerance: key.tolerance ?? 0 } as const;
  const start = readAnswer(given);
  const same = (line: string) => line.replace(/\s|\\left|\\right/g, "") === given.replace(/\s|\\left|\\right/g, "");
  const parts: Record<string, Part> = {};
  lines.forEach((line, i) => {
    if (!line.trim()) return;
    const read = readAnswer(line);
    parts[i] = !read || !start ? "look" : PART[compareRead(read, start, form, budget)];
  });
  const last = written.at(-1)!;
  // The problem copied out again is not an answer to it.
  const final = same(last) ? WRONG : math(last, key, budget);
  if (final.verdict === "right") return { ...RIGHT, parts };
  if (final.verdict === "look") return { ...LOOK, parts };
  if (!partial) return { ...final, parts };
  const counted = lines.filter((line) => line.trim() && !same(line.trim()));
  const good = lines.filter((line, i) => line.trim() && !same(line.trim()) && parts[i] === "right").length;
  if (Object.values(parts).includes("look")) return { verdict: "look", share: 0, parts };
  const share = good / (counted.length + 1);
  return share > 0 ? { verdict: "partly", share, parts } : { ...WRONG, parts };
}

export function checkAnswer(
  question: Question,
  key: Key | undefined,
  answer: Answer,
  partial: boolean,
  budget: Budget = { left: COMPARE_BUDGET * 4 },
): Checked {
  const empty = Object.values(answer).every((v) =>
    typeof v === "string" ? !v.trim() : Array.isArray(v) ? v.length === 0 : Object.keys(v as object).length === 0,
  );
  if (empty) return NONE;
  // An open answer is the teacher's to judge.
  if (question.type === "open" || !key) return LOOK;
  const wrongShape = LOOK;
  switch (question.type) {
    case "number":
      return "text" in answer ? math(answer.text, key, budget) : wrongShape;
    case "choice":
      return "chosen" in answer ? picks(answer.chosen, key.correct ?? [], partial && question.several) : wrongShape;
    case "geometry":
      if (question.labels) return "chosen" in answer ? picks(answer.chosen, key.correct ?? [], partial) : wrongShape;
      return "text" in answer ? math(answer.text, key, budget) : wrongShape;
    case "graph":
      return "points" in answer ? points(answer.points, key, partial, budget) : wrongShape;
    case "steps":
      return "lines" in answer ? steps(answer.lines, question.given, key, partial, budget) : wrongShape;
    case "table": {
      if (!("cells" in answer)) return wrongShape;
      const wanted = Object.entries(key.cells ?? {});
      const parts: Record<string, Part> = {};
      for (const [cell, right] of wanted) {
        const typed = answer.cells[cell] ?? "";
        parts[cell] = typed.trim()
          ? PART[compareMath(typed, right, { form: "equal", tolerance: key.tolerance ?? 0 }, budget)]
          : "none";
      }
      const right = Object.values(parts).filter((p) => p === "right").length;
      return together(parts, right, wanted.length, partial);
    }
    case "match": {
      if (!("pairs" in answer)) return wrongShape;
      const wanted = Object.entries(key.pairs ?? {});
      const parts: Record<string, Part> = {};
      for (const [item, target] of wanted) {
        parts[item] = answer.pairs[item] === undefined ? "none" : answer.pairs[item] === target ? "right" : "wrong";
      }
      const right = Object.values(parts).filter((p) => p === "right").length;
      return together(parts, right, wanted.length, partial);
    }
  }
}
