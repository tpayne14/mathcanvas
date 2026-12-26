/**
 * What the board, which downloads none of src/class, may know about a teacher: whether one was last signed in here
 * (src/class/logic/boards/identity.ts keeps it, and forgets it on signing out), and where the Class button leads
 * without a license.
 */
export const TEACHER_KEY = "mathcanvas-class-me";

export function teacherRemembered(): boolean {
  try {
    return localStorage.getItem(TEACHER_KEY) !== null;
  } catch {
    return false;
  }
}

export const LICENSE_PATH = "/class/license";
