// Checking each kind of question, and what a set of answers comes to, whatever order they arrive in.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkAnswer, type Verdict } from "./checking";
import { mark, withTeacherMarks, type Entry, type Facts, type HandIn } from "./marking";
import { DEFAULT_SETTINGS, parseQuestions, parseSettings, type Answer, type Settings } from "./questions";
import { fill, variation } from "./variation";

const qid = (name: string) => `question-${name}`;
const { questions, keys } = parseQuestions(
  [
    { id: qid("number"), type: "number", prompt: "Solve 4x - 3 = 17", points: 2 },
    {
      id: qid("one"),
      type: "choice",
      prompt: "Slope of y = 3x - 2?",
      points: 1,
      choices: [
        { id: "a", text: "2" },
        { id: "b", text: "3" },
        { id: "c", text: "-2" },
      ],
    },
    {
      id: qid("several"),
      type: "choice",
      prompt: "Which are even?",
      several: true,
      points: 2,
      choices: [
        { id: "a", text: "2" },
        { id: "b", text: "3" },
        { id: "c", text: "4" },
      ],
    },
    { id: qid("points"), type: "graph", prompt: "Plot (0,1) and (2,3)", points: 2 },
    { id: qid("line"), type: "graph", prompt: "Plot y = x + 1", points: 2 },
    { id: qid("steps"), type: "steps", prompt: "Solve", given: "3x + 4 = 19", points: 3 },
    {
      id: qid("table"),
      type: "table",
      prompt: "y = 2x + 1",
      columns: ["x", "y"],
      rows: [
        ["1", null],
        ["2", null],
        ["3", null],
      ],
      points: 3,
    },
    {
      id: qid("match"),
      type: "match",
      prompt: "Match",
      points: 2,
      items: [
        { id: "i1", text: "2(x+3)" },
        { id: "i2", text: "x+x+x" },
      ],
      targets: [
        { id: "t1", text: "2x+6" },
        { id: "t2", text: "3x" },
      ],
    },
    {
      id: qid("corner"),
      type: "geometry",
      prompt: "Find the right angle",
      points: 1,
      labels: [
        { id: "A", text: "Corner A" },
        { id: "B", text: "Corner B" },
      ],
    },
    { id: qid("measure"), type: "geometry", prompt: "The angle at B", points: 1 },
    { id: qid("open"), type: "open", prompt: "Explain", points: 4 },
  ],
  {
    [qid("number")]: { answer: "5" },
    [qid("one")]: { correct: ["b"] },
    [qid("several")]: { correct: ["a", "c"] },
    [qid("points")]: {
      points: [
        [0, 1],
        [2, 3],
      ],
    },
    [qid("line")]: { line: "y = x + 1" },
    [qid("steps")]: { answer: "x = 5" },
    [qid("table")]: { cells: { "0,1": "3", "1,1": "5", "2,1": "7" } },
    [qid("match")]: { pairs: { i1: "t1", i2: "t2" } },
    [qid("corner")]: { correct: ["A"] },
    [qid("measure")]: { answer: "40", tolerance: 1 },
  },
);

const check = (name: string, answer: Answer, partial = false) =>
  checkAnswer(
    questions.find((q) => q.id === qid(name))!,
    keys[qid(name)],
    answer,
    partial,
  );

describe("checking", () => {
  const cases: [string, Answer, Verdict, Verdict?][] = [
    ["number", { text: "x = 5" }, "right"],
    ["number", { text: "4" }, "wrong"],
    ["number", { text: "five" }, "look"],
    ["number", { text: "  " }, "none"],
    ["one", { chosen: ["b"] }, "right"],
    ["one", { chosen: ["a"] }, "wrong"],
    ["several", { chosen: ["a", "c"] }, "right"],
    ["several", { chosen: ["a"] }, "wrong", "partly"],
    ["several", { chosen: ["a", "b", "c"] }, "wrong", "partly"],
    [
      "points",
      {
        points: [
          [2, 3],
          [0, 1],
        ],
      },
      "right",
    ],
    ["points", { points: [[0, 1]] }, "wrong", "partly"],
    [
      "points",
      {
        points: [
          [0, 1],
          [2, 3],
          [4, 4],
        ],
      },
      "wrong",
      "partly",
    ],
    [
      "line",
      {
        points: [
          [0, 1],
          [-3, -2],
        ],
      },
      "right",
    ],
    [
      "line",
      {
        points: [
          [0, 1],
          [0, 1],
        ],
      },
      "wrong",
      "partly",
    ],
    [
      "line",
      {
        points: [
          [0, 1],
          [3, 9],
        ],
      },
      "wrong",
      "partly",
    ],
    ["steps", { lines: ["3x + 4 - 4 = 19 - 4", "3x = 15", "x = 5"] }, "right"],
    ["steps", { lines: ["3x = 15", "x = 6"] }, "wrong", "partly"],
    ["steps", { lines: ["3x = 23", "x = 9"] }, "wrong"],
    ["steps", { lines: ["3x + 4 = 19"] }, "wrong"],
    ["steps", { lines: ["3x = 15", "x = five"] }, "look"],
    ["table", { cells: { "0,1": "3", "1,1": "5", "2,1": "7" } }, "right"],
    ["table", { cells: { "0,1": "3", "1,1": "4", "2,1": "7" } }, "wrong", "partly"],
    ["table", { cells: { "0,1": "three" } }, "wrong", "look"],
    ["table", { cells: { "0,1": "3", "1,1": "5", "2,1": "seven" } }, "look"],
    ["match", { pairs: { i1: "t1", i2: "t2" } }, "right"],
    ["match", { pairs: { i1: "t1", i2: "t1" } }, "wrong", "partly"],
    ["corner", { chosen: ["A"] }, "right"],
    ["measure", { text: "40.5°" }, "right"],
    ["measure", { text: "45" }, "wrong"],
    ["open", { text: "Because both sides are equal" }, "look"],
    // Not the shape of answer the question takes: the teacher looks.
    ["number", { chosen: ["a"] }, "look"],
  ];
  it.each(cases)("%s %j is %s", (name, answer, plain, partial = plain) => {
    expect(check(name, answer).verdict).toBe(plain);
    expect(check(name, answer, true).verdict).toBe(partial);
  });

  it("gives a share for right lines, cells, points and pairs only when partial credit is on", () => {
    expect(check("table", { cells: { "0,1": "3", "1,1": "5", "2,1": "8" } }, true).share).toBeCloseTo(2 / 3);
    expect(check("match", { pairs: { i1: "t1", i2: "t1" } }, true).share).toBe(0.5);
    expect(check("several", { chosen: ["a"] }, true).share).toBe(0.5);
    expect(check("steps", { lines: ["3x = 15", "x = 6"] }, true).share).toBeCloseTo(1 / 3);
    expect(check("steps", { lines: ["3x = 15", "x = 6"] }).share).toBe(0);
  });
});

// ------------------------------------------------------------ what a set of answers comes to

const answers: Answer[] = [{ text: "5" }, { text: "4" }, { text: "five" }, { text: "x=5" }, { text: "" }];
const entryArb: fc.Arbitrary<Entry> = fc
  .record({
    id: fc.integer({ min: 0, max: 30 }),
    q: fc.constantFrom("number", "measure", "one"),
    answer: fc.nat(answers.length - 1),
    check: fc.boolean(),
    deviceAt: fc.integer({ min: 0, max: 1000 }),
    n: fc.nat(5),
    received: fc.integer({ min: 0, max: 1000 }),
  })
  .map((r) => ({
    id: `entry-${r.id}`,
    questionId: qid(r.q),
    answer: answers[r.answer]!,
    check: r.check,
    deviceAt: r.deviceAt,
    n: r.n,
    madeAt: r.deviceAt,
    receivedAt: Math.max(r.received, r.deviceAt),
  }));

const settingsArb: fc.Arbitrary<Settings> = fc
  .record({
    check: fc.constantFrom("now" as const, "later" as const),
    tries: fc.constantFrom(null, 1, 2),
    partial: fc.boolean(),
    points: fc.constant(true),
    due: fc.constantFrom(null, 500),
    lockAfterDue: fc.boolean(),
    changeAfterHandIn: fc.boolean(),
  })
  .map((s) => ({ ...DEFAULT_SETTINGS, ...s }));

/** The same entry id twice is the same entry: the server keeps the first. */
const asStored = (list: Entry[]) => [...new Map(list.map((e) => [e.id, e])).values()];

describe("a set of answers", () => {
  it("comes to the same whatever order they arrive in, and sent again adds nothing", () => {
    fc.assert(
      fc.property(
        fc.array(entryArb, { maxLength: 12 }),
        settingsArb,
        fc.option(fc.subarray(Array.from({ length: 31 }, (_, i) => `entry-${i}`))),
        fc.option(fc.integer({ min: 0, max: 1000 })),
        fc.nat(),
        (list, settings, handed, deadline, seed) => {
          const entries = asStored(list);
          const handIn: HandIn | null = handed && { madeAt: 900, receivedAt: 900, entries: handed };
          const facts: Facts = {
            settings,
            questions,
            keys,
            entries,
            handIn,
            deadline,
            acceptLate: false,
            releasedAt: seed % 3 ? null : seed % 1000,
            firstHandedAt: handIn && handIn.receivedAt,
            returnedAt: null,
          };
          const want = mark(facts);
          const mixed = [...entries].sort(
            (a, b) => ((a.n * 7 + a.deviceAt + seed) % 13) - ((b.n * 7 + b.deviceAt + seed) % 13),
          );
          expect(mark({ ...facts, entries: mixed })).toEqual(want);
          expect(mark({ ...facts, entries: [...entries].reverse() })).toEqual(want);
        },
      ),
      { numRuns: 300 },
    );
  });

  const entry = (id: string, text: string, extra: Partial<Entry> = {}): Entry => ({
    id,
    questionId: qid("number"),
    answer: { text },
    check: true,
    deviceAt: 1,
    n: 1,
    madeAt: 1,
    receivedAt: 1,
    ...extra,
  });
  const facts = (entries: Entry[], extra: Partial<Facts> = {}, settings: object = {}): Facts => ({
    settings: parseSettings({ points: true, ...settings }),
    questions,
    keys,
    entries,
    handIn: null,
    deadline: null,
    acceptLate: false,
    releasedAt: null,
    firstHandedAt: null,
    returnedAt: null,
    ...extra,
  });
  const of = (result: ReturnType<typeof mark>) => result.questions[qid("number")]!;

  it("counts only as many checks as there are tries, in the order the student made them", () => {
    const list = [
      entry("e-3", "5", { deviceAt: 3 }),
      entry("e-1", "1", { deviceAt: 1 }),
      entry("e-2", "2", { deviceAt: 2 }),
    ];
    const two = of(mark(facts(list, {}, { tries: 2 })));
    expect([two.verdict, two.triesUsed, two.notCounted]).toEqual(["wrong", 2, { "e-3": "no_tries" }]);
    expect(of(mark(facts(list, {}, { tries: 3 }))).verdict).toBe("right");
  });

  it("keeps a right try right, and checks an unchecked answer at hand-in only while a try is left", () => {
    const list = [entry("e-1", "5"), entry("e-2", "4", { deviceAt: 2 })];
    expect(of(mark(facts(list))).verdict).toBe("right");
    const draft = [entry("e-1", "4"), entry("e-2", "5", { deviceAt: 2, check: false })];
    const handIn = { madeAt: 9, receivedAt: 9, entries: ["e-1", "e-2"] };
    expect(of(mark(facts(draft))).verdict).toBe("wrong");
    expect(of(mark(facts(draft, { handIn }))).verdict).toBe("right");
    expect(of(mark(facts(draft, { handIn }, { tries: 1 }))).verdict).toBe("wrong");
  });

  it("takes only what was handed in once that locks it, late arrivals included", () => {
    const list = [
      entry("e-1", "4", { check: false }),
      // Made before the hand-in, arrived after it: it was on the list.
      entry("e-2", "5", { check: false, deviceAt: 2, receivedAt: 500 }),
      entry("e-3", "7", { check: false, deviceAt: 0, receivedAt: 600 }),
    ];
    const handIn = { madeAt: 9, receivedAt: 9, entries: ["e-1", "e-2"] };
    const locked = of(mark(facts(list, { handIn }, { check: "later", changeAfterHandIn: false })));
    expect([locked.verdict, locked.notCounted]).toEqual(["right", { "e-3": "after_hand_in" }]);
    const open = of(
      mark(facts([...list, entry("e-4", "8", { deviceAt: 4, check: false })], { handIn }, { check: "later" })),
    );
    expect(open.verdict).toBe("wrong");
  });

  it("does not count what arrived after a test's time, whatever the device says, until the teacher accepts it", () => {
    const list = [
      entry("e-1", "4", { receivedAt: 100 }),
      entry("e-2", "5", { deviceAt: 2, madeAt: 50, receivedAt: 101 }),
    ];
    const test = { test: { minutes: 1 } };
    const at = (deadline: number, acceptLate = false) => mark(facts(list, { deadline, acceptLate }, test));
    expect([of(at(101)).verdict, at(101).afterTime]).toEqual(["right", false]);
    expect([of(at(100)).verdict, at(100).afterTime, of(at(100)).notCounted]).toEqual([
      "wrong",
      true,
      { "e-2": "after_time" },
    ]);
    expect(of(at(100, true)).verdict).toBe("right");
  });

  it("locks after the due date only when the teacher chose that, and marks late by when it arrived", () => {
    const list = [entry("e-1", "5", { madeAt: 2_000, receivedAt: 2_000 })];
    const handIn = { madeAt: 900, receivedAt: 5_000_000, entries: ["e-1"] };
    expect(of(mark(facts(list, {}, { due: 1_000 }))).verdict).toBe("right");
    expect(of(mark(facts(list, {}, { due: 1_000, lockAfterDue: true }))).verdict).toBe("none");
    const done = mark(facts(list, { handIn }, { due: 1_000 }));
    expect([done.late, done.offline]).toEqual([true, true]);
  });

  it("does not count, while a key is held, what arrived after the student could see it", () => {
    const list = [
      entry("e-1", "4", { check: false, receivedAt: 100 }),
      // With the hand-in that was first.
      entry("e-2", "4", { check: false, deviceAt: 2, receivedAt: 200 }),
      entry("e-3", "5", { check: false, deviceAt: 3, receivedAt: 400 }),
    ];
    const later = { check: "later" };
    const at = (extra: Partial<Facts>, settings: object = later) => of(mark(facts(list, extra, settings)));
    const released = { releasedAt: 300, firstHandedAt: 200 };
    expect([at(released).verdict, at(released).notCounted]).toEqual(["wrong", { "e-3": "after_release" }]);
    // Released before the hand-in: from the hand-in, its own answers included.
    expect(at({ releasedAt: 50, firstHandedAt: 200 }).notCounted).toEqual({ "e-3": "after_release" });
    // Not handed in: nothing can have been seen. Sent back since, or late answers counted: they count.
    expect(at({ releasedAt: 300 }).verdict).toBe("right");
    expect(at({ ...released, returnedAt: 350 }).verdict).toBe("right");
    expect(at({ ...released, returnedAt: 250 }).verdict).toBe("wrong");
    expect(at({ ...released, acceptLate: true }).verdict).toBe("right");
    // A test's time running out settles it as handing in does.
    expect(at({ releasedAt: 300, deadline: 350 }, { test: {} }).verdict).toBe("wrong");
    // Practice checked right away sent its key with the work.
    expect(at(released, {}).notCounted).toEqual({});
  });

  it("keeps an answer it couldn't read for the teacher, unless a try is right", () => {
    const table = (id: string, cells: Record<string, string>, deviceAt: number): Entry => ({
      ...entry(id, "", { deviceAt }),
      questionId: qid("table"),
      answer: { cells },
    });
    const partly = table("e-1", { "0,1": "3", "1,1": "5", "2,1": "8" }, 1);
    const unread = table("e-2", { "0,1": "seven" }, 2);
    const run = (list: Entry[]) => {
      const result = mark(facts(list, {}, { partial: true }));
      return [result.questions[qid("table")]!.verdict, result.questions[qid("table")]!.share, result.needsLook];
    };
    expect(run([partly, unread])).toEqual(["look", 2 / 3, true]);
    expect(run([{ ...unread, deviceAt: 0 }, partly])).toEqual(["look", 2 / 3, true]);
    const right = table("e-3", { "0,1": "3", "1,1": "5", "2,1": "7" }, 3);
    expect(run([unread, right])).toEqual(["right", 1, false]);
  });

  it("lets the teacher's mark win, and keeps the computer's beside it", () => {
    const result = mark(facts([entry("e-1", "4")], { handIn: { madeAt: 2, receivedAt: 2, entries: ["e-1"] } }));
    const by = { done: null, comment: null, by: "tess", at: 1 };
    expect(withTeacherMarks(result, questions, {})).toMatchObject({ done: true, points: 0 });
    expect(withTeacherMarks(result, questions, { [qid("number")]: { ...by, points: 1.5 } }).points).toBe(1.5);
    expect(withTeacherMarks(result, questions, { "": { ...by, done: false, points: 9 } })).toMatchObject({
      done: false,
      points: 9,
    });
    expect(of(result).verdict).toBe("wrong");
  });
});

describe("a student's own copy", () => {
  const made = parseQuestions(
    [
      {
        id: qid("made"),
        type: "number",
        prompt: "Solve [[a]]x + [[b]] = [[c]]",
        variables: [
          { name: "a", min: 2, max: 9 },
          { name: "b", min: -9, max: 9, not: [0] },
          { name: "x", min: -12, max: 12 },
          { name: "c", from: "[[a]]*[[x]]+[[b]]" },
        ],
      },
      ...questions.slice(1, 4),
    ],
    {
      [qid("made")]: { answer: "x = [[x]]" },
      ...Object.fromEntries(questions.slice(1, 4).map((q) => [q.id, keys[q.id]])),
    },
  );
  const test = parseSettings({ test: { shuffle: true, numbers: true, minutes: 10 } });

  it("is the same every time for one seed, and its key fits its own numbers", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 ** 31 }), (seed) => {
        const one = variation(made.questions, made.keys, test, seed);
        expect(variation(made.questions, made.keys, test, seed)).toEqual(one);
        const q = one.questions.find((x) => x.id === qid("made"))!;
        expect(JSON.stringify(q)).not.toContain("[[");
        const solved = one.keys[q.id]!.answer!;
        const equation = q.prompt.replace("Solve ", "");
        expect(checkAnswer({ ...q, type: "number" }, { answer: equation }, { text: solved }, false).verdict).toBe(
          "right",
        );
      }),
      { numRuns: 100 },
    );
  });

  it("differs between seeds, and not at all without a test", () => {
    const copies = new Set(
      Array.from({ length: 20 }, (_, seed) => JSON.stringify(variation(made.questions, made.keys, test, seed))),
    );
    expect(copies.size).toBeGreaterThan(10);
    const practice = parseSettings({});
    expect(variation(made.questions, made.keys, practice, 1)).toEqual(
      variation(made.questions, made.keys, practice, 2),
    );
    expect(variation(made.questions, made.keys, practice, 1, [qid("one")]).questions.map((q) => q.id)).not.toContain(
      qid("one"),
    );
  });

  it("writes a negative number readably", () => {
    expect(fill("x + [[b]] - [[b]] = [[b]]", { b: -3 })).toBe("x - 3 + 3 = (-3)");
  });
});
