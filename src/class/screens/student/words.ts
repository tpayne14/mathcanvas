/** What students read. Short, everyday words: a middle schooler's. */
import type { CameraProblem } from "../../logic/camera";
import type { JoinProblem } from "../../logic/student";
import type { Mark } from "../../../../shared/marking";
import type { WorkStatus } from "../../../../shared/work";
import { FAILURES, NAME_PROBLEMS } from "../words";

export function joinWords(problem: JoinProblem): string {
  switch (problem) {
    case "wrong-card":
      return "That card doesn't work. It may be used up, or your teacher made a new one. Ask your teacher.";
    case "wrong-code":
      return "That code didn't work. Check it, or ask your teacher.";
    case "no-such-class":
      return "No class is open with that code right now. Check it, or ask your teacher.";
    case "not-a-code":
      return "That isn't a whole code. Check the letters and numbers. Codes don't use 0, O, 1, I or L.";
    case "rate_limited":
      return "Too many tries. Wait a minute, then try again.";
    case "limit":
      return "Too many people are waiting. Tell your teacher.";
    case "control-character":
    case "empty":
    case "too-long":
      return `Your name ${NAME_PROBLEMS[problem]}.`;
    default:
      return FAILURES[problem as keyof typeof FAILURES];
  }
}

export const CAMERA_PROBLEMS: Record<CameraProblem, string> = {
  refused: "The camera isn't allowed. Type a code instead, or allow the camera in your browser and try again.",
  missing: "There's no camera here. Type a code instead.",
  busy: "Another program is using the camera. Close it and try again, or type a code instead.",
  failed: "The camera didn't start. Try again, or type a code instead.",
};

/** "Due Friday, January 9", in the student's own time zone. */
export const dueWords = (due: number) =>
  `Due ${new Date(due).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}`;

/** A test's time is already this student's own, extra time included. */
export const testWords = (minutes: number | null) =>
  minutes === null ? "No time limit" : `${minutes} ${minutes === 1 ? "minute" : "minutes"}, with your extra time`;

export const WORK_STATUS: Record<WorkStatus, string> = {
  not_started: "Not started",
  started: "Started",
  handed_in: "Handed in",
  returned: "Sent back to fix",
};

export const WORK_BUTTON: Record<WorkStatus, string> = {
  not_started: "Open",
  started: "Keep working",
  handed_in: "Open",
  returned: "Fix and hand in",
};

/** The button's name says which work: "Keep working on Fractions". */
export const workButtonName = (status: WorkStatus, title: string) =>
  `${WORK_BUTTON[status]}${status === "started" ? " on" : ""} ${title}`;

export const markWords = (mark: Mark): string =>
  mark.points !== null && mark.outOf !== null
    ? `${mark.points} of ${mark.outOf} points`
    : mark.done
      ? "Done"
      : "Not yet";

export const NO_WORK = "You don't have any work yet. When your teacher gives you some, it will be here.";
export const WORK_OFFLINE = "You're offline. This list may be out of date.";

// A live lesson.
export const PAUSED = "Your teacher has paused the class.";
export const PAUSE_OVER = "You can carry on.";
export const PAUSED_WORK_SAFE = "Your work is saved.";
export const SHOWN_WORDS = {
  board: "Your teacher is showing this.",
  work: "Your teacher is showing someone's work.",
} as const;
export const SHOW_STOPPED = "Your teacher stopped showing it.";
export const SHOWN_LOADING = "Getting what your teacher is showing…";
export const SHOWN_TROUBLE = "It couldn't be fetched just now. It is tried again.";
export const BACK_TO_MINE = "Back to my work";
export const SEE_SHOWN = "See what's shown";

export const QUESTION = "Quick question";
export const QUESTION_CLOSED = "Your teacher closed the question.";
export const sendWords = (sent: boolean) => (sent ? "Send again" : "Send my answer");
export const SENDING = {
  sending: "Sending…",
  sent: "Sent. You can change it until your teacher closes the question.",
  waiting: "Not sent yet. It goes when you're connected again.",
} as const;

/** The button's own words say what pressing it does next; `className` is added when there are several classes. */
export const stuckWords = (stuck: boolean, className?: string) =>
  `${stuck ? "I'm not stuck any more" : "I'm stuck"}${className ? ` in ${className}` : ""}`;
export const STUCK_SAID = "Your teacher can see you asked for help.";
export const UNSTUCK_SAID = "You're not marked as stuck.";
export const NOT_IN_CLASS = "This isn't joined to your class yet. Try again in a moment.";
