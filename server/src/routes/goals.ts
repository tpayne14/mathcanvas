/**
 * A student's goals and their data (docs/phase3-plan.md, "Goals and reports"; server/README.md, "Goals"). Who may is
 * the rules' goals.see, goals.add (points) and goals.change (goals and links). Students are never let in.
 */
import { parseVersion } from "../../../shared/classes";
import { record } from "../../../shared/api";
import {
  GOALS_PER_STUDENT,
  LINKS_PER_GOAL,
  parseGoalBody,
  parseLinksWrite,
  parsePointBody,
  parsePointWrite,
  POINTS_PER_GOAL,
  type Goal,
  type GoalBody,
  type GoalPoint,
  type GoalsBody,
  type PointBody,
} from "../../../shared/goals";
import type { Question } from "../../../shared/questions";
import { logStatement, type LogEntry } from "../accessLog";
import { ApiError, json, type Route, type RouteContext } from "../app";
import { syncGoalPoints } from "../goals";
import { requireAccess, requireUser } from "../http";
import { newId } from "../ids";
import { WORK_SELECT, type WorkRow } from "../work";

/** Opening the same student's goals again within this long adds no line to the access log. */
const LOG_AGAIN_AFTER = 3_600_000;

interface GoalRow {
  id: string;
  organization_id: string;
  student_id: string;
  made_by: string;
  made_at: number;
  ended_at: number | null;
  version: number;
  body: string;
}

interface PointRow {
  id: string;
  goal_id: string;
  at: number;
  by_user: string | null;
  source: "typed" | "question";
  given_id: string | null;
  question_id: string | null;
  work_id: string | null;
  body: string;
}

const toGoal = (row: GoalRow): Goal => ({
  id: row.id,
  studentId: row.student_id,
  madeBy: row.made_by,
  madeAt: row.made_at,
  endedAt: row.ended_at,
  version: row.version,
  body: JSON.parse(row.body) as GoalBody,
});

const toPoint = (row: PointRow): GoalPoint => ({
  id: row.id,
  goalId: row.goal_id,
  at: row.at,
  by: row.by_user,
  source: row.source,
  ...(row.given_id !== null && { givenId: row.given_id }),
  ...(row.question_id !== null && { questionId: row.question_id }),
  ...(row.work_id !== null && { workId: row.work_id }),
  body: JSON.parse(row.body) as PointBody,
});

/** The signed-in teacher, aide or case manager, once the rules allow this for the student. */
async function allowed(context: RouteContext, action: "goals.see" | "goals.add" | "goals.change") {
  const userId = await requireUser(context);
  const studentId = context.params.studentId!;
  await requireAccess(context, { action, studentId });
  return { userId, studentId };
}

/** A goal of the student in the path, never another's. */
async function findGoal(db: D1Database, studentId: string, goalId: string): Promise<GoalRow> {
  const row = await db
    .prepare("SELECT * FROM goals WHERE id = ?1 AND student_id = ?2")
    .bind(goalId, studentId)
    .first<GoalRow>();
  if (!row) throw new ApiError("not_found");
  return row;
}

async function findPoint(db: D1Database, goalId: string, pointId: string): Promise<PointRow> {
  const row = await db
    .prepare("SELECT * FROM goal_points WHERE id = ?1 AND goal_id = ?2 AND removed_at IS NULL")
    .bind(pointId, goalId)
    .first<PointRow>();
  if (!row) throw new ApiError("not_found");
  return row;
}

async function organizationOf(db: D1Database, studentId: string): Promise<string> {
  return (await db
    .prepare("SELECT organization_id FROM students WHERE id = ?1")
    .bind(studentId)
    .first<string>("organization_id"))!;
}

const staffLine = (
  organizationId: string,
  userId: string,
  entry: Pick<LogEntry, "action" | "targetKind" | "targetId">,
) => ({
  organizationId,
  classId: null,
  userId,
  ...entry,
});

function range(context: RouteContext, name: "from" | "to", missing: number): number {
  const text = context.url.searchParams.get(name);
  if (text === null) return missing;
  if (!/^\d{1,15}$/.test(text)) throw new ApiError("bad_request");
  return Number(text);
}

export const goalRoutes: readonly Route[] = [
  {
    method: "GET",
    path: "/api/students/:studentId/goals",
    async handler(context) {
      const from = range(context, "from", 0);
      const to = range(context, "to", Number.MAX_SAFE_INTEGER);
      const { userId, studentId } = await allowed(context, "goals.see");
      const { env, now } = context;
      await syncGoalPoints(env.DB, studentId, now);
      const [goals, points, links] = await env.DB.batch([
        env.DB.prepare("SELECT * FROM goals WHERE student_id = ?1 ORDER BY made_at, id").bind(studentId),
        env.DB.prepare(
          `SELECT p.* FROM goal_points p JOIN goals g ON g.id = p.goal_id
           WHERE g.student_id = ?1 AND p.removed_at IS NULL AND p.at BETWEEN ?2 AND ?3 ORDER BY p.at, p.id`,
        ).bind(studentId, from, to),
        env.DB.prepare(
          `SELECT l.goal_id, l.given_id, l.question_id FROM goal_links l JOIN goals g ON g.id = l.goal_id
           WHERE g.student_id = ?1 ORDER BY l.added_at, l.given_id, l.question_id`,
        ).bind(studentId),
      ]);
      const organizationId = await organizationOf(env.DB, studentId);
      await env.DB.prepare(
        `INSERT INTO access_log (id, organization_id, actor_kind, actor_id, action, target_kind, target_id, at)
         SELECT ?1, ?2, 'staff', ?3, 'open_goals', 'student', ?4, ?5 WHERE NOT EXISTS
           (SELECT 1 FROM access_log WHERE actor_id = ?3 AND action = 'open_goals' AND target_id = ?4 AND at > ?6)`,
      )
        .bind(newId(), organizationId, userId, studentId, now, now - LOG_AGAIN_AFTER)
        .run();
      const pointRows = points!.results as unknown as PointRow[];
      const linkRows = links!.results as unknown as { goal_id: string; given_id: string; question_id: string }[];
      return json({
        goals: (goals!.results as unknown as GoalRow[]).map((goal) => ({
          ...toGoal(goal),
          points: pointRows.filter((p) => p.goal_id === goal.id).map(toPoint),
          links: linkRows
            .filter((l) => l.goal_id === goal.id)
            .map((l) => ({ givenId: l.given_id, questionId: l.question_id })),
        })),
      } satisfies GoalsBody);
    },
  },
  {
    method: "POST",
    path: "/api/students/:studentId/goals",
    async handler(context) {
      await requireUser(context);
      const body = parseGoalBody(record(context.body).body);
      const { userId, studentId } = await allowed(context, "goals.change");
      const { env, now } = context;
      const id = newId();
      const made = await env.DB.prepare(
        `INSERT INTO goals (id, organization_id, student_id, made_by, made_at, body)
         SELECT ?1, organization_id, id, ?3, ?4, ?5 FROM students
         WHERE id = ?2 AND (SELECT COUNT(*) FROM goals WHERE student_id = ?2) < ?6`,
      )
        .bind(id, studentId, userId, now, JSON.stringify(body), GOALS_PER_STUDENT)
        .run();
      if (made.meta.changes === 0) throw new ApiError("limit");
      return json(toGoal(await findGoal(env.DB, studentId, id)), 201);
    },
  },
  {
    method: "PATCH",
    path: "/api/students/:studentId/goals/:goalId",
    async handler(context) {
      await requireUser(context);
      const version = parseVersion(context.body);
      const body = parseGoalBody(record(context.body).body);
      const { studentId } = await allowed(context, "goals.change");
      const { env } = context;
      const goal = await findGoal(env.DB, studentId, context.params.goalId!);
      // What is recorded means something else under another kind of measure.
      const kindChanged = body.measure.kind !== (JSON.parse(goal.body) as GoalBody).measure.kind;
      const saved = await env.DB.prepare(
        `UPDATE goals SET body = ?3, version = version + 1 WHERE id = ?1 AND version = ?2 AND (?4 = 0 OR
           NOT EXISTS (SELECT 1 FROM goal_points WHERE goal_id = ?1)
           AND NOT EXISTS (SELECT 1 FROM goal_links WHERE goal_id = ?1))`,
      )
        .bind(goal.id, version, JSON.stringify(body), Number(kindChanged))
        .run();
      if (saved.meta.changes === 0) throw new ApiError("conflict");
      return json(toGoal(await findGoal(env.DB, studentId, goal.id)));
    },
  },
  {
    // Met or given up: it stays, with its data, and takes no new points from questions.
    method: "POST",
    path: "/api/students/:studentId/goals/:goalId/end",
    async handler(context) {
      await requireUser(context);
      const version = parseVersion(context.body);
      const { studentId } = await allowed(context, "goals.change");
      const { env, now } = context;
      const goal = await findGoal(env.DB, studentId, context.params.goalId!);
      const saved = await env.DB.prepare(
        "UPDATE goals SET ended_at = COALESCE(ended_at, ?3), version = version + 1 WHERE id = ?1 AND version = ?2",
      )
        .bind(goal.id, version, now)
        .run();
      if (saved.meta.changes === 0) throw new ApiError("conflict");
      return json(toGoal(await findGoal(env.DB, studentId, goal.id)));
    },
  },
  {
    method: "DELETE",
    path: "/api/students/:studentId/goals/:goalId",
    async handler(context) {
      const { userId, studentId } = await allowed(context, "goals.change");
      const { env, now } = context;
      const goal = await findGoal(env.DB, studentId, context.params.goalId!);
      await env.DB.batch([
        env.DB.prepare("DELETE FROM goals WHERE id = ?1").bind(goal.id),
        logStatement(
          env.DB,
          staffLine(goal.organization_id, userId, { action: "delete", targetKind: "goal", targetId: null }),
          now,
        ),
      ]);
      return json({ status: "ok" });
    },
  },
  {
    method: "POST",
    path: "/api/students/:studentId/goals/:goalId/points",
    async handler(context) {
      await requireUser(context);
      const wanted = parsePointWrite(context.body);
      const { userId, studentId } = await allowed(context, "goals.add");
      const { env } = context;
      const goal = await findGoal(env.DB, studentId, context.params.goalId!);
      const body = parsePointBody(wanted.body, (JSON.parse(goal.body) as GoalBody).measure);
      const id = newId();
      const made = await env.DB.prepare(
        `INSERT INTO goal_points (id, goal_id, at, by_user, source, body)
         SELECT ?1, ?2, ?3, ?4, 'typed', ?5
         WHERE (SELECT COUNT(*) FROM goal_points WHERE goal_id = ?2) < ?6`,
      )
        .bind(id, goal.id, wanted.at, userId, JSON.stringify(body), POINTS_PER_GOAL)
        .run();
      if (made.meta.changes === 0) throw new ApiError("limit");
      return json(toPoint(await findPoint(env.DB, goal.id, id)), 201);
    },
  },
  {
    // A typed point can be changed in full. One from a question says what the work says: only the note and the help
    // given can be added to it (anything else is a conflict; mark the question instead).
    method: "PATCH",
    path: "/api/students/:studentId/goals/:goalId/points/:pointId",
    async handler(context) {
      await requireUser(context);
      const wanted = parsePointWrite(context.body);
      const { userId, studentId } = await allowed(context, "goals.add");
      const { env } = context;
      const goal = await findGoal(env.DB, studentId, context.params.goalId!);
      const point = await findPoint(env.DB, goal.id, context.params.pointId!);
      const body = parsePointBody(wanted.body, (JSON.parse(goal.body) as GoalBody).measure);
      const followed = point.work_id !== null;
      if (followed) {
        const old = JSON.parse(point.body) as PointBody;
        if (wanted.at !== point.at || body.value !== old.value || body.outOf !== old.outOf)
          throw new ApiError("conflict");
        if (old.seconds === undefined) delete body.seconds;
        else body.seconds = old.seconds;
      }
      await env.DB.prepare("UPDATE goal_points SET at = ?2, by_user = ?3, body = ?4 WHERE id = ?1")
        .bind(point.id, wanted.at, followed ? point.by_user : userId, JSON.stringify(body))
        .run();
      return json(toPoint(await findPoint(env.DB, goal.id, point.id)));
    },
  },
  {
    method: "DELETE",
    path: "/api/students/:studentId/goals/:goalId/points/:pointId",
    async handler(context) {
      const { userId, studentId } = await allowed(context, "goals.add");
      const { env, now } = context;
      const goal = await findGoal(env.DB, studentId, context.params.goalId!);
      const point = await findPoint(env.DB, goal.id, context.params.pointId!);
      // One still tied to a question leaves an empty row behind, so it isn't made again.
      await (
        point.work_id === null
          ? env.DB.prepare("DELETE FROM goal_points WHERE id = ?1").bind(point.id)
          : env.DB.prepare("UPDATE goal_points SET removed_at = ?2, by_user = ?3, body = '{}' WHERE id = ?1").bind(
              point.id,
              now,
              userId,
            )
      ).run();
      return json({ status: "ok" });
    },
  },
  {
    method: "POST",
    path: "/api/students/:studentId/goals/:goalId/links",
    async handler(context) {
      await requireUser(context);
      const { givenId, questionIds } = parseLinksWrite(context.body);
      const { userId, studentId } = await allowed(context, "goals.change");
      const { env, now } = context;
      const goal = await findGoal(env.DB, studentId, context.params.goalId!);
      // Given to this student, to a class whose work this person may see.
      const given = await env.DB.prepare(`${WORK_SELECT} WHERE w.student_id = ?1 AND w.given_id = ?2`)
        .bind(studentId, givenId)
        .first<WorkRow>();
      if (!given) throw new ApiError("not_found");
      await requireAccess(context, { action: "work.see", classId: given.class_id, studentId });
      const known = new Set((JSON.parse(given.questions) as Question[]).map((q) => q.id));
      if (questionIds.some((q) => !known.has(q))) throw new ApiError("not_found");
      // A check of an answer says nothing about how much help was needed.
      if ((JSON.parse(goal.body) as GoalBody).measure.kind === "help") throw new ApiError("bad_request");
      const count = await env.DB.prepare(
        `SELECT COUNT(*) AS n FROM goal_links
         WHERE goal_id = ?1 AND NOT (given_id = ?2 AND question_id IN (SELECT value FROM json_each(?3)))`,
      )
        .bind(goal.id, givenId, JSON.stringify(questionIds))
        .first<number>("n");
      if (count! + questionIds.length > LINKS_PER_GOAL) throw new ApiError("limit");
      await env.DB.prepare(
        `INSERT OR IGNORE INTO goal_links (goal_id, given_id, question_id, added_by, added_at)
         SELECT ?1, ?2, value, ?4, ?5 FROM json_each(?3)`,
      )
        .bind(goal.id, givenId, JSON.stringify(questionIds), userId, now)
        .run();
      return json({ status: "ok" });
    },
  },
  {
    // The points those questions gave go too.
    method: "DELETE",
    path: "/api/students/:studentId/goals/:goalId/links",
    async handler(context) {
      await requireUser(context);
      const { givenId, questionIds } = parseLinksWrite(context.body);
      const { studentId } = await allowed(context, "goals.change");
      const { env } = context;
      const goal = await findGoal(env.DB, studentId, context.params.goalId!);
      const which = "goal_id = ?1 AND given_id = ?2 AND question_id IN (SELECT value FROM json_each(?3))";
      await env.DB.batch(
        ["goal_links", "goal_points"].map((table) =>
          env.DB.prepare(`DELETE FROM ${table} WHERE ${which}`).bind(goal.id, givenId, JSON.stringify(questionIds)),
        ),
      );
      return json({ status: "ok" });
    },
  },
  {
    // Called as a report or a CSV of goals is made, so every export is in the access log.
    method: "POST",
    path: "/api/students/:studentId/goal-exports",
    worksUnlicensed: true,
    async handler(context) {
      const { userId, studentId } = await allowed(context, "goals.see");
      const { env, now } = context;
      await logStatement(
        env.DB,
        staffLine(await organizationOf(env.DB, studentId), userId, {
          action: "export_goals",
          targetKind: "student",
          targetId: studentId,
        }),
        now,
      ).run();
      return json({ status: "ok" });
    },
  },
];
