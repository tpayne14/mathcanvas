/** What has been given to a class: the grid, releasing, corrections, adding students, taking it back. */
import { ApiFormatError, record } from "../../../shared/api";
import { withTeacherMarks } from "../../../shared/marking";
import { parseQuestions, type Keys, type Question, type Settings } from "../../../shared/questions";
import { parseAddStudents, parseGivenChange, type LeaveOut } from "../../../shared/work";
import { visibleRoster } from "../access/lists";
import { logStatement } from "../accessLog";
import { ApiError, json, type Route, type RouteContext } from "../app";
import { retryCleanups } from "../boards";
import { requireAccess, requireUser } from "../http";
import { newId } from "../ids";
import { loadWorks, resultOf, statusOf, WORK_SELECT, type WorkRow } from "../work";

interface GivenRow {
  id: string;
  /** Null once the original has been deleted. */
  assignment_id: string | null;
  class_id: string;
  organization_id: string;
  title: string;
  settings: string;
  questions: string;
  given_at: number;
  released_at: number | null;
}

/** One work for each student, with their own seed. Fewer questions: as chosen, or else from their profile. */
export function addWorks(
  db: D1Database,
  givenId: string,
  organizationId: string,
  students: string[],
  leaveOut: LeaveOut,
  questions: Question[],
): D1PreparedStatement {
  const seeds = crypto.getRandomValues(new Uint32Array(students.length));
  const half = questions.filter((_, i) => i % 2 === 1).map((q) => q.id);
  const rows = students.map((student, i) => ({
    id: newId(),
    student,
    seed: seeds[i]!,
    leftOut: leaveOut[student] ?? null,
  }));
  return db
    .prepare(
      `INSERT INTO works (id, given_id, organization_id, student_id, seed, left_out)
       SELECT json_extract(j.value, '$.id'), ?1, ?2, json_extract(j.value, '$.student'), json_extract(j.value, '$.seed'),
         COALESCE(json_extract(j.value, '$.leftOut'),
           CASE WHEN p.fewer_questions = 1 THEN ?4 ELSE '[]' END)
       FROM json_each(?3) j
       LEFT JOIN student_profiles p ON p.student_id = json_extract(j.value, '$.student') WHERE true
       ON CONFLICT (given_id, student_id) DO NOTHING`,
    )
    .bind(givenId, organizationId, JSON.stringify(rows), JSON.stringify(half));
}

/** The given, once the rules allow this of the signed-in teacher or aide for its class. */
async function given(context: RouteContext, action: "class.see" | "assignments.manage" | "answerkey.get") {
  const userId = await requireUser(context);
  const row = await context.env.DB.prepare("SELECT * FROM givens WHERE id = ?1")
    .bind(context.params.givenId)
    .first<GivenRow>();
  if (!row) throw new ApiError("not_found");
  await requireAccess(context, { action, classId: row.class_id });
  return { userId, row };
}

/** Every student's result is worked out again, the next time it is asked for. */
const recheck = (db: D1Database, givenId: string) =>
  db.prepare("UPDATE works SET rev = rev + 1 WHERE given_id = ?1").bind(givenId);

const summary = (row: GivenRow) => {
  const settings = JSON.parse(row.settings) as Settings;
  return {
    id: row.id,
    classId: row.class_id,
    title: row.title,
    due: settings.due,
    test: settings.test !== null,
    givenAt: row.given_at,
    releasedAt: row.released_at,
  };
};

export const givenRoutes: readonly Route[] = [
  {
    method: "GET",
    path: "/api/classes/:classId/given",
    async handler(context) {
      await requireUser(context);
      const classId = context.params.classId!;
      await requireAccess(context, { action: "class.see", classId });
      const { results } = await context.env.DB.prepare("SELECT * FROM givens WHERE class_id = ?1 ORDER BY given_at, id")
        .bind(classId)
        .all<GivenRow>();
      return json({ given: results.map(summary) });
    },
  },
  {
    // The students this person may see, with where each has got to. Opening one student's work is logged; this isn't.
    method: "GET",
    path: "/api/given/:givenId",
    async handler(context) {
      const { userId, row } = await given(context, "class.see");
      const { env, now } = context;
      const roster = await visibleRoster(env.DB, userId, row.class_id, now);
      const { results } = await env.DB.prepare(`${WORK_SELECT} WHERE w.given_id = ?1`).bind(row.id).all<WorkRow>();
      const seen = results.filter((w) => roster.some((s) => s.id === w.student_id));
      const works = await loadWorks(env.DB, seen, { answers: "stale" });
      const students = [];
      for (const work of works) {
        const result = await resultOf(env.DB, work);
        students.push({
          workId: work.row.id,
          studentId: work.row.student_id,
          name: roster.find((s) => s.id === work.row.student_id)!.name,
          status: statusOf(work),
          mark: withTeacherMarks(result, work.questions, work.marks),
          late: result.late,
          offline: result.offline,
          afterTime: result.afterTime,
        });
      }
      students.sort((a, b) => a.name.localeCompare(b.name) || (a.studentId < b.studentId ? -1 : 1));
      return json({
        ...summary(row),
        settings: JSON.parse(row.settings),
        questions: JSON.parse(row.questions),
        students,
      });
    },
  },
  {
    method: "GET",
    path: "/api/given/:givenId/key",
    async handler(context) {
      const { row } = await given(context, "answerkey.get");
      const keys = await context.env.DB.prepare("SELECT keys FROM given_keys WHERE given_id = ?1")
        .bind(row.id)
        .first<string>("keys");
      return json({ keys: JSON.parse(keys ?? "{}") });
    },
  },
  {
    method: "PATCH",
    path: "/api/given/:givenId",
    async handler(context) {
      await requireUser(context);
      const change = parseGivenChange(context.body);
      const { row } = await given(context, "assignments.manage");
      const { env, now } = context;
      const settings = JSON.parse(row.settings) as Settings;
      if (change.due !== undefined) settings.due = change.due;
      if (change.lockAfterDue !== undefined) settings.lockAfterDue = change.lockAfterDue;
      await env.DB.batch([
        env.DB.prepare("UPDATE givens SET settings = ?2, released_at = COALESCE(released_at, ?3) WHERE id = ?1").bind(
          row.id,
          JSON.stringify(settings),
          change.released ? now : null,
        ),
        // Late and locked depend on the due date.
        recheck(env.DB, row.id),
      ]);
      return json({ status: "ok" });
    },
  },
  {
    // A correction, sent on purpose: these questions and their keys replace the ones with the same ids. Answers already
    // in are checked again; what a teacher marked is never touched.
    method: "POST",
    path: "/api/given/:givenId/correct",
    maxBodyBytes: 256 * 1024,
    async handler(context) {
      await requireUser(context);
      const body = record(context.body);
      const { questions, keys } = parseQuestions(body.questions, body.keys);
      const { row } = await given(context, "assignments.manage");
      const { env } = context;
      const old = JSON.parse(row.questions) as Question[];
      if (questions.some((q) => old.find((o) => o.id === q.id)?.type !== q.type)) {
        throw new ApiFormatError("only the questions given, of the same kind.");
      }
      const oldKeys = JSON.parse(
        (await env.DB.prepare("SELECT keys FROM given_keys WHERE given_id = ?1").bind(row.id).first<string>("keys")) ??
          "{}",
      ) as Keys;
      await env.DB.batch([
        env.DB.prepare("UPDATE givens SET questions = ?2 WHERE id = ?1").bind(
          row.id,
          JSON.stringify(old.map((o) => questions.find((q) => q.id === o.id) ?? o)),
        ),
        env.DB.prepare("UPDATE given_keys SET keys = ?2 WHERE given_id = ?1").bind(
          row.id,
          JSON.stringify({ ...oldKeys, ...keys }),
        ),
        recheck(env.DB, row.id),
      ]);
      return json({ status: "ok" });
    },
  },
  {
    method: "POST",
    path: "/api/given/:givenId/students",
    async handler(context) {
      await requireUser(context);
      const wanted = parseAddStudents(context.body);
      const { userId, row } = await given(context, "assignments.manage");
      const { env, now } = context;
      const roster = await visibleRoster(env.DB, userId, row.class_id, now);
      if (wanted.studentIds.some((id) => !roster.some((s) => s.id === id))) throw new ApiError("not_found");
      await addWorks(
        env.DB,
        row.id,
        row.organization_id,
        wanted.studentIds,
        wanted.leaveOut,
        JSON.parse(row.questions),
      ).run();
      return json({ status: "ok" });
    },
  },
  {
    method: "DELETE",
    path: "/api/given/:givenId",
    async handler(context) {
      const { userId, row } = await given(context, "assignments.manage");
      const { env, now } = context;
      await env.DB.batch([
        env.DB.prepare("DELETE FROM givens WHERE id = ?1").bind(row.id),
        logStatement(
          env.DB,
          {
            organizationId: row.organization_id,
            classId: row.class_id,
            userId,
            action: "delete",
            targetKind: "board",
            targetId: null,
          },
          now,
        ),
      ]);
      await retryCleanups(env, 40);
      return json({ status: "ok" });
    },
  },
];
