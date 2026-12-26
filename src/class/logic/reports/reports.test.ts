import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { inflateRawSync } from "node:zlib";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatDate, fromDayNumber, dayNumber, schoolYear, thisQuarter, thisYear } from "./dates";
import { toDocx } from "./docx";
import { graphSummary, graphSvg } from "./graph";
import {
  buildReport,
  layoutReport,
  pointsTable,
  sampleSource,
  toCsv,
  toPrintHtml,
  toText,
  SECTIONS,
  type Report,
} from "./layout";
import {
  duration,
  formatValue,
  lowerIsBetter,
  measured,
  numbersOf,
  nowOf,
  roundValue,
  series,
  trendOf,
} from "./numbers";
import { summarySentences } from "./sentences";
import { HELP_LEVELS, type Measure, type PointInput, type ReportInput } from "./types";

const YEAR = { from: "2026-07-01", to: "2027-06-30" };
const point = (at: string, value: number, more: Partial<PointInput> = {}): PointInput => ({
  at,
  value,
  source: "typed",
  ...more,
});

const input = (more: Partial<ReportInput> = {}): ReportInput => ({
  goal: {
    text: "Solve two-step equations",
    measure: { kind: "percent" },
    start: { value: 35, at: "2026-10-02" },
    target: { value: 80, by: "2027-05-01" },
  },
  points: [point("2026-10-02", 35), point("2026-10-16", 45), point("2026-11-02", 40), point("2026-11-30", 60)],
  student: "Sam",
  supports: ["extra time", "read aloud"],
  comments: ["Works carefully."],
  samples: [],
  mistakes: [{ answer: "x = 9", count: 2 }],
  ...more,
});

describe("dates", () => {
  it("has the school year from July to June", () => {
    expect(schoolYear("2026-12-26")).toEqual(YEAR);
    expect(schoolYear("2027-06-30")).toEqual(YEAR);
    expect(schoolYear("2027-07-01").from).toBe("2027-07-01");
    expect(thisYear("2026-12-26")).toEqual({ from: "2026-07-01", to: "2026-12-26" });
    expect(thisYear("2026-12-26", { year: { from: "2026-08-17", to: "2027-06-04" } }).from).toBe("2026-08-17");
  });
  it("takes quarters as four equal parts unless the class has dates", () => {
    expect(thisQuarter("2026-07-01").from).toBe("2026-07-01");
    expect(thisQuarter("2026-12-26")).toEqual({ from: "2026-09-30", to: "2026-12-26" });
    const quarters = [
      { from: "2026-08-17", to: "2026-10-16" },
      { from: "2026-10-19", to: "2026-12-18" },
    ];
    expect(thisQuarter("2026-10-17", { quarters })).toEqual(quarters[0]);
    expect(thisQuarter("2026-11-01", { quarters })).toEqual({ from: "2026-10-19", to: "2026-11-01" });
    expect(thisQuarter("2026-07-02", { quarters })).toEqual(quarters[0]);
  });
  it("leaves no gap or overlap between the equal quarters", () => {
    fc.assert(
      fc.property(fc.integer({ min: 19_000, max: 25_000 }), (day) => {
        const today = fromDayNumber(day);
        const q = thisQuarter(today);
        expect(dayNumber(q.from)).toBeLessThanOrEqual(day);
        expect(q.to).toBe(today);
      }),
    );
  });
  it("knows a real date", () => {
    expect(dayNumber("2026-02-30")).toBeNaN();
    expect(formatDate("2026-10-02")).toBe("October 2, 2026");
  });
});

describe("numbers", () => {
  it("puts a point in the goal's units", () => {
    expect(measured(point("2026-10-02", 2, { outOf: 4 }), { kind: "percent" })).toBe(50);
    expect(measured(point("2026-10-02", 1, { outOf: 2 }), { kind: "count", max: 5 })).toBe(2.5);
    expect(measured(point("2026-10-02", 3), { kind: "rubric", max: 4 })).toBe(3);
    expect(measured(point("2026-10-02", 1, { outOf: 1, help: "hint" }), { kind: "help" })).toBe(2);
    expect(measured(point("2026-10-02", 1, { outOf: 1 }), { kind: "help" })).toBeNull();
    expect(measured(point("2026-10-02", 1, { outOf: 1, seconds: 90 }), { kind: "time" })).toBe(90);
    expect(measured({ at: "2026-10-02", value: null, source: "typed" }, { kind: "percent" })).toBeNull();
  });
  it("gives the latest, or the mean of the last three, and says which", () => {
    const data = series(input().points, { kind: "percent" }, YEAR);
    expect(nowOf(data, "latest")).toMatchObject({ method: "latest", value: 60, used: 1, at: "2026-11-30" });
    expect(nowOf(data, "meanLast3")).toMatchObject({ method: "meanLast3", used: 3 });
    expect(nowOf(data, "meanLast3")!.value).toBeCloseTo((45 + 40 + 60) / 3);
    expect(nowOf([], "latest")).toBeNull();
  });
  it("fits a line by least squares", () => {
    const data = series(
      [point("2026-10-01", 10), point("2026-10-11", 20), point("2026-10-21", 30)],
      { kind: "percent" },
      YEAR,
    );
    expect(trendOf(data)!.perDay).toBeCloseTo(1);
    expect(trendOf(data)!.valueAt("2026-10-31")).toBeCloseTo(40);
    expect(trendOf(data.slice(0, 1))).toBeNull();
  });
  it("says whether the target is met, on track, not on track or unknown", () => {
    const { goal } = input();
    const status = (points: PointInput[], g = goal) => numbersOf(g, points, YEAR).status;
    expect(status([])).toBe("noData");
    expect(status([point("2026-10-02", 35)])).toBe("noData");
    expect(status([point("2026-10-02", 85)])).toBe("met");
    expect(status([point("2026-10-02", 35), point("2026-11-02", 50)])).toBe("onTrack");
    expect(status([point("2026-10-02", 35), point("2026-12-02", 36)])).toBe("notOnTrack");
    expect(status([point("2027-05-02", 50)])).toBe("notOnTrack");
    expect(numbersOf(goal, [point("2026-10-02", 35), point("2026-11-02", 70)], YEAR).projected).toBe(100);
  });
  it("knows which way is better", () => {
    const help = {
      ...input().goal,
      measure: { kind: "help" } as Measure,
      start: { value: 3, at: "2026-10-02" },
      target: { value: 1, by: "2027-05-01" },
    };
    expect(lowerIsBetter(help)).toBe(true);
    expect(lowerIsBetter(input().goal)).toBe(false);
    expect(numbersOf(help, [point("2026-10-02", 0)], YEAR).status).toBe("met");
  });
  it("writes each measure", () => {
    expect(formatValue({ kind: "percent" }, 66.666)).toBe("67% correct");
    expect(formatValue({ kind: "count", max: 5 }, 4)).toBe("4 out of 5 correct");
    expect(formatValue({ kind: "rubric", max: 4 }, 2.55)).toBe("2.6 out of 4 points");
    expect(formatValue({ kind: "help" }, 2)).toBe("with a hint");
    expect(formatValue({ kind: "time" }, 80)).toBe("1 minute 20 seconds");
    expect(duration(1)).toBe("1 second");
    expect(duration(120)).toBe("2 minutes");
  });
});

describe("sentences", () => {
  const text = (report: Report, iep: boolean) =>
    summarySentences(report, { iep })
      .map((s) => s.text)
      .join(" ");

  it("fills in the plain wording", () => {
    expect(text(buildReport(input(), { range: YEAR }), false)).toBe(
      "At the start, on October 2, 2026, Sam got 35% correct. In the latest check, on November 30, 2026, Sam got 60% correct. " +
        "Target: 80% correct, by May 1, 2027. Over this time the results are getting better, by about 2.6 percentage points a week. " +
        "Sam is on track to reach the target. At this rate the result on May 1, 2027 would be about 100% correct. " +
        "This report covers July 1, 2026 to June 30, 2027, with 4 results.",
    );
  });
  it("fills in the IEP wording", () => {
    const iep = text(buildReport(input(), { range: YEAR, now: "meanLast3" }), true);
    expect(iep).toContain("Baseline: on October 2, 2026");
    expect(iep).toContain(
      "Present level: on average over the last 3 checks, up to November 30, 2026, Sam got 48% correct.",
    );
    expect(iep).toContain("Goal criterion: 80% correct");
    expect(iep).toContain("Progress code SP (sufficient progress to meet the goal).");
  });
  it.each([
    [{ kind: "count", max: 5 }, 1, 4, "Sam got 4 out of 5 correct"],
    [{ kind: "help" }, 3, 1, "Sam did the work with a reminder"],
    [{ kind: "rubric", max: 4 }, 1, 3, "Sam scored 3 out of 4 points"],
    [{ kind: "time" }, 120, 80, "Sam took 1 minute 20 seconds"],
  ] as const)("words the %o measure", (measure, start, latest, expected) => {
    const report = buildReport(
      input({
        goal: {
          text: "g",
          measure,
          start: { value: start, at: "2026-10-02" },
          target: { value: latest, by: "2027-05-01" },
        },
        points: [point("2026-10-02", start), point("2026-11-02", latest)],
      }),
      { range: YEAR },
    );
    for (const iep of [false, true]) expect(text(report, iep)).toContain(expected);
    expect(text(report, false)).toContain("getting better");
  });
  it("says so when there are no results, or the target date has passed", () => {
    expect(text(buildReport(input({ points: [] }), { range: YEAR }), false)).toContain(
      "There are no results between July 1, 2026 and June 30, 2027.",
    );
    const late = buildReport(input({ points: [point("2027-05-03", 50)] }), { range: YEAR });
    expect(text(late, false)).toContain("Sam had not reached the target by May 1, 2027.");
  });
});

describe("layout", () => {
  const headings = (report: Report, iep: boolean) => layoutReport(report, { iep }).sections.map((s) => s.heading);

  it("has its sections in order, with those left out gone", () => {
    const all = buildReport(input({ samples: [{ id: "a", title: "Work", svg: "<svg/>" }] }), {
      range: YEAR,
      include: Object.fromEntries(SECTIONS.map((k) => [k, true])),
    });
    expect(layoutReport(all, { iep: false }).sections.map((s) => s.key)).toEqual(["goal", ...SECTIONS]);
    expect(headings(all, true).slice(0, 3)).toEqual(["Annual goal", "Present level", "Progress toward the goal"]);
    expect(headings(all, true)).toContain("Accommodations used");
    const none = buildReport(input(), { range: YEAR, include: Object.fromEntries(SECTIONS.map((k) => [k, false])) });
    expect(headings(none, false)).toEqual(["Goal"]);
  });
  it("puts the teacher's words in place of a sentence, and leaves out an emptied one", () => {
    const report = buildReport(input(), { range: YEAR, edits: { now: "My own words.", trend: "" } });
    const out = toText(report, { iep: false });
    expect(out).toContain("My own words.");
    expect(out).not.toContain("In the latest check");
    expect(out).not.toContain("Over this time");
  });
  it("lists every point, with those of no value and what was recorded", () => {
    const report = buildReport(
      input({
        points: [point("2026-10-20", 1, { outOf: 4, source: "question", note: "tired", help: "hint", seconds: 40 })],
      }),
      { range: YEAR },
    );
    expect(pointsTable(report).rows).toEqual([
      ["October 20, 2026", "25% correct (1 out of 4)", "with a hint", "40 seconds", "tired", "A question"],
    ]);
  });
  it("shows only real pictures, and SVG only as one", () => {
    expect(sampleSource({ id: "a", title: "", picture: "javascript:alert(1)" })).toBeNull();
    expect(sampleSource({ id: "a", title: "", picture: "https://example.com/a.png" })).toBeNull();
    expect(sampleSource({ id: "a", title: "", svg: "<svg><script/></svg>" })).not.toContain("<");
    expect(sampleSource({ id: "a", title: "", picture: "data:image/png;base64,AAAA" })).toBe(
      "data:image/png;base64,AAAA",
    );
  });
  it("writes CSV that a spreadsheet won't run", () => {
    const report = buildReport(input({ points: [point("2026-10-20", 50, { note: "=1+1" })] }), { range: YEAR });
    expect(toCsv(report)).toContain(`"'=1+1"`);
    expect(toCsv(report).startsWith("\uFEFFDate,Result,")).toBe(true);
  });
});

/** The files of a zip, unpacked (a .docx is one). */
function unzip(buffer: Buffer): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  let end = buffer.length - 22;
  while (buffer.readUInt32LE(end) !== 0x06054b50) end--;
  let at = buffer.readUInt32LE(end + 16);
  for (let i = 0; i < buffer.readUInt16LE(end + 10); i++) {
    const method = buffer.readUInt16LE(at + 10);
    const size = buffer.readUInt32LE(at + 20);
    const nameLength = buffer.readUInt16LE(at + 28);
    const local = buffer.readUInt32LE(at + 42);
    const name = buffer.toString("utf8", at + 46, at + 46 + nameLength);
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const data = buffer.subarray(start, start + size);
    files.set(name, method === 8 ? inflateRawSync(data) : data);
    at += 46 + nameLength + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32);
  }
  return files;
}

async function docxFiles(blob: Blob): Promise<Map<string, Buffer>> {
  const bytes = await new Promise<ArrayBuffer>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.readAsArrayBuffer(blob);
  });
  return unzip(Buffer.from(bytes));
}

function xml(source: string): Document {
  const parsed = new DOMParser().parseFromString(source, "application/xml");
  expect(parsed.getElementsByTagName("parsererror")).toHaveLength(0);
  return parsed;
}

const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpXpwAAAABJRU5ErkJggg==";

describe("Word", () => {
  it("has the report's words, the pictures it was given and the sample's own", async () => {
    const report = buildReport(input({ samples: [{ id: "a", title: "Sample one", picture: PNG }] }), {
      range: YEAR,
      include: { samples: true },
    });
    const graph = { type: "png" as const, data: new Uint8Array([1, 2, 3]), width: 1280, height: 720 };
    const files = await docxFiles(await toDocx(report, { iep: true }, { graph }));
    const body = xml(files.get("word/document.xml")!.toString("utf8"));
    expect(body.documentElement.textContent).toContain("IEP progress report");
    expect(body.documentElement.textContent).toContain("Sample one");
    expect([...files.keys()].filter((name) => name.startsWith("word/media/"))).toHaveLength(2);
  });
});

/** Words a person typed, without the one word the plain report must never add. */
const typed = fc.string({ unit: "binary", maxLength: 30 }).filter((s) => !/iep|individualized/i.test(s));
const hostile = fc.oneof(
  typed,
  fc.constantFrom('<zz a="1">', "</p><zz>", "=HYPERLINK(1)", "@x", "+1", "-1", 'a,"b"\r\nc'),
);
const date = fc.integer({ min: dayNumber("2025-01-01"), max: dayNumber("2028-12-31") }).map(fromDayNumber);
const amount = fc.oneof(fc.integer({ min: -10, max: 5000 }), fc.double({ noNaN: false }));
const measure: fc.Arbitrary<Measure> = fc.record(
  {
    kind: fc.constantFrom("percent", "count", "help", "rubric", "time"),
    max: fc.integer({ min: 1, max: 20 }),
    rows: fc.array(hostile, { maxLength: 3 }),
  },
  { requiredKeys: ["kind"] },
);
const anyPoint: fc.Arbitrary<PointInput> = fc.record(
  {
    at: date,
    value: fc.option(amount),
    outOf: fc.integer({ min: 0, max: 20 }),
    help: fc.constantFrom(...HELP_LEVELS),
    seconds: amount,
    note: hostile,
    source: fc.constantFrom("typed", "question"),
  },
  { requiredKeys: ["at", "value", "source"] },
);
const anyInput: fc.Arbitrary<ReportInput> = fc.record({
  goal: fc.record({
    text: hostile,
    measure,
    start: fc.record({ value: amount, at: date }),
    target: fc.record({ value: amount, by: date }),
  }),
  points: fc.array(anyPoint, { maxLength: 12 }),
  student: hostile,
  supports: fc.array(hostile, { maxLength: 3 }),
  comments: fc.array(hostile, { maxLength: 3 }),
  samples: fc.array(
    fc.record({ id: typed, title: hostile, svg: hostile, picture: hostile }, { requiredKeys: ["id", "title"] }),
    { maxLength: 2 },
  ),
  mistakes: fc.array(fc.record({ answer: hostile, count: fc.nat(100) }), { maxLength: 3 }),
});
const everything = Object.fromEntries(SECTIONS.map((k) => [k, true]));
const anyReport = fc
  .tuple(anyInput, date, date, fc.constantFrom("latest" as const, "meanLast3" as const), fc.boolean())
  .map(([data, a, b, now, whole]) =>
    buildReport(data, {
      range: whole ? { from: "2025-01-01", to: "2028-12-31" } : a < b ? { from: a, to: b } : { from: b, to: a },
      now,
      include: everything,
    }),
  );

describe("any report", () => {
  it("never says IEP with the switch off", () => {
    const banned = /iep|individualized education/i;
    fc.assert(
      fc.property(anyReport, (report) => {
        expect(toPrintHtml(report, { iep: false }).replace(/data:[^"]*/g, "")).not.toMatch(banned);
        expect(toText(report, { iep: false })).not.toMatch(banned);
        expect(toCsv(report)).not.toMatch(banned);
      }),
    );
  });
  it("never says IEP in a Word file with the switch off", async () => {
    await fc.assert(
      fc.asyncProperty(anyReport, async (report) => {
        const files = await docxFiles(await toDocx(report, { iep: false }));
        for (const [name, data] of files) {
          if (!name.endsWith(".xml")) continue;
          const parsed = xml(data.toString("utf8"));
          expect(parsed.documentElement.textContent).not.toMatch(/iep|individualized education/i);
        }
      }),
      { numRuns: 25 },
    );
  });
  it("lets nothing typed into the page as markup", () => {
    fc.assert(
      fc.property(anyReport, fc.boolean(), (report, iep) => {
        const html = toPrintHtml(report, { iep });
        expect(html).not.toContain("<zz");
        const page = new DOMParser().parseFromString(html, "text/html");
        const allowed =
          "article h1 h2 p br section ul li table caption thead tbody tr th td figure figcaption img " +
          "svg title desc line text circle rect path polyline";
        for (const element of page.body.querySelectorAll("*")) {
          expect(allowed.split(" ")).toContain(element.tagName.toLowerCase());
          for (const attribute of element.attributes) expect(attribute.name).not.toMatch(/^on/);
        }
        for (const img of page.querySelectorAll("img")) expect(img.getAttribute("src")).toMatch(/^data:image\//);
      }),
    );
  });
  it("draws valid SVG for any points", () => {
    fc.assert(
      fc.property(anyReport, fc.boolean(), fc.boolean(), (report, iep, print) => {
        const graph = { goal: report.input.goal, data: report.numbers.data, range: report.range };
        const svg = graphSvg(graph, { iep, theme: print ? "print" : "screen" });
        const parsed = xml(svg);
        expect(parsed.documentElement.tagName).toBe("svg");
        expect(parsed.getElementsByTagName("circle")).toHaveLength(report.numbers.data.length + 1);
        expect(parsed.getElementsByTagName("desc")[0]!.textContent!.length).toBeGreaterThan(0);
        for (const element of parsed.getElementsByTagName("*")) {
          for (const { name, value } of element.attributes) {
            if (name !== "xmlns") expect(value).not.toMatch(/NaN|Infinity|undefined/);
          }
        }
        expect(graphSummary(graph)).toContain("over time");
      }),
    );
  });
  it("gives CSV that reads back", () => {
    fc.assert(
      fc.property(anyReport, (report) => {
        const rows = parseCsv(toCsv(report));
        expect(rows).toHaveLength(report.points.length + 1);
        report.points.forEach((p, i) => {
          const row = rows[i + 1]!;
          expect(row).toHaveLength(9);
          expect(row[0]).toBe(p.at);
          // A cell a spreadsheet would run carries a mark in front of it.
          const note = [...(p.note ?? "")].filter((c) => c >= " " || "\t\r\n".includes(c)).join("");
          const stored = row[7]!;
          expect(/^[=+\-@\t\r]/.test(stored)).toBe(false);
          if (p.note !== undefined && !/[\ud800-\udfff\ufffe\uffff]/.test(p.note)) {
            expect(stored).toBe(/^[=+\-@\t\r]/.test(note) ? `'${note}` : note);
          }
        });
      }),
    );
  });
  it("has the same numbers in the sentences as in the tables", () => {
    fc.assert(
      fc.property(anyReport, fc.boolean(), (report, iep) => {
        const { numbers, input: data } = report;
        const sentences = summarySentences(report, { iep });
        const say = (id: string) => sentences.find((s) => s.id === id)!.text;
        const doc = layoutReport(report, { iep });
        const levels = doc.sections.find((s) => s.key === "levels")!.blocks[0]!;
        if (levels.type !== "table") throw new Error("levels is a table");
        expect(say("start")).toContain(levels.rows[0]![1]);
        expect(say("target")).toContain(levels.rows[2]![1]);
        if (numbers.now) {
          expect(say("now")).toContain(levels.rows[1]![1]);
          if (numbers.now.method === "latest") {
            const value = formatValue(data.goal.measure, roundValue(data.goal.measure, numbers.now.value));
            expect(pointsTable(report).rows.some((row) => row[1]!.startsWith(value))).toBe(true);
          }
        }
      }),
    );
  });
});

/** A small reader of CSV (RFC 4180), to read ours back. */
function parseCsv(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const body = source.replace(/^\uFEFF/, "");
  for (let i = 0; i < body.length; i++) {
    const c = body[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (body[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\r" && body[i + 1] === "\n") {
      rows.push([...row, cell]);
      row = [];
      cell = "";
      i++;
    } else cell += c;
  }
  return rows;
}

describe("the engine stores nothing", () => {
  it("has no storage calls", () => {
    const folder = path.resolve("src/class/logic/reports");
    const files = readdirSync(folder).filter((name) => !name.endsWith(".test.ts"));
    expect(files.length).toBeGreaterThan(5);
    for (const name of files) {
      expect(readFileSync(path.join(folder, name), "utf8")).not.toMatch(/localStorage|sessionStorage|indexedDB/);
    }
  });
});
