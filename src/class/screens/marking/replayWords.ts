/** What a teacher reads about one step of a replay. */
import type { Step, StepKind } from "../../logic/marking/replay";
import { NOT_COUNTED } from "./words";

const DID: Record<StepKind, string> = {
  added: "Added something",
  removed: "Took something away",
  changed: "Changed something",
  answered: "Answered",
  other: "",
};

const clock = (time: number) =>
  new Date(time).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).toLowerCase();

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

function since(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  const many = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;
  if (minutes < 1) return "less than a minute";
  if (minutes < 60) return many(minutes, "minute");
  if (minutes < 24 * 60) return many(Math.floor(minutes / 60), "hour");
  return many(Math.floor(minutes / (24 * 60)), "day");
}

/**
 * "2:41 pm, 3 minutes after they started; made offline". `started`: when the work was first opened. Work made
 * offline is told by the device's time (when it was done), the rest by the server's.
 */
export function stepWords(
  step: Step,
  { started, kind, by, question }: { started: number; kind: StepKind; by: string | null; question?: number },
): string {
  const time = step.offline ? step.deviceAt : step.at;
  const day = sameDay(time, started)
    ? ""
    : `${new Date(time).toLocaleDateString("en-US", { month: "long", day: "numeric" })}, `;
  const after = time >= started ? `, ${since(time - started)} after they started` : "";
  const notes = [step.offline ? "made offline" : "", step.late ? "after the work was locked" : ""].filter(Boolean);
  return [
    `${day}${clock(time)}${after}${notes.map((n) => `; ${n}`).join("")}.`,
    by === null ? "" : `By ${by}.`,
    DID[kind] ? `${DID[kind]}${question ? ` question ${question}` : ""}.` : "",
    step.answer?.notCounted ? `It doesn't count: it ${NOT_COUNTED[step.answer.notCounted]}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
