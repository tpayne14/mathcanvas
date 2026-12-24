/**
 * The student's state of an assignment's board (Phase 3, 3.10 and C1): nothing the teacher placed can be moved,
 * changed, deleted or unlocked. What the teacher placed is every question box, and what carries no `byStudent` mark and
 * wasn't left for students to change (`studentsMayChange`). Every change goes
 * through the store, which refuses one that would touch it, whatever made it (mouse, keys, voice, paste, the outline),
 * and views show those objects as locked. View state only: nothing about it is written in the board.
 */
import { deepEqual } from "./equality";
import { objectOf, pagesOf, type DocObject, type ObjectId, type WorkspaceDocument } from "./types";

/** What was on the board when it was locked that isn't an object: the teacher's pages. */
export interface TeacherLock {
  readonly pages: ReadonlySet<ObjectId>;
}

export const TEACHERS_SAYS = "Your teacher put this here. It can't be changed.";
export const LOCKED_SAYS = "It's locked. Unlock it first (Ctrl + Shift + L).";

export const teacherLockOf = (doc: WorkspaceDocument): TeacherLock => ({
  pages: new Set(pagesOf(doc).map((p) => p.id)),
});

// A question box is always the teacher's: one added while the app was in Student mode carries the student's mark.
export const isTeachers = (obj: DocObject) =>
  obj.type === "question" || (obj.byStudent !== true && obj.studentsMayChange !== true);

/** Whether `after` leaves everything of the teacher's in `before` as it was, and adds nothing as the teacher's. */
export function keepsTeachersWork(before: WorkspaceDocument, after: WorkspaceDocument, lock: TeacherLock): boolean {
  const theirs = before.order.filter((id) => isTeachers(objectOf(before, id)!));
  const kept = new Set(theirs);
  if (theirs.some((id) => !objectOf(after, id) || !deepEqual(objectOf(before, id), objectOf(after, id)))) return false;
  // Their order among themselves: the student's own may go under or over them.
  if (
    !deepEqual(
      theirs,
      after.order.filter((id) => kept.has(id)),
    )
  )
    return false;
  if (after.order.some((id) => !objectOf(before, id) && isTeachers(objectOf(after, id)!))) return false;
  const links = (doc: WorkspaceDocument) =>
    Object.entries(doc.links ?? {})
      .filter(([, link]) => kept.has(link.from.object) && kept.has(link.to.object))
      .sort(([a], [b]) => (a < b ? -1 : 1));
  if (!deepEqual(links(before), links(after))) return false;
  const pages = (doc: WorkspaceDocument) => pagesOf(doc).filter((p) => lock.pages.has(p.id));
  return deepEqual(pages(before), pages(after));
}

const views = new WeakMap<WorkspaceDocument, WorkspaceDocument>();
const lockedForStudent = new WeakSet<DocObject>();

/** The document as the student sees it: the teacher's objects locked. Made once per document. */
export function lockedView(doc: WorkspaceDocument): WorkspaceDocument {
  let view = views.get(doc);
  if (!view) {
    const objects = Object.fromEntries(
      doc.order.map((id) => {
        const obj = objectOf(doc, id)!;
        if (!isTeachers(obj)) return [id, obj];
        const locked = { ...obj, locked: true as const };
        lockedForStudent.add(locked);
        return [id, locked];
      }),
    );
    view = { ...doc, objects };
    views.set(doc, view);
  }
  return view;
}

/** Whether this object, as shown, is locked because it is the teacher's: there is no unlocking it. */
export const isTeachersLocked = (obj: DocObject | undefined): boolean => Boolean(obj && lockedForStudent.has(obj));

/** What is said for a change a lock refused. */
export const lockedSays = (doc: WorkspaceDocument, id: ObjectId | undefined): string =>
  id !== undefined && isTeachersLocked(objectOf(doc, id)) ? TEACHERS_SAYS : LOCKED_SAYS;
