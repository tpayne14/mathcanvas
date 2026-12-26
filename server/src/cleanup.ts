import { STAFF_IDLE } from "./sessions";

/** What the daily run clears away: everything past its time. */
export async function deleteExpired(db: D1Database, now: number): Promise<void> {
  await db.batch([
    db
      .prepare("DELETE FROM sessions WHERE kind = 'staff' AND COALESCE(used_at, created_at) <= ?1")
      .bind(now - STAFF_IDLE),
    ...[
      "DELETE FROM sessions WHERE expires_at <= ?1",
      "DELETE FROM sign_ins WHERE expires_at <= ?1",
      // With the names of people who were never let in.
      "DELETE FROM join_requests WHERE expires_at <= ?1",
      "DELETE FROM class_codes WHERE closes_at <= ?1",
      // An invitation's email address is kept only while it can still be used: the account it made has its own.
      `DELETE FROM invitations WHERE accepted_at IS NOT NULL OR withdrawn_at IS NOT NULL OR expires_at <= ?1`,
    ].map((sql) => db.prepare(sql).bind(now)),
  ]);
}
