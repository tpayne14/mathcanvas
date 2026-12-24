/** A student's supports that only a teacher sets (docs/phase3-plan.md, step B7's server part). */
import { parseProfile, type ProfileBody, type Supports } from "../../../shared/work";
import { ApiError, json, type Route } from "../app";
import { requireAccess, requireStudent, requireUser } from "../http";

interface Row {
  extra_time: number;
  hints: number;
  calculator: number;
  fewer_questions: number;
  version: number;
}

export async function profileOf(db: D1Database, studentId: string): Promise<ProfileBody> {
  const row = await db.prepare("SELECT * FROM student_profiles WHERE student_id = ?1").bind(studentId).first<Row>();
  return row
    ? {
        extraTime: row.extra_time,
        hints: row.hints === 1,
        calculator: row.calculator === 1,
        fewerQuestions: row.fewer_questions === 1,
        version: row.version,
      }
    : { extraTime: 1, hints: false, calculator: false, fewerQuestions: false, version: 0 };
}

export const profileRoutes: readonly Route[] = [
  {
    method: "GET",
    path: "/api/students/:studentId/profile",
    async handler(context) {
      await requireUser(context);
      const studentId = context.params.studentId!;
      await requireAccess(context, { action: "profile.see", studentId });
      return json(await profileOf(context.env.DB, studentId));
    },
  },
  {
    method: "PUT",
    path: "/api/students/:studentId/profile",
    async handler(context) {
      await requireUser(context);
      const wanted = parseProfile(context.body);
      const studentId = context.params.studentId!;
      await requireAccess(context, { action: "profile.change", studentId });
      const { env } = context;
      const [saved] = await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO student_profiles (student_id, extra_time, hints, calculator, fewer_questions, version)
           SELECT ?1, ?2, ?3, ?4, ?5, 1 WHERE ?6 = 0 OR EXISTS
             (SELECT 1 FROM student_profiles WHERE student_id = ?1)
           ON CONFLICT (student_id) DO UPDATE SET extra_time = excluded.extra_time, hints = excluded.hints,
             calculator = excluded.calculator, fewer_questions = excluded.fewer_questions, version = version + 1
             WHERE version = ?6`,
        ).bind(
          studentId,
          wanted.extraTime,
          Number(wanted.hints),
          Number(wanted.calculator),
          Number(wanted.fewerQuestions),
          wanted.version,
        ),
        // A running test's time may be longer now.
        env.DB.prepare("UPDATE works SET rev = rev + 1 WHERE student_id = ?1").bind(studentId),
      ]);
      if (saved!.meta.changes === 0) throw new ApiError("conflict");
      return json(await profileOf(env.DB, studentId));
    },
  },
  {
    // What applies to the student's own work, and nothing else: not that questions are left out.
    method: "GET",
    path: "/api/student/supports",
    async handler(context) {
      const student = await requireStudent(context);
      const { extraTime, hints, calculator } = await profileOf(context.env.DB, student.studentId);
      return json({ extraTime, hints, calculator } satisfies Supports);
    },
  },
];
