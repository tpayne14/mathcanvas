/** Signing a student in, once they have shown a card or code, or been let in. */
import type { JoinWay } from "../../shared/join";
import type { Env } from "./env";
import { endSession } from "./liveRooms";
import { createSession, sessionToken } from "./sessions";
import { accessUntil } from "./studentAccess";

/**
 * The session cookie, or null when the student has no open class. The session this browser had, on a shared device
 * perhaps someone else's, is ended.
 */
export async function signInStudent(
  env: Env,
  request: Request,
  studentId: string,
  sharedDevice: boolean,
  way: JoinWay,
  now: number,
): Promise<string | null> {
  const db = env.DB;
  const classEndsAt = await accessUntil(db, studentId, now);
  if (classEndsAt === null) return null;
  const old = sessionToken(request);
  if (old) await endSession(env, old);
  const { cookie } = await createSession(db, { actor: { kind: "student", studentId }, sharedDevice, classEndsAt }, now);
  await db
    .prepare(
      `INSERT INTO student_joins (student_id, joined_at, way) VALUES (?1, ?2, ?3)
       ON CONFLICT (student_id) DO UPDATE SET joined_at = excluded.joined_at, way = excluded.way`,
    )
    .bind(studentId, now, way)
    .run();
  return cookie;
}
