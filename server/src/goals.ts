/**
 * The points that linked questions give a student's goals (docs/phase3-plan.md, "Goals and reports"). They are brought
 * up to date whenever the goals are read, so whatever changed since (a mark, a hand-in, a correction, a test's time
 * running out) is counted once, by one piece of code.
 *
 * A question counts once the teacher or aide has marked it (points, or done or not), or once the work is handed in (or
 * a test's time is up) and the computer could check it. A student never reads any of this (the rules' goals.see).
 */
import type { GoalBody, PointBody } from "../../shared/goals";
import { newId } from "./ids";
import { loadWorks, resultOf, WORK_SELECT, type Loaded, type WorkRow } from "./work";

interface LinkRow {
  goal_id: string;
  given_id: string;
  question_id: string;
  ended_at: number | null;
  body: string;
}

interface PointRow {
  id: string;
  goal_id: string;
  given_id: string;
  question_id: string;
  work_id: string;
  at: number;
  by_user: string | null;
  removed_at: number | null;
  body: string;
}

interface PauseRow {
  class_id: string;
  started_at: number;
  ended_at: number | null;
}

/** What a linked question comes to now; "keep": sent back and being fixed, so what was there stays. */
type Derived = { body: PointBody; at: number; by: string | null } | "keep" | null;

const round = (value: number) => Math.round(value * 100) / 100;

/** How long the work took, when that says how long the question took: it was the only one. */
function secondsOf(work: Loaded, pauses: readonly PauseRow[]): number | null {
  const { opened_at: from, first_handed_at: first, returned_at: returned, class_id: classId } = work.row;
  const to = returned === null ? (work.handIn?.madeAt ?? first) : first;
  if (work.questions.length !== 1 || from === null || to === null || to < from) return null;
  const paused = pauses
    .filter((p) => p.class_id === classId)
    .reduce((sum, p) => sum + Math.max(0, Math.min(p.ended_at ?? to, to) - Math.max(p.started_at, from)), 0);
  return Math.round(Math.max(0, to - from - paused) / 1000);
}

async function derive(
  db: D1Database,
  work: Loaded,
  questionId: string,
  goal: GoalBody,
  pauses: readonly PauseRow[],
  before: PointRow | undefined,
  now: number,
): Promise<Derived> {
  const question = work.questions.find((q) => q.id === questionId);
  if (!question) return null;
  const mark = work.marks[questionId];
  const marked = mark !== undefined && (mark.points !== null || mark.done !== null);
  const finished = work.handIn !== null || (work.deadline !== null && now > work.deadline);
  if (!marked && !finished) return work.row.first_handed_at === null ? null : "keep";

  const result = (await resultOf(db, work)).questions[questionId]!;
  const checked = ["right", "wrong", "partly"].includes(result.verdict) ? result.share : null;
  const worth = work.settings.points && question.points ? question.points : null;
  let value: number | null;
  if (worth !== null) {
    value = mark?.points ?? (checked !== null ? checked * worth : mark?.done === false ? 0 : null);
  } else {
    value = mark?.done === true ? 1 : mark?.done === false ? 0 : checked;
  }
  const seconds = secondsOf(work, pauses);
  if (goal.measure.kind === "time") value = seconds;
  if (value === null) return null;

  const answered = work.entries.filter((e) => e.questionId === questionId).map((e) => e.madeAt);
  const at =
    (work.row.round === 1 ? work.handIn?.madeAt : undefined) ??
    work.row.first_handed_at ??
    (answered.length ? Math.max(...answered) : (before?.at ?? mark?.at ?? now));
  return {
    at,
    by: marked ? mark.by : null,
    body: {
      value: round(value),
      ...(goal.measure.kind !== "time" && { outOf: worth ?? 1 }),
      ...(seconds !== null && { seconds }),
    },
  };
}

/** Makes, changes and takes away the points from linked questions, so they say what the work says now. */
export async function syncGoalPoints(db: D1Database, studentId: string, now: number): Promise<void> {
  const [links, points] = await db.batch([
    db
      .prepare(
        `SELECT l.goal_id, l.given_id, l.question_id, g.ended_at, g.body FROM goal_links l
         JOIN goals g ON g.id = l.goal_id WHERE g.student_id = ?1`,
      )
      .bind(studentId),
    db
      .prepare(
        `SELECT p.* FROM goal_points p JOIN goals g ON g.id = p.goal_id
         WHERE g.student_id = ?1 AND p.source = 'question' AND p.work_id IS NOT NULL`,
      )
      .bind(studentId),
  ]);
  const wanted = links!.results as unknown as LinkRow[];
  if (wanted.length === 0) return;
  const { results: rows } = await db
    .prepare(`${WORK_SELECT} WHERE w.student_id = ?1 AND w.given_id IN (SELECT value FROM json_each(?2))`)
    .bind(studentId, JSON.stringify([...new Set(wanted.map((l) => l.given_id))]))
    .all<WorkRow>();
  const works = new Map((await loadWorks(db, rows, { now })).map((w) => [w.row.given_id, w]));
  const { results: pauses } = await db
    .prepare("SELECT * FROM class_pauses WHERE class_id IN (SELECT value FROM json_each(?1))")
    .bind(JSON.stringify([...new Set(rows.map((r) => r.class_id))]))
    .all<PauseRow>();
  const have = new Map(
    (points!.results as unknown as PointRow[]).map((p) => [`${p.goal_id} ${p.work_id} ${p.question_id}`, p]),
  );

  const made: object[] = [];
  const changed: object[] = [];
  const gone: string[] = [];
  for (const link of wanted) {
    const work = works.get(link.given_id);
    if (!work) continue;
    const before = have.get(`${link.goal_id} ${work.row.id} ${link.question_id}`);
    // Removed by someone: not made again.
    if (before && before.removed_at !== null) continue;
    const goal = JSON.parse(link.body) as GoalBody;
    const derived = await derive(db, work, link.question_id, goal, pauses, before, now);
    if (derived === "keep") continue;
    if (derived === null) {
      if (before) gone.push(before.id);
      continue;
    }
    // What a teacher or aide added to the point stays.
    const old = before ? (JSON.parse(before.body) as PointBody) : undefined;
    const body = JSON.stringify({
      ...derived.body,
      ...(old?.help && { help: old.help }),
      ...(old?.note && { note: old.note }),
    });
    if (!before) {
      if (link.ended_at !== null && derived.at > link.ended_at) continue;
      made.push({
        id: newId(),
        goal: link.goal_id,
        at: derived.at,
        by: derived.by,
        given: link.given_id,
        question: link.question_id,
        work: work.row.id,
        body,
      });
    } else if (before.at !== derived.at || before.by_user !== derived.by || before.body !== body) {
      changed.push({ id: before.id, at: derived.at, by: derived.by, body });
    }
  }

  const statements: D1PreparedStatement[] = [];
  if (made.length) {
    // Only while still linked, and once: two people reading at the same moment make one point.
    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO goal_points (id, goal_id, at, by_user, source, given_id, question_id, work_id, body)
           SELECT j.value ->> 'id', l.goal_id, j.value ->> 'at', j.value ->> 'by', 'question', l.given_id,
             l.question_id, j.value ->> 'work', j.value ->> 'body'
           FROM json_each(?1) j JOIN goal_links l ON l.goal_id = j.value ->> 'goal'
             AND l.given_id = j.value ->> 'given' AND l.question_id = j.value ->> 'question'`,
        )
        .bind(JSON.stringify(made)),
    );
  }
  if (changed.length) {
    statements.push(
      db
        .prepare(
          `UPDATE goal_points SET at = j.value ->> 'at', by_user = j.value ->> 'by', body = j.value ->> 'body'
           FROM json_each(?1) j WHERE goal_points.id = j.value ->> 'id' AND goal_points.removed_at IS NULL`,
        )
        .bind(JSON.stringify(changed)),
    );
  }
  if (gone.length) {
    statements.push(
      db
        .prepare("DELETE FROM goal_points WHERE removed_at IS NULL AND id IN (SELECT value FROM json_each(?1))")
        .bind(JSON.stringify(gone)),
    );
  }
  if (statements.length) await db.batch(statements);
}
