import { describe, expect, it } from "vitest";
import { describeLikeTerms } from "./likeTerms";

describe("describeLikeTerms", () => {
  it("says which terms can be combined", () => {
    expect(describeLikeTerms("3x+5=x+2")).toMatch(/^Like terms: .*3.*x.* and .*x.*; 5 and 2\.$/);
  });
  it("says nothing when no two terms are alike, or for no formula", () => {
    expect(describeLikeTerms("x+y")).toBe("");
    expect(describeLikeTerms("")).toBe("");
  });
});
