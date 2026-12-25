import { describe, expect, it } from "vitest";
import type { GivenDetail, GivenStudent } from "../../../../shared/replies";
import { gridCsv } from "./csv";
import { buildGrid, shownMark } from "./grid";

const student = (id: string, over: Partial<GivenStudent> = {}): GivenStudent => ({
  workId: `w-${id}`,
  studentId: id,
  name: id,
  status: "not_started",
  mark: { done: false, points: null, outOf: null, needsLook: false },
  late: false,
  offline: false,
  afterTime: false,
  ...over,
});
const given = (id: string, givenAt: number, students: GivenStudent[], title = id) =>
  ({ id, classId: "c", title, due: null, test: false, givenAt, releasedAt: null, students }) as unknown as GivenDetail;

const roster = [
  { id: "a", name: "Ana R.", version: 1 },
  { id: "b", name: "Ben K.", version: 1 },
];

describe("the class's grid", () => {
  const grid = buildGrid(roster, [
    given("old", 1, [
      student("a", {
        status: "handed_in",
        mark: { done: true, points: 8, outOf: 10, needsLook: true },
        late: true,
        offline: true,
      }),
    ]),
    given("new", 2, [
      student("a", { afterTime: true }),
      student("b", { status: "handed_in", mark: { done: true, points: null, outOf: null, needsLook: false } }),
      // Someone the viewer's list of students doesn't have is no row.
      student("z"),
    ]),
  ]);

  it("has the newest first, a row for each student, and nothing where it wasn't given", () => {
    expect(grid.columns.map((c) => c.givenId)).toEqual(["new", "old"]);
    expect(grid.rows.map((r) => r.name)).toEqual(["Ana R.", "Ben K."]);
    expect(grid.rows[1]!.cells[1]).toBeNull();
    expect(grid.rows[0]!.cells[0]).toMatchObject({ workId: "w-a", flags: ["after_time"] });
    expect(grid.rows[0]!.cells[1]!.flags).toEqual(["late", "offline", "needs_look"]);
  });

  it("says a mark only when there is one to say", () => {
    const mark = (status: GivenStudent["status"], done: boolean, points: number | null) =>
      shownMark({ status, mark: { done, points, outOf: points === null ? null : 10, needsLook: false } });
    expect(mark("not_started", false, 0)).toBeNull();
    expect(mark("started", false, 4)).toEqual({ kind: "points", points: 4, outOf: 10 });
    expect(mark("handed_in", true, 0)).toEqual({ kind: "points", points: 0, outOf: 10 });
    expect(mark("handed_in", true, null)).toEqual({ kind: "done" });
    expect(mark("handed_in", false, null)).toEqual({ kind: "not_yet" });
    expect(mark("started", true, null)).toEqual({ kind: "done" });
    expect(mark("returned", false, null)).toBeNull();
  });

  it("writes a CSV with a row for each student, marks and late", () => {
    expect(gridCsv(grid)).toBe("\uFEFFName,new,new late,old,old late\r\nAna R.,Not yet,,8,Late\r\nBen K.,Done,,,\r\n");
  });

  it("never writes a name or title a spreadsheet would run", () => {
    const csv = gridCsv(
      buildGrid([{ id: "a", name: "=cmd|' /C'!A0", version: 1 }], [given("g", 1, [student("a")], '+Lines, "x"')]),
    );
    expect(csv).toContain(`"'+Lines, ""x""","'+Lines, ""x"" late"`);
    expect(csv).toContain(`"'=cmd|' /C'!A0",Not yet,`);
  });
});
