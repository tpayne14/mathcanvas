/** What a teacher's screens need to say about licenses and the year's end. No wording here. */
import type { MeBody } from "../../../shared/auth";
import type { ComingDeletion } from "../../../shared/license";

/** True when the organization's classes can be read, downloaded and deleted, but not made or changed. */
export function readOnly(me: MeBody, organizationId: string): boolean {
  return me.organizations.find((o) => o.id === organizationId)?.license?.live === false;
}

export interface DeletionWarning {
  deleteOn: string;
  /** Whole days until then, by this device's date; 0 on the day. */
  daysLeft: number;
  /** The last week's warning (from 24 August), not the first one (from 1 August). */
  lastWeek: boolean;
  classes: ComingDeletion[];
}

const LAST_WEEK = 7;

/** The warning to show for the classes that go next, or null. The server lists them from 1 August. */
export function deletionWarning(me: MeBody, now = new Date()): DeletionWarning | null {
  const deletions = me.deletions ?? [];
  const deleteOn = deletions.map((d) => d.deleteOn).sort()[0];
  if (!deleteOn) return null;
  const [year, month, day] = deleteOn.split("-").map(Number) as [number, number, number];
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const daysLeft = Math.max(0, Math.round((Date.UTC(year, month - 1, day) - today) / 86_400_000));
  return {
    deleteOn,
    daysLeft,
    lastWeek: daysLeft <= LAST_WEEK,
    classes: deletions.filter((d) => d.deleteOn === deleteOn),
  };
}

const hiddenKey = (userId: string, now: Date) =>
  `mathcanvas-warning-hidden:${userId}:${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;

/** Put away for the rest of today, in this tab: never for good, and the next day it is back. */
export function hideWarning(userId: string, now = new Date()): void {
  sessionStorage.setItem(hiddenKey(userId, now), "1");
}

export function warningHidden(userId: string, now = new Date()): boolean {
  return sessionStorage.getItem(hiddenKey(userId, now)) !== null;
}
