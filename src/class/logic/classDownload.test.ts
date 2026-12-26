import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it, vi } from "vitest";
import { ApiFailure } from "./api";
import { fileName, makeClassDownload, type DownloadParts } from "./classDownload";

const students = [
  { id: "s1", name: "Wrenna Okafor" },
  { id: "s2", name: "Wrenna Okafor" },
];

function fake(over: Record<string, unknown> = {}): DownloadParts {
  return {
    api: {
      classList: async () => "Name\r\nWrenna Okafor\r\n",
      students: async () => ({ students }),
      given: async () => ({ given: [] }),
      goals: async () => ({ goals: [] }),
      ...over,
    } as unknown as NonNullable<DownloadParts["api"]>,
    picture: async () => [],
  };
}

const make = (parts: DownloadParts, signal = new AbortController().signal) =>
  makeClassDownload("teacher", { id: "c1", name: "Algebra: One" }, parts, () => {}, signal);

describe("the class's download", () => {
  it("holds the class list and the marks, under a name any computer takes", async () => {
    const { name, zip, missing } = await make(fake());
    expect(name).toBe("Algebra One - MathCanvas.zip");
    const files = unzipSync(zip);
    expect(Object.keys(files)).toEqual(["class-list.csv", "marks.csv"]);
    expect(strFromU8(files["class-list.csv"]!)).toContain("Wrenna Okafor");
    expect(missing).toEqual([]);
  });

  it("says what couldn't be put in, in the file too", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { zip, missing } = await make(
      fake({
        goals: async () => {
          throw new ApiFailure("not_found");
        },
      }),
    );
    expect(missing).toEqual(["Goals of Wrenna Okafor", "Goals of Wrenna Okafor"]);
    expect(strFromU8(unzipSync(zip)["not-included.txt"]!)).toContain("Goals of Wrenna Okafor");
  });

  it("gives nothing when the export is refused, the connection goes, or it is cancelled", async () => {
    const lost = async () => {
      throw new ApiFailure("offline");
    };
    await expect(make(fake({ classList: lost }))).rejects.toThrow();
    await expect(make(fake({ goals: lost }))).rejects.toThrow();
    const stopped = new AbortController();
    stopped.abort();
    await expect(make(fake(), stopped.signal)).rejects.toThrow();
  });

  it("puts together one student's record: theirs alone, logged first, with their supports", async () => {
    const asked: string[] = [];
    const { name, zip, missing } = await makeClassDownload(
      "teacher",
      { id: "c1", name: "Algebra: One" },
      fake({
        studentExported: async (c: string, s: string) => void asked.push(`${c} ${s}`),
        classList: async () => {
          throw new Error("not for one student");
        },
        students: async () => ({ students: [students[0], { id: "s3", name: "Tobiah Marsh" }] }),
        given: async () => ({ given: [{ id: "g1" }] }),
        givenDetail: async () => ({
          id: "g1",
          title: "Lines",
          givenAt: 1,
          students: [{ studentId: "s3", workId: "w3", status: "not_started", mark: {} }],
        }),
        profile: async () => ({ extraTime: 2, hints: true, calculator: false, fewerQuestions: false, version: 1 }),
      }),
      () => {},
      new AbortController().signal,
      { id: "s1" },
    );
    expect(asked).toEqual(["c1 s1"]);
    expect(missing).toEqual([]);
    expect(name).toBe("Wrenna Okafor - Algebra One - MathCanvas.zip");
    const files = unzipSync(zip);
    expect(Object.keys(files)).toEqual(["supports.txt", "marks.csv"]);
    expect(strFromU8(files["supports.txt"]!)).toContain("2 times as long");
    expect(strFromU8(files["marks.csv"]!)).not.toContain("Tobiah");
  });

  it("makes safe file names", () => {
    expect(fileName('a/b\\c: "d"?')).toBe("a b c d");
    expect(fileName("...")).toBe("unnamed");
  });
});
