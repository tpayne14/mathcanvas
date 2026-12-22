import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkName, classListCsv, csvCell, parseRoster, ROSTER_MAX } from "./roster";

const names = (text: string) => parseRoster(text).rows.map((row) => row.name);

describe("class lists", () => {
  it("reads one name column or first and last, with or without a header", () => {
    expect(names("Ana B.\nCal D.\n")).toEqual(["Ana B.", "Cal D."]);
    expect(names("Name\nAna B.")).toEqual(["Ana B."]);
    expect(names("First,Last\nAna,Brown\nCal,Diaz")).toEqual(["Ana Brown", "Cal Diaz"]);
    expect(names("Last name,First name,Email\nBrown,Ana,ana@example.test")).toEqual(["Ana Brown"]);
    expect(names("Ana,Brown\nCal,Diaz")).toEqual(["Ana Brown", "Cal Diaz"]);
    expect(names("First;Last\r\nAna;Brown")).toEqual(["Ana Brown"]);
    expect(names("first\tlast\nAna\tBrown")).toEqual(["Ana Brown"]);
  });

  it("takes a byte-order mark, CRLF, quoted fields and blank lines", () => {
    expect(names('\uFEFFName\r\n"Brown, Ana"\r\n\r\n"Cal ""C"" Diaz"\r\n , \r\n')).toEqual([
      "Brown, Ana",
      'Cal "C" Diaz',
    ]);
  });

  it("flags duplicates and keeps them", () => {
    const rows = parseRoster("Ana B.\nana  b.\nCal").rows;
    expect(rows.map((r) => [r.name, r.duplicate, r.line])).toEqual([
      ["Ana B.", false, 1],
      ["ana b.", true, 2],
      ["Cal", false, 3],
    ]);
  });

  it("says what it can't read, by line", () => {
    expect(parseRoster(`Ana\n${"x".repeat(81)}\nB\u0007ob\n"C\nd"\nEve\u202Egnp`).problems).toEqual([
      { line: 2, problem: "too-long" },
      { line: 3, problem: "control-character" },
      { line: 4, problem: "control-character" },
      { line: 6, problem: "control-character" },
    ]);
    expect(parseRoster('Ana\n"Cal').problems).toEqual([{ line: 2, problem: "quote" }]);
    expect(parseRoster("a,b,c\nd,e,f")).toMatchObject({ rows: [], problems: [{ line: 1, problem: "needs-header" }] });
  });

  it("stops at the most a list may hold", () => {
    const list = (n: number) => parseRoster(Array.from({ length: n }, (_, i) => `Student ${i}`).join("\n"));
    expect(list(ROSTER_MAX)).toMatchObject({ tooMany: false });
    expect(list(ROSTER_MAX + 1)).toMatchObject({ tooMany: true });
    expect(list(ROSTER_MAX + 1).rows).toHaveLength(ROSTER_MAX);
  });

  it("writes formulas as text", () => {
    for (const value of ["=1+1", "+cmd", "-2", "@SUM(A1)", '=HYPERLINK("x")']) {
      expect(csvCell(value).startsWith(`"'${value[0]}`), value).toBe(true);
    }
    expect(csvCell("Ana B.")).toBe("Ana B.");
  });

  it("reads back what it writes", () => {
    const name = fc
      .string({ unit: fc.constantFrom(..."aB é,;\"'=+-@.\t", "Z"), minLength: 1, maxLength: 20 })
      .map((raw) => checkName(raw))
      .filter((checked) => "name" in checked)
      .map((checked) => (checked as { name: string }).name)
      // An apostrophe before a formula sign is how one is escaped.
      .filter((n) => !/^'[=+\-@]/.test(n));
    fc.assert(
      fc.property(fc.array(name, { maxLength: 8 }), (list) => {
        expect(names(classListCsv(list))).toEqual(list);
      }),
      { numRuns: 500 },
    );
  });

  it("never fails on whatever it is given", () => {
    fc.assert(fc.property(fc.string({ unit: "binary" }), (text) => void parseRoster(text)));
  });
});
