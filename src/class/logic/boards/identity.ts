/**
 * Who was last signed in as a teacher in this browser, so their boards open without internet. It is only used when the
 * server can't be asked, and forgotten on signing out and when the server says the session is over.
 */
import type { MeBody } from "../../../../shared/auth";
import { parseMe } from "../../../../shared/replies";
import { TEACHER_KEY as KEY } from "../../../persistence/teacherDevice";

export function rememberMe(me: MeBody): void {
  try {
    // Which classes are about to be deleted is asked anew each time; their names aren't kept here.
    localStorage.setItem(KEY, JSON.stringify({ ...me, deletions: undefined }));
  } catch {
    // Blocked or full: boards then need the internet to open.
  }
}

export function forgetMe(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing kept.
  }
}

export function rememberedMe(): MeBody | null {
  try {
    const found = localStorage.getItem(KEY);
    return found ? parseMe(JSON.parse(found)) : null;
  } catch {
    return null;
  }
}
