/** What the daily run clears away: everything past its time. */
export async function deleteExpired(db: D1Database, now: number): Promise<void> {
  await db.batch(
    [
      "DELETE FROM sessions WHERE expires_at <= ?1",
      "DELETE FROM sign_ins WHERE expires_at <= ?1",
      // With the names of people who were never let in.
      "DELETE FROM join_requests WHERE expires_at <= ?1",
      "DELETE FROM class_codes WHERE closes_at <= ?1",
    ].map((sql) => db.prepare(sql).bind(now)),
  );
}
