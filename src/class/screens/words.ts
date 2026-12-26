/** The class area's words for what the logic reports. Plain and short (docs/design-system.md, section 8). */
import type { SignInRefusal } from "../../../shared/auth";
import type { NameProblem } from "../../../shared/roster";
import type { Failure } from "../logic/api";

export const FAILURES: Record<Failure, string> = {
  offline: "There is no internet connection. Check it and try again.",
  unavailable: "Classes aren't available here.",
  bad_response: "Something went wrong. Try again.",
  bad_request: "That didn't work. Check what you typed and try again.",
  signed_out: "You've been signed out. Sign in again.",
  forbidden: "That isn't allowed from here. Reload the page and try again.",
  not_found: "That isn't here, or you're not allowed to see it.",
  too_large: "That is too long.",
  unsupported_type: "Something went wrong. Reload the page and try again.",
  rate_limited: "Too many tries. Wait a minute, then try again.",
  conflict: "Someone else changed this first. Look at what is there now and try again.",
  approval_needed: "Confirm your school's approval first.",
  last_class: "This is their only class. Delete the student instead.",
  last_teacher: "A class always needs a teacher or co-teacher. Add another first.",
  last_admin: "A school always needs an admin. This is the only one.",
  notice_needed: "Confirm the notice first.",
  limit: "That is more than MathCanvas allows. Remove some first.",
  full: "There is no room left online.",
  locked: "This is locked. The change was not taken.",
  license_ended: "There is no live license, so classes can be read and downloaded but not changed.",
  internal: "Something went wrong on our side. Try again in a moment.",
  demo: "In the demo, this isn't saved.",
};

export const REFUSALS: Record<SignInRefusal, string> = {
  "not-invited": "That address hasn't been invited yet. Ask whoever set up MathCanvas for your school to invite it.",
  "unverified-email":
    "That account's email address isn't verified. Verify it with the sign-in company, then try again.",
  denied: "Signing in was stopped. You can try again.",
  failed: "Signing in didn't finish. Try again.",
};

export const NAME_PROBLEMS: Record<NameProblem | "quote" | "needs-header", string> = {
  "control-character": "has a hidden character. Type the name again",
  empty: "has no name",
  "too-long": "is too long. A name can be up to 80 characters",
  quote: "has a quote mark that is never closed",
  "needs-header": 'has more than two columns. Add a first line with the column names, like "Name"',
};

export const ROLES = { teacher: "Teacher", "co-teacher": "Co-teacher", aide: "Aide" } as const;

/** A date as "June 10, 2027", whatever the device's time zone. */
export const day = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

export const dayOf = (time: number) => day(new Date(time).toISOString().slice(0, 10));
