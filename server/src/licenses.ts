/**
 * Licenses (docs/phase3-plan.md, step F1). An organization is licensed on a day if one of its licenses covers that day
 * and hasn't been ended. Without that it can't make classes, and its classes are read-only: what changes a class or a
 * student is refused as `license_ended` (requireAccess in http.ts, and the two routes that don't go through it), while
 * reading, downloading, the access log, deleting and signing out go on working.
 */
import type { LicenseState } from "../../shared/license";
import { todayFor } from "./access/dates";
import { ApiError } from "./app";

/** SQL: true while license `l` covers the day `today` (a parameter). */
const COVERS = (today: string) => `l.ended_at IS NULL AND l.starts_on <= ${today} AND l.ends_on >= ${today}`;

export type Licensed = { organizationId: string } | { classId: string } | { studentId: string };

/** Refuses with `license_ended` unless the organization, or that of the class or student, is licensed today. */
export async function requireLicense(db: D1Database, of: Licensed, now: number): Promise<void> {
  const [organization, id] =
    "organizationId" in of
      ? ["?1", of.organizationId]
      : "classId" in of
        ? ["(SELECT organization_id FROM classes WHERE id = ?1)", of.classId]
        : ["(SELECT organization_id FROM students WHERE id = ?1)", of.studentId];
  const live = await db
    .prepare(`SELECT 1 AS live FROM licenses l WHERE l.organization_id = ${organization} AND ${COVERS("?2")}`)
    .bind(id, todayFor(now))
    .first();
  if (!live) throw new ApiError("license_ended");
}

export interface LicenseDays {
  starts_on: string;
  ends_on: string;
  ended_at: number | null;
}

const dayAfter = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * Whether these licenses cover the day of `now`, and until when: the last day of the unbroken run of licenses that
 * covers it (a renewal that follows on counts), or else the last day any license covered.
 */
export function licenseState(licenses: readonly LicenseDays[], now: number): LicenseState {
  const today = todayFor(now);
  const standing = licenses.filter((l) => l.ended_at === null).sort((a, b) => (a.starts_on < b.starts_on ? -1 : 1));
  let until: string | null = null;
  for (const l of standing)
    if (l.starts_on <= today && l.ends_on >= today && l.ends_on > (until ?? "")) until = l.ends_on;
  if (until !== null) {
    for (const l of standing) if (l.starts_on <= dayAfter(until) && l.ends_on > until) until = l.ends_on;
    return { live: true, until };
  }
  for (const l of licenses) {
    const ended = l.ended_at === null ? l.ends_on : todayFor(l.ended_at);
    const last = ended < l.ends_on ? ended : l.ends_on;
    // Not one that is still to come, or was cancelled before it started.
    if (l.starts_on <= today && last >= l.starts_on && last > (until ?? "")) until = last;
  }
  return { live: false, until };
}

/** The state of each of these organizations. */
export async function licenseStates(
  db: D1Database,
  organizationIds: readonly string[],
  now: number,
): Promise<Map<string, LicenseState>> {
  const { results } = await db
    .prepare(
      `SELECT organization_id, starts_on, ends_on, ended_at FROM licenses
       WHERE organization_id IN (SELECT value FROM json_each(?1))`,
    )
    .bind(JSON.stringify(organizationIds))
    .all<LicenseDays & { organization_id: string }>();
  return new Map(
    organizationIds.map((id) => [
      id,
      licenseState(
        results.filter((l) => l.organization_id === id),
        now,
      ),
    ]),
  );
}
