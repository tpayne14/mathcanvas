import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLA_VERSION, parseSignatures, unsigned } from "./check-cla";

const FILE = `# a comment
exempt: Owner
exempt: bot[bot]

ana | Ana Example | 2026-12-10 | CLA v${CLA_VERSION}
old | Old Timer | 2026-01-01 | CLA v0.1
bad line
sam | Sam | 10/12/2026 | CLA v${CLA_VERSION}
`;

describe("the CLA check", () => {
  const sigs = parseSignatures(FILE);

  it("reads exemptions and signatures for the current version, ignoring case", () => {
    expect([...sigs.exempt]).toEqual(["owner", "bot[bot]"]);
    expect([...sigs.signed.keys()]).toEqual(["ana"]);
  });

  it("reports lines it can't use, so a typo isn't a silent failure", () => {
    expect(sigs.problems).toHaveLength(3);
    expect(sigs.problems.join("\n")).toMatch(/old signed "CLA v0.1"/);
  });

  it("passes the owner, bots and signers, and lists everyone else once", () => {
    expect(unsigned(["OWNER", "ana", "Ana", "bot[bot]"], sigs)).toEqual([]);
    expect(unsigned(["ana", "old", "old", "newcomer"], sigs)).toEqual(["old", "newcomer"]);
  });

  it("fails a commit that isn't linked to a GitHub account", () => {
    expect(unsigned(["ana", null, null], sigs)).toEqual([null]);
  });

  it("stays in step with CLA.md and the signatures file's own header", () => {
    expect(readFileSync("CLA.md", "utf8")).toContain(`**Version ${CLA_VERSION}**`);
    const real = parseSignatures(readFileSync(".github/cla/signatures.txt", "utf8"));
    expect(real.problems).toEqual([]);
    expect(real.exempt.has("tpayne14")).toBe(true);
  });
});
