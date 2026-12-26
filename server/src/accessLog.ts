/**
 * The access log (docs/phase3-plan.md, section 3): who opened a student's work or goals, exported or deleted, and when. Ids
 * only, never names. Read by routes/accessLog.ts, which finds the names of people of the organization.
 */
import { newId } from "./ids";

export interface LogEntry {
  organizationId: string;
  classId: string | null;
  /** Null: MathCanvas itself (the yearly deletion). */
  userId: string | null;
  action: "open_work" | "open_goals" | "export" | "export_goals" | "delete";
  targetKind: "class" | "student" | "board" | "goal";
  /** Null only for a deletion. */
  targetId: string | null;
}

export function logStatement(db: D1Database, entry: LogEntry, now: number): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO access_log (id, organization_id, class_id, actor_kind, actor_id, action, target_kind, target_id, at)
       VALUES (?1, ?2, ?3, CASE WHEN ?4 IS NULL THEN 'system' ELSE 'staff' END, ?4, ?5, ?6, ?7, ?8)`,
    )
    .bind(
      newId(),
      entry.organizationId,
      entry.classId,
      entry.userId,
      entry.action,
      entry.targetKind,
      entry.targetId,
      now,
    );
}

/** For the steps that show a student's work to a teacher or aide (B5 on): call it when the work is opened. */
export async function logOpenWork(
  db: D1Database,
  entry: Pick<LogEntry, "organizationId" | "classId" | "userId" | "targetKind" | "targetId">,
  now: number,
): Promise<void> {
  await logStatement(db, { ...entry, action: "open_work" }, now).run();
}
