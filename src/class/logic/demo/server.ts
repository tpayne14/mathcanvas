/**
 * What answers in the server's place while the demo class is open: the calls the demo's screens make, over the made-up
 * class held in memory (data.ts). Looking works; marking, the live screens and adding a data point change the copy in
 * memory; anything else that would change something fails as "demo" ("In the demo, this isn't saved."). Nothing here
 * ever leaves the page.
 */
import { parseAsk, parsePause, parseShow, parseStuck, parseTools, type StaffState } from "../../../../shared/live";
import { parsePointWrite, parsePointBody, type GoalPoint } from "../../../../shared/goals";
import { parseMarks } from "../../../../shared/work";
import { ApiFailure } from "../api";
import { boardUpdates } from "./boards";
import { DEMO_ME, makeDemo, type Demo, type DemoWork } from "./data";
import { DEMO_TEACHER } from "./names";

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
const OK = () => json({ status: "ok" });

/** A change the demo keeps nothing of. */
const unsaved = (): never => {
  throw new ApiFailure("demo");
};
const missing = (): never => {
  throw new ApiFailure("not_found");
};

export function createDemoServer(demo: Demo = makeDemo()) {
  let paused = false;
  let words = "";
  let tools = { calculator: true, hints: true };
  let question: StaffState["question"] = null;
  let shown: StaffState["shown"] = null;
  const listeners = new Set<(state: StaffState) => void>();

  const state = (): StaffState => ({
    type: "state",
    role: "staff",
    paused,
    words,
    tools,
    question,
    shown,
    students: demo.live,
  });
  const told = () => {
    const now = state();
    listeners.forEach((listener) => listener(now));
    return OK();
  };

  const studentOf = (id: string) => demo.students.find((s) => s.id === id) ?? missing();
  const workOf = (id: string): DemoWork => demo.works.get(id) ?? missing();
  const givenOf = (id: string) => demo.given.find((g) => g.id === id) ?? missing();

  /** A teacher's marks, and the grid's mark that they win over. */
  function mark(found: DemoWork, body: unknown) {
    const { work } = found;
    for (const m of parseMarks(body)) {
      const id = m.questionId ?? "";
      if (m.done === null && m.points === null && !m.comment) delete work.marks[id];
      else work.marks[id] = { done: m.done, points: m.points, comment: m.comment, by: DEMO_TEACHER, at: Date.now() };
    }
    const whole = work.marks[""];
    const points = work.questions.reduce(
      (sum, q) => sum + (work.marks[q.id]?.points ?? (work.results[q.id]?.share ?? 0) * (work.settings.points ? 2 : 0)),
      0,
    );
    work.mark = {
      ...work.mark,
      done: whole?.done ?? work.mark.done,
      points: work.settings.points ? (whole?.points ?? points) : null,
    };
    const row = givenOf(found.givenId).students.find((s) => s.workId === work.id)!;
    row.mark = work.mark;
  }

  function live(what: string, body: unknown) {
    if (what === "pause") ({ paused, words } = parsePause(body));
    else if (what === "tools") tools = parseTools(body);
    else if (what === "show") {
      const next = parseShow(body).shown;
      shown = next ? { ...next, since: Date.now() } : null;
    } else if (what === "question") {
      const asked = parseAsk(body).question;
      question = asked ? { asked: Date.now(), question: asked } : null;
      // Three pretend students answer a number question straight away.
      demo.live = demo.live.map((s, i) => ({
        ...s,
        answer: asked?.type === "number" && s.here && i % 3 === 1 ? { text: String(i + 3) } : null,
      }));
    } else if (what === "clear-stuck") {
      const { studentId } = body as { studentId: string };
      demo.live = demo.live.map((s) => (s.id === studentId ? { ...s, stuck: false } : s));
    } else if (what === "stuck") parseStuck(body);
    else return unsaved();
    return told();
  }

  function get(part: string[], query: URLSearchParams): Response {
    const [first, id, second, third] = part;
    if (first === "auth" && id === "me") return json(DEMO_ME);
    if (first === "auth" && id === "providers") return json({ providers: [] });
    if (first === "classes") {
      if (!id) return json({ classes: [demo.c] });
      if (id !== demo.c.id) return missing();
      if (!second) return json(demo.c);
      if (second === "students") return json({ students: demo.students });
      if (second === "staff") {
        const { user } = DEMO_ME;
        return json({ staff: [{ userId: user.id, name: user.name, email: user.email, role: "teacher" }] });
      }
      if (second === "given")
        return json({
          given: demo.given.map((g) => ({
            id: g.id,
            classId: g.classId,
            title: g.title,
            due: g.due,
            test: g.test,
            givenAt: g.givenAt,
            releasedAt: g.releasedAt,
          })),
        });
      if (second === "code") return json({ open: null });
      if (second === "waiting") return json({ waiting: [] });
      if (second === "joins") return json({ joins: [] });
    }
    if (first === "given") return second === "key" ? json({ keys: workKeys(id!) }) : json(givenOf(id!));
    if (first === "work") {
      const { work } = workOf(id!);
      if (!second) return json(work);
      if (second === "updates") {
        // The help layer is empty; only the student's own board is pretend.
        const bytes = query.get("layer")
          ? boardUpdates({ ...work, results: {} }, 0)
          : boardUpdates(work, Number(query.get("after") ?? 0));
        return new Response(bytes, { headers: { "Content-Type": "application/octet-stream" } });
      }
    }
    if (first === "students") {
      const student = studentOf(id!);
      if (second === "profile")
        return json({ extraTime: 1.5, hints: true, calculator: false, fewerQuestions: false, version: 1 });
      if (second === "case-managers") return json({ caseManagers: [] });
      if (second === "goals" && !third) return json({ goals: demo.goals.get(student.id) ?? [] });
    }
    if (first === "boards") return json({ boards: [], used: 0, limit: 1e9, boardLimit: 2e7 });
    return missing();
  }

  const workKeys = (givenId: string) => workOf(`${givenId}-${demo.students[0]!.id}`).work.keys;

  function change(method: string, part: string[], body: unknown): Response {
    const [first, id, second, third, fourth] = part;
    if (first === "classes" && second === "live") return live(third!, body);
    if (first === "work" && second === "marks" && method === "PUT") {
      mark(workOf(id!), body);
      return OK();
    }
    if (first === "students" && second === "goal-exports") return OK();
    if (first === "students" && second === "goals" && fourth === "points" && method === "POST") {
      const goal = demo.goals.get(studentOf(id!).id)?.find((g) => g.id === third) ?? missing();
      const write = parsePointWrite(body);
      const point: GoalPoint = {
        id: `${goal.id}-added-${goal.points.length + 1}`,
        goalId: goal.id,
        at: write.at,
        by: DEMO_TEACHER,
        source: "typed",
        body: parsePointBody(write.body, goal.body.measure),
      };
      goal.points = [...goal.points, point].sort((a, b) => a.at - b.at);
      return json(point);
    }
    return unsaved();
  }

  return {
    state,
    /** Told the room's state after each change to it. */
    listen(listener: (state: StaffState) => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Answers as the server would, or throws an ApiFailure. `path` is the address after "/api/", without the query. */
    respond(method: string, path: string, query: URLSearchParams, body: unknown): Response {
      const part = path.split("/").map(decodeURIComponent);
      return method === "GET" ? get(part, query) : change(method, part, body);
    },
  };
}

export type DemoServer = ReturnType<typeof createDemoServer>;
