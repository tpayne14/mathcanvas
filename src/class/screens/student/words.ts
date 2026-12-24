/** What students read. Short, everyday words: a middle schooler's. */
import type { CameraProblem } from "../../logic/camera";
import type { JoinProblem } from "../../logic/student";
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
