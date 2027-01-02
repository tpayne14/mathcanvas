import { expect, it, vi } from "vitest";
import type { GivenDetail, GivenSummary } from "../../../../shared/replies";
import { loadRound } from "./round";

const summary = (id: string, title: string, givenAt: number) => ({ id, title, givenAt }) as GivenSummary;
const detail = (...workIds: string[]) =>
  ({ students: workIds.map((workId) => ({ workId, name: `Student ${workId}` })) }) as unknown as GivenDetail;

it("finds the others given the same work, in their order, looking only at work of its title", async () => {
  const givenDetail = vi.fn(async (id: string) => (id === "new" ? detail("x", "y") : detail("a", "b", "c")));
  const source = {
    given: async () => ({
      given: [summary("old", "Lines", 1), summary("other", "Slope", 3), summary("new", "Lines", 2)],
    }),
    givenDetail,
  };
  const round = await loadRound(source, "class", { id: "b", title: "Lines" });
  expect(round?.at).toBe(1);
  expect(round?.all.map((s) => s.workId)).toEqual(["a", "b", "c"]);
  expect(givenDetail.mock.calls.map(([id]) => id)).toEqual(["new", "old"]);
});

it("is nothing for the only student given it, or for work that isn't in the class any more", async () => {
  const source = (only: GivenDetail) => ({
    given: async () => ({ given: [summary("g", "Lines", 1)] }),
    givenDetail: async () => only,
  });
  expect(await loadRound(source(detail("a")), "class", { id: "a", title: "Lines" })).toBeNull();
  expect(await loadRound(source(detail("a", "b")), "class", { id: "gone", title: "Lines" })).toBeNull();
  expect(await loadRound(source(detail("a", "b")), "class", { id: "a", title: "Renamed" })).toBeNull();
});
