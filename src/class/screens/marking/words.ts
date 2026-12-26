/** What a teacher reads about students' work. */
import {
  CircleCheck,
  CircleDashed,
  Circle,
  Clock,
  CloudCheck,
  CloudOff,
  CloudUpload,
  Eye,
  RotateCcw,
  TimerOff,
  WifiOff,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { TeacherMark } from "../../../../shared/marking";
import type { WorkStatus } from "../../../../shared/work";
import type { SaveState } from "../../logic/marking/editor";
import type { Status } from "../../logic/sync/sync";
import { shownMark, type Cell, type Flag, type Shown } from "../../logic/marking/grid";
import { where } from "../boards/words";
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

const list = (words: string[]) =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

/** `unreadable`: the ids whose points can't be read; one that is no question's is the whole work. */
export function saveWords(save: SaveState, unreadable: string[], questionIds: string[]): string {
  switch (save.kind) {
    case "idle":
      return "";
    case "saving":
      return "Saving…";
    case "saved":
      return "All marks saved.";
    case "offline":
      return "No internet. Your marks aren't saved yet; they're sent when you're back online. Don't close this page.";
    case "signed_out":
      return "You've been signed out. Your marks aren't saved: sign in again in another tab, then come back to this page.";
    case "refused":
      return `Not saved. ${FAILURES[save.failure]}`;
    case "invalid": {
      const names = unreadable.map((id) => {
        const at = questionIds.indexOf(id);
        return at < 0 ? "the whole work" : `Question ${at + 1}`;
      });
      return `Not saved: the points for ${list(names)} can't be read.`;
    }
  }
}

/** The quiet mark beside the marks: whether the latest of them are saved. An icon's shape and its words, not color. */
export const SAVE_MARK = {
  saved: { words: "All marks saved", icon: CloudCheck },
  saving: { words: "Saving…", icon: CloudUpload },
  unsaved: { words: "Some marks aren't saved", icon: CloudOff },
} as const;

export type SaveMarkState = keyof typeof SAVE_MARK;

/** On the marking page: nothing typed yet is saved, as what is shown is what the server has. */
export function typedSaveMark(kind: SaveState["kind"]): SaveMarkState {
  if (kind === "idle" || kind === "saved") return "saved";
  return kind === "saving" ? "saving" : "unsaved";
}

/** On the board: the queue of the teacher's pen and notes. A look for others' changes is not saving. */
export function boardSaveMark(status: Status): SaveMarkState {
  if (where(status).warn || status.bad > 0) return "unsaved";
  return status.device === "saving" || status.unsent > 0 ? "saving" : "saved";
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
