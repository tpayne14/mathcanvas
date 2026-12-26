/**
 * The class's pauses, kept in D1 (`class_pauses`), and what they do to a test's time: while the class is paused the
 * clock stops, and the time paused is added back. All by the server's clock.
 */

export interface Pause {
  from: number;
  /** Null: still paused. */
  to: number | null;
}

/**
 * When `length` ms of running time that began at `startedAt` is over, not counting time paused. `pauses` are one
 * class's, in order, none overlapping. A pause that begins once the time is over adds nothing. While one runs, the end
 * moves on with `now`, so what is left stays what it was when the class was paused.
 */
export function endAfterPauses(startedAt: number, length: number, pauses: readonly Pause[], now: number): number {
  let end = startedAt + length;
  for (const pause of pauses) {
    const from = Math.max(pause.from, startedAt);
    if (from >= end) break;
    end += Math.max(0, (pause.to ?? now) - from);
  }
  return end;
}

/** Pausing a paused class, or resuming one that isn't, changes nothing. Returns whether anything changed. */
export async function recordPause(db: D1Database, classId: string, paused: boolean, now: number): Promise<boolean> {
  const { meta } = await db
    .prepare(
      paused
        ? `INSERT INTO class_pauses (class_id, started_at) SELECT ?1, ?2
           WHERE NOT EXISTS (SELECT 1 FROM class_pauses WHERE class_id = ?1 AND ended_at IS NULL)`
        : `UPDATE class_pauses SET ended_at = MAX(started_at, ?2) WHERE class_id = ?1 AND ended_at IS NULL`,
    )
    .bind(classId, now)
    .run();
  return meta.changes > 0;
}
