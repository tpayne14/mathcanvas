// The operator's tool for reading stored records by hand (server/scripts/operator-read.mjs): it reads nothing without
// first writing the line that the school's admin and the class's teachers then see.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parseAccessLog } from "../../shared/replies";
import { look, parse, REASONS, type Args } from "../scripts/operator-read.mjs";
import { LOG_REASONS } from "../../shared/accessLog";
import { makeClass, startSchool, type School } from "./school";

let school: School;
beforeAll(async () => {
  school = await startSchool();
});
afterAll(() => school?.mf.dispose());
beforeEach(() => school.reset());

const run = async (sql: string) => (await school.db.prepare(sql).all()).results;
const args = (over: Partial<Args> & { organization: string }): Args => ({
  classId: null,
  reason: "problem",
  sql: "SELECT name FROM classes",
  env: "",
  remote: false,
  persistTo: null,
  ...over,
});

async function world() {
  const org = await school.organization();
  const admin = await school.teacher(org, "boss", { admin: true });
  const tess = await school.teacher(org, "tess");
  const klass = (await makeClass(tess.browser, org, "Algebra 1")).id;
  return { org, admin, tess, klass };
}

describe("the operator's look at stored records", () => {
  it("is logged for the school's admin and the class's teacher, and then reads", async () => {
    const { org, admin, tess, klass } = await world();
    const printed: string[] = [];
    await look(args({ organization: org, classId: klass }), run, (text) => printed.push(text), 1_800_000_000_000);
    expect(JSON.parse(printed[0]!)).toEqual([{ name: "Algebra 1" }]);
    expect(printed[1]).toContain("TELL THE SCHOOL");
    expect(printed[1]).toContain(REASONS.problem);

    const theirs = parseAccessLog((await tess.browser.get(`/api/classes/${klass}/access-log`)).json).lines;
    expect(theirs).toMatchObject([
      {
        action: "operator_access",
        reason: "problem",
        actor: { kind: "system" },
        target: { kind: "class", name: "Algebra 1" },
      },
    ]);
    const admins = parseAccessLog((await admin.browser.get(`/api/organizations/${org}/access-log`)).json).lines;
    expect(admins).toMatchObject([{ action: "operator_access", target: { kind: "class", name: null } }]);
  });

  it("reads nothing where the line can't be written", async () => {
    const { org, klass } = await world();
    const other = await school.organization();
    for (const wrong of [args({ organization: "nobody" }), args({ organization: other, classId: klass })]) {
      const printed: string[] = [];
      await expect(look(wrong, run, (text) => printed.push(text))).rejects.toThrow("Nothing was read");
      expect(printed).toEqual([]);
    }
    expect(await run("SELECT COUNT(*) AS n FROM access_log")).toEqual([{ n: 0 }]);
    // The school alone: its admin's line.
    await look(args({ organization: org }), run, () => {});
    expect(await run("SELECT target_kind, target_id, class_id FROM access_log")).toEqual([
      { target_kind: "organization", target_id: org, class_id: null },
    ]);
  });

  it("asks for a reason, one SELECT and which database", () => {
    const good = ["--local", "--organization=abc", "--reason=problem", "--sql=SELECT 1;"];
    expect(parse(good)).toMatchObject({ organization: "abc", reason: "problem", sql: "SELECT 1", remote: false });
    const without = (start: string, instead?: string) => [
      ...good.filter((a) => !a.startsWith(start)),
      ...(instead === undefined ? [] : [instead]),
    ];
    for (const bad of [
      without("--reason"),
      without("--reason", "--reason=curious"),
      without("--reason", "--reason=toString"),
      without("--organization"),
      without("--organization", "--organization=a'b"),
      without("--sql"),
      without("--sql", "--sql=DELETE FROM users"),
      without("--sql", "--sql=SELECT 1; DELETE FROM users"),
      without("--sql", "--sql=WITH a AS (SELECT 1) DELETE FROM users"),
      without("--local"),
      [...good, "--remote"],
    ]) {
      expect(() => parse(bad), bad.join(" ")).toThrow();
    }
    expect([...LOG_REASONS]).toEqual(Object.keys(REASONS));
  });
});
