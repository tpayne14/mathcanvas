/**
 * The math tools a student has: a test's own supports, and what the teacher turned off for the class just now. Off if
 * either says off. Access supports (read aloud, voice, themes, sizes, switch scanning, dwell) are never part of this.
 */
import type { Tools } from "../../../../shared/live";
import type { Supports } from "../../../../shared/work";

export function allowedTools(test: boolean, supports: Supports | null, rooms: readonly Tools[]): Tools {
  return {
    calculator: (!test || Boolean(supports?.calculator)) && rooms.every((tools) => tools.calculator),
    hints: (!test || Boolean(supports?.hints)) && rooms.every((tools) => tools.hints),
  };
}
