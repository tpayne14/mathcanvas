/**
 * A class, or one student of it, put together on the device as one zip: the class list, the marks grid, each student's given work (their board
 * as pictures with the teacher's marks over it, and the answers and marks in words) and each student's goals reports.
 * Everything comes from the routes the screens already use; the class list's export is asked first, which writes the
 * download to the access log. One student's record is the same for that student alone, without the class list, with
 * their supports, and logged under their name. What can't be had is listed rather than left out quietly. Logic only: how a board is
 * drawn is given in (`picture`).
 */
import { zipSync, strToU8, type Zippable } from "fflate";
import type { ClassBody, StudentBody } from "../../../shared/classes";
import type { ProfileBody } from "../../../shared/work";
import type { GivenDetail, StaffWork } from "../../../shared/replies";
import { mergeDocs } from "../../doc/pages";
import type { WorkspaceDocument } from "../../doc/types";
import { ApiFailure, failureOf } from "./api";
import { workTransport } from "./boards/device";
import { api } from "./endpoints";
import { answerWords } from "./live/answerWords";
import { latestOf } from "./live/latest";
import { buildGrid } from "./marking/grid";
import { gridCsv } from "./marking/csv";
import { inTurns } from "./goals/load";
import { commentsOf, linkedWorkIds, localDay, mistakesOf, reportInput } from "./reports/fromGoals";
import { buildReport, DEFAULT_INCLUDE, toCsv, toText } from "./reports/layout";
import { createReader } from "./sync/reader";

/**
 * One board as pictures, one per page with something on it; `type` is the file's ending. With `work`, its question
 * boxes show their questions, the student's answers and the marks.
 */
export type PictureOfBoard = (
  doc: WorkspaceDocument,
  work: StaffWork | null,
) => Promise<{ type: "png" | "svg"; data: Uint8Array }[]>;

export interface Step {
  /** Which part is being made, in words. */
  words: string;
  done: number;
  total: number;
}

export interface ClassDownload {
  name: string;
  zip: Uint8Array;
  /** What couldn't be put in, in words. Empty: everything is there. */
  missing: string[];
}

export interface DownloadParts {
  api?: Pick<
    typeof api,
    | "classList"
    | "studentExported"
    | "students"
    | "given"
    | "givenDetail"
    | "staffWork"
    | "goals"
    | "profile"
    | "goalsExported"
  >;
  /** One layer of a student's work, or null when it holds nothing; throws when it couldn't be read. */
  layer?(userId: string, workId: string, layer?: "help" | "marks"): Promise<WorkspaceDocument | null>;
  picture: PictureOfBoard;
}

async function readLayer(userId: string, workId: string, layer?: "help" | "marks") {
  const reader = createReader(workTransport(userId, workId, layer));
  if (!(await reader.pull())) throw new ApiFailure("offline");
  return reader.doc();
}

/** A name that any computer takes for a file or folder, never empty. */
export function fileName(name: string): string {
  const clean = [...name]
    .map((c) => (c.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(c) ? " " : c))
    .join("")
    .replace(/\s+/g, " ")
    .replace(/^[. ]+|[. ]+$/g, "")
    .slice(0, 80)
    .trim();
  return clean || "unnamed";
}

/** `wanted`, or with " (2)" and so on when it was taken. Compared without case, as some computers do. */
function unused(taken: Set<string>, wanted: string): string {
  let name = wanted;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${wanted} (${n})`;
  taken.add(name.toLowerCase());
  return name;
}

/** A student's supports, in words. */
function supportsText(student: string, p: ProfileBody): string {
  const yes = (on: boolean) => (on ? "Yes" : "No");
  return [
    "Supports",
    student,
    "",
    `Time on timed work: ${p.extraTime === 1 ? "the usual time" : `${p.extraTime} times as long`}`,
    `Hints: ${yes(p.hints)}`,
    `Calculator: ${yes(p.calculator)}`,
    `Fewer questions: ${yes(p.fewerQuestions)}`,
    "",
  ].join("\r\n");
}

const VERDICTS = { right: "Right", wrong: "Wrong", partly: "Partly right", look: "Needs a look", none: "" } as const;

/** A work's answers and marks, in words, to go with its picture (answers in question boxes aren't drawn there). */
export function answersText(student: string, work: StaffWork): string {
  const { answers, results } = latestOf(work);
  const markWords = (id: string) => {
    const mark = work.marks[id];
    if (!mark) return [];
    return [
      mark.done === null ? "" : mark.done ? "Done" : "Not yet",
      mark.points === null ? "" : `${mark.points} points`,
      mark.comment ? `Comment: ${mark.comment}` : "",
    ].filter(Boolean);
  };
  const lines = [work.title, student, ""];
  work.questions.forEach((q, i) => {
    const answer = answers[q.id];
    const verdict = results[q.id]?.verdict;
    lines.push(`Question ${i + 1}: ${q.prompt}`);
    lines.push(`  Answer: ${answer ? answerWords(q, answer) || "nothing written" : "none"}`);
    if (verdict && VERDICTS[verdict]) lines.push(`  Checked: ${VERDICTS[verdict]}`);
    for (const words of markWords(q.id)) lines.push(`  ${words}`);
  });
  const { points, outOf, done } = work.mark;
  lines.push(
    "",
    points !== null && outOf !== null ? `Mark: ${points} of ${outOf}` : done ? "Mark: Done" : "Mark: none",
  );
  lines.push(...markWords(""));
  return `${lines.join("\r\n")}\r\n`;
}

export async function makeClassDownload(
  userId: string,
  c: Pick<ClassBody, "id" | "name">,
  parts: DownloadParts,
  onStep: (step: Step) => void,
  signal: AbortSignal,
  /** Only this student's record. */
  only?: Pick<StudentBody, "id">,
): Promise<ClassDownload> {
  const calls = parts.api ?? api;
  const layer = parts.layer ?? readLayer;
  const files: Zippable = {};
  const missing: string[] = [];
  const check = () => signal.throwIfAborted();
  /** Something that is missing only for itself; losing the sign-in or the internet stops it all. */
  const orNote = async <T>(words: string, run: () => Promise<T>): Promise<T | null> => {
    try {
      return await run();
    } catch (caught) {
      const failure = failureOf(caught);
      if (signal.aborted || failure === "signed_out" || failure === "offline") throw caught;
      console.warn(caught);
      missing.push(words);
      return null;
    }
  };
  const text = (path: string, content: string) => {
    files[path] = strToU8(content);
  };

  check();
  onStep({ words: only ? "The record" : "The class list", done: 0, total: 1 });
  // First: the server writes this export to the access log. Without it, nothing is given out.
  if (only) await calls.studentExported(c.id, only.id);
  else text("class-list.csv", await calls.classList(c.id));
  check();
  const all: StudentBody[] = (await calls.students(c.id)).students;
  const students = only ? all.filter((s) => s.id === only.id) : all;
  if (only && !students.length) throw new ApiFailure("not_found");
  if (only) {
    const student = students[0]!;
    await orNote(`Supports of ${student.name}`, async () =>
      text("supports.txt", supportsText(student.name, await calls.profile(student.id))),
    );
  }
  const given = await calls.given(c.id);
  const details: GivenDetail[] = await inTurns(given.given, (g) => calls.givenDetail(g.id));
  check();
  text("marks.csv", gridCsv(buildGrid(students, details)));

  const folders = new Set<string>();
  const folderOf = new Map(students.map((s) => [s.id, unused(folders, fileName(s.name))]));
  const nameOf = new Map(students.map((s) => [s.id, s.name]));
  const works = details.flatMap((d) =>
    d.students.filter((s) => folderOf.has(s.studentId)).map((s) => ({ given: d, ...s })),
  );
  const total = works.length + students.length;
  const loaded = new Map<string, StaffWork>();
  const titles = new Map<string, Set<string>>();
  let done = 0;
  for (const work of works) {
    check();
    const student = nameOf.get(work.studentId)!;
    const what = `${work.given.title} for ${student}`;
    onStep({ words: `Work: ${what}`, done: done++, total });
    let taken = titles.get(work.studentId);
    if (!taken) titles.set(work.studentId, (taken = new Set()));
    const folder = only ? "work" : `work/${folderOf.get(work.studentId)!}`;
    const path = `${folder}/${unused(taken, fileName(work.given.title))}`;
    const staff = await orNote(`Answers and marks of ${what}`, () => calls.staffWork(userId, work.workId));
    if (staff) {
      loaded.set(work.workId, staff);
      text(`${path} - answers.txt`, answersText(student, staff));
    }
    await orNote(`The board picture of ${what}`, async () => {
      const [under, help, marks] = await Promise.all([
        layer(userId, work.workId),
        layer(userId, work.workId, "help"),
        layer(userId, work.workId, "marks"),
      ]);
      const doc = mergeDocs(mergeDocs(under, help), marks);
      if (!doc?.order.length) return;
      const pages = await parts.picture(doc, staff);
      pages.forEach((page, i) => {
        const suffix = pages.length > 1 ? ` page ${i + 1}` : "";
        files[`${path}${suffix}.${page.type}`] = [page.data, { level: page.type === "png" ? 0 : 6 }];
      });
    });
  }

  const today = localDay(Date.now());
  for (const student of students) {
    check();
    onStep({ words: `Goals of ${student.name}`, done: done++, total });
    await orNote(`Goals of ${student.name}`, async () => {
      const { goals } = await calls.goals(userId, student.id);
      if (!goals.length) return;
      // Every report is in the access log before it is made.
      await calls.goalsExported(userId, student.id);
      const profile = await calls.profile(student.id).catch(() => null);
      for (const [n, goal] of goals.entries()) {
        const days = [goal.body.start.at, ...goal.points.map((p) => localDay(p.at))].sort();
        const range = { from: days[0]!, to: days.at(-1)! > today ? days.at(-1)! : today };
        const marked = linkedWorkIds(goal, range).flatMap((id) => loaded.get(id) ?? []);
        const report = buildReport(
          reportInput(goal, {
            student: student.name,
            profile,
            comments: commentsOf(goal, marked),
            mistakes: mistakesOf(goal, marked),
          }),
          { range, include: DEFAULT_INCLUDE, now: "latest" },
        );
        const path = `${only ? "goals" : `goals/${folderOf.get(student.id)!}`}/goal ${n + 1}`;
        text(`${path}.txt`, toText(report, { iep: false }));
        text(`${path}.csv`, toCsv(report));
      }
    });
  }
  check();
  if (missing.length) text("not-included.txt", `These couldn't be put in:\r\n${missing.join("\r\n")}\r\n`);
  onStep({ words: "Packing the files", done: total, total });
  const name = only ? `${students[0]!.name} - ${c.name}` : c.name;
  return { name: `${fileName(name)} - MathCanvas.zip`, zip: zipSync(files), missing };
}
