/** What a teacher reads about students' work. */
import { CircleCheck, CircleDashed, Circle, Clock, Eye, RotateCcw, TimerOff, WifiOff } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { TeacherMark } from "../../../../shared/marking";
import type { WorkStatus } from "../../../../shared/work";
import type { SaveState } from "../../logic/marking/editor";
import { shownMark, type Cell, type Flag, type Shown } from "../../logic/marking/grid";
import { FAILURES } from "../words";

export const STATUS: Record<WorkStatus, { words: string; icon: LucideIcon }> = {
  not_started: { words: "Not started", icon: Circle },
  started: { words: "Started", icon: CircleDashed },
  handed_in: { words: "Handed in", icon: CircleCheck },
  returned: { words: "Sent back", icon: RotateCcw },
};

export const FLAGS: Record<Flag, { words: string; icon: LucideIcon }> = {
  late: { words: "Late", icon: Clock },
  offline: { words: "Done offline", icon: WifiOff },
  after_time: { words: "After the time", icon: TimerOff },
  needs_look: { words: "Needs a look", icon: Eye },
};

export const markText = (mark: Shown) =>
  mark.kind === "points" ? `${mark.points} of ${mark.outOf} points` : mark.kind === "done" ? "Done" : "Not yet";

/** "Ana R., Linear equations: handed in, 8 of 10 points, late". */
export function cellName(student: string, title: string, cell: Cell): string {
  const mark = shownMark(cell);
  const parts = [
    STATUS[cell.status].words.toLowerCase(),
    ...(mark ? [markText(mark).toLowerCase()] : []),
    ...cell.flags.map((f) => FLAGS[f].words.toLowerCase()),
  ];
  return `${student}, ${title}: ${parts.join(", ")}`;
}

export function saveWords(save: SaveState): string {
  switch (save.kind) {
    case "idle":
      return "";
    case "saving":
      return "Saving…";
    case "saved":
      return "Marks saved.";
    case "offline":
      return "No internet. What you typed is kept here and is sent when you're back online.";
    case "signed_out":
      return "You've been signed out. What you typed is kept in this tab: sign in again and open this work.";
    case "refused":
      return `Not saved. ${FAILURES[save.failure]}`;
    case "invalid":
      return "Not saved. Check the points marked below.";
  }
}

export const NOT_COUNTED = {
  after_hand_in: "came after they handed in",
  after_time: "came after the test's time ran out",
  after_due: "was made after the due date",
  after_release: "came after they could see the answers",
  no_tries: "was after their last try",
} as const;

export const when = (time: number) =>
  new Date(time).toLocaleString("en-US", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });

/** A teacher's mark on one question (or the whole), in words; null when there is none. */
export function teacherMarkWords(mark: TeacherMark | undefined): string | null {
  if (!mark) return null;
  const words = [
    mark.done === null ? "" : mark.done ? "Done" : "Not yet",
    mark.points === null ? "" : `${mark.points} points`,
    mark.comment ?? "",
  ].filter(Boolean);
  return words.length ? `Teacher's mark: ${words.join(". ")}` : null;
}
