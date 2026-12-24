/**
 * Assignments, what was given out and students' work laid over a made-up world (world.ts), for trying every endpoint
 * as everyone (http.access.test.ts). Each board in the world gets a second one that is an assignment's; each class
 * with an assignment in its school has it given, and every student in it has a work.
 */
import { id, type World } from "./world";

export const QUESTION = "question-number";
export const QUESTIONS = [{ id: QUESTION, type: "number", prompt: "What is it?", points: 1 }];
export const KEYS = { [QUESTION]: { answer: "5" } };

const short = (text: string) => text.replaceAll("_", "");

export function withAssignmentBoards(world: World): World {
  const boards = world.boards ?? [];
  return {
    ...world,
    boards: [...boards, ...boards.map((b) => ({ ...b, id: id(`a${short(b.id)}`) }))],
  };
}

export function assigned(world: World) {
  const assignments = (world.boards ?? [])
    .filter((b) => b.id.startsWith("aboard"))
    .map((b) => ({ id: id(`assign-${short(b.id).slice(6)}`), boardId: b.id, org: b.org, owner: b.owner }));
  const givens = world.classes.flatMap((c, i) => {
    const assignment = assignments.find((a) => a.org === c.org);
    return assignment ? [{ id: id(`given-${i}`), assignmentId: assignment.id, classId: c.id, org: c.org }] : [];
  });
  const works = givens.flatMap((g) =>
    world.enrollments
      .filter((e) => e.classId === g.classId)
      .map((e) => ({
        id: id(`work-${short(g.id).slice(6)}-${short(e.student).slice(7)}`),
        givenId: g.id,
        classId: g.classId,
        org: g.org,
        studentId: e.student,
      })),
  );
  return { assignments, givens, works };
}

export async function seedAssigned(db: D1Database, world: World): Promise<void> {
  const { assignments, givens, works } = assigned(world);
  const questions = JSON.stringify(QUESTIONS);
  const keys = JSON.stringify(KEYS);
  const settings = JSON.stringify({
    check: "now",
    tries: null,
    points: true,
    partial: false,
    due: null,
    lockAfterDue: false,
    changeAfterHandIn: true,
    oneAtATime: false,
    test: null,
  });
  const run = (sql: string, ...values: unknown[]) => db.prepare(sql).bind(...values);
  const statements = [
    ...assignments.flatMap((a) => [
      run(
        `INSERT INTO assignments (id, organization_id, owner_id, board_id, title, settings, questions, created_at,
           updated_at) VALUES (?1, ?2, ?3, ?4, 'Lines', ?5, ?6, 0, 0)`,
        a.id,
        a.org,
        a.owner,
        a.boardId,
        settings,
        questions,
      ),
      run("INSERT INTO assignment_keys VALUES (?1, ?2)", a.id, keys),
    ]),
    ...givens.flatMap((g) => [
      run(
        `INSERT INTO givens (id, assignment_id, class_id, organization_id, title, settings, questions, given_by,
           given_at) VALUES (?1, ?2, ?3, ?4, 'Lines', ?5, ?6, 'someone', 0)`,
        g.id,
        g.assignmentId,
        g.classId,
        g.org,
        settings,
        questions,
      ),
      run("INSERT INTO given_keys VALUES (?1, ?2)", g.id, keys),
    ]),
    ...works.flatMap((w) => [
      run(
        `INSERT INTO works (id, given_id, organization_id, student_id, seed, left_out, opened_at)
         VALUES (?1, ?2, ?3, ?4, 1, '[]', 1)`,
        w.id,
        w.givenId,
        w.org,
        w.studentId,
      ),
      run("INSERT INTO work_handins VALUES (?1, 'handin-seeded', 1, 1, 1, '[]', NULL)", w.id),
    ]),
  ];
  if (statements.length) await db.batch(statements);
}
