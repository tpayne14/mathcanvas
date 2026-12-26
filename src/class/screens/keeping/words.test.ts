import { describe, expect, it } from "vitest";
import { LOG_ACTIONS, LOG_ACTORS, LOG_TARGETS, type LogLineBody } from "../../../../shared/accessLog";
import { ACTION_LABELS, logWords, readOnlyWords } from "./words";

const line = (action: LogLineBody["action"], over: Partial<LogLineBody> = {}): LogLineBody => ({
  id: "l",
  at: 0,
  actor: { kind: "staff", name: "Ms. Priyanka Oyelaran" },
  action,
  target: { kind: "student", name: "Rhys Vantongeren" },
  classId: "c",
  ...over,
});

describe("access log words", () => {
  it("has words for every action, for every actor and target", () => {
    for (const action of LOG_ACTIONS) {
      expect(ACTION_LABELS[action], action).toBeTruthy();
      for (const kind of LOG_ACTORS)
        for (const target of LOG_TARGETS) {
          const words = logWords(line(action, { actor: { kind, name: null }, target: { kind: target, name: null } }));
          expect(words, `${action} ${kind} ${target}`).not.toContain("undefined");
          expect(words.length).toBeGreaterThan(10);
        }
    }
  });

  it("names who did what, a deleted account and MathCanvas", () => {
    expect(logWords(line("open_work"))).toBe("Ms. Priyanka Oyelaran opened Rhys Vantongeren's work.");
    expect(logWords(line("export", { actor: { kind: "deleted", name: null } }))).toBe(
      "A deleted account downloaded Rhys Vantongeren.",
    );
    expect(logWords(line("license_on"))).toBe("MathCanvas switched a license on.");
    const looked = line("operator_access", {
      actor: { kind: "system", name: null },
      target: { kind: "class", name: "Algebra 1" },
      reason: "problem",
    });
    expect(logWords(looked)).toBe(
      "MathCanvas looked at stored records of Algebra 1, to fix a problem that was reported.",
    );
  });

  it("says why a class is read-only and until when it is kept", () => {
    expect(readOnlyWords("2027-06-30", "2027-08-31")).toContain("June 30, 2027");
    expect(readOnlyWords(null, "2027-08-31")).toContain("August 31, 2027");
  });
});
