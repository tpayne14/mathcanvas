/** The words about keeping, deleting, licenses and the access log. Plain and short (docs/design-system.md, section 8). */
import { LOG_ACTIONS, type LogLineBody } from "../../../../shared/accessLog";
import type { LicenseState } from "../../../../shared/license";
import { day } from "../words";

type Action = (typeof LOG_ACTIONS)[number];

export const ACTION_LABELS: Record<Action, string> = {
  open_work: "Opened a student's work",
  open_goals: "Opened a student's goals",
  export: "Downloaded class work",
  export_goals: "Made a goals file or report",
  delete: "Deleted something",
  license_on: "License switched on",
  license_change: "License changed",
  license_end: "License ended",
  account_delete: "An account deleted",
  operator_access: "MathCanvas looked at stored records",
};

const NOUNS: Record<LogLineBody["target"]["kind"], string> = {
  class: "a class",
  student: "a student",
  board: "a board",
  goal: "a goal",
  license: "the license",
  account: "an account",
  organization: "the school",
};

const REASONS: Record<NonNullable<LogLineBody["reason"]>, string> = {
  problem: "to fix a problem that was reported",
  request: "to carry out a request from the school",
  security: "to look into a security problem",
  legal: "because the law requires it",
};

function who({ actor, action }: LogLineBody): string {
  // Licenses are switched by the app's owner, who is MathCanvas to everyone else.
  if (action.startsWith("license_") || actor.kind === "system") return "MathCanvas";
  if (actor.kind === "deleted") return "A deleted account";
  return actor.name ?? "Someone who isn't in this school";
}

const WHAT: Record<Action, (target: string | null, line: LogLineBody) => string> = {
  open_work: (name) => `opened ${name ? `${name}'s` : "a student's"} work`,
  open_goals: (name) => `opened ${name ? `${name}'s` : "a student's"} goals`,
  export: (name) => `downloaded ${name ?? "a class"}`,
  export_goals: (name) => `made a file or report of ${name ? `${name}'s` : "a student's"} goals`,
  delete: (name, { target }) => `deleted ${name ?? NOUNS[target.kind]}`,
  license_on: () => "switched a license on",
  license_change: () => "changed a license",
  license_end: () => "ended a license",
  account_delete: () => "deleted their account",
  operator_access: (name, { target, reason }) =>
    `looked at stored records of ${name ?? NOUNS[target.kind]}${reason ? `, ${REASONS[reason]}` : ""}`,
};

export const logWords = (line: LogLineBody) => `${who(line)} ${WHAT[line.action](line.target.name, line)}.`;

export const logTime = (at: number) =>
  new Date(at).toLocaleString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

export function licenseWords({ live, until }: LicenseState): string {
  if (live) return until ? `The license is live until ${day(until)}.` : "The license is live.";
  return until ? `The license ended on ${day(until)}.` : "There is no license.";
}

export function readOnlyWords(until: string | null, deleteOn: string): string {
  const why = until ? `The license ended on ${day(until)}` : "There is no license";
  return `${why}, so this class is read-only: nothing in it can be changed. It can be read and downloaded until it is deleted on ${day(deleteOn)}.`;
}

export const WARNING = {
  first: "Classes are deleted soon",
  last: "Last week: classes are deleted within days",
} as const;

export const daysLeft = (n: number) => (n === 0 ? "today" : n === 1 ? "1 day from now" : `${n} days from now`);
