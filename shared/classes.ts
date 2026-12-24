/** Classes and people, as they cross the network. */
import { ApiFormatError, record, textField } from "./api";
import { checkName, ROSTER_MAX } from "./roster";

/** The wording an individual teacher confirms about their school's approval. Change it when the words change. */
export const APPROVAL_VERSION = "2026-12-draft-1";

/**
 * The statement a test site asks for instead: "I will use only made-up students here". Recorded under a name of its
 * own, so it can never count as a school's approval.
 */
export const TEST_SITE_APPROVAL_VERSION = "test-site-made-up-1";

/** The statement in force: a test site asks for its own, everywhere else asks about the school's approval. */
export const approvalVersion = (testSite: boolean) => (testSite ? TEST_SITE_APPROVAL_VERSION : APPROVAL_VERSION);

export interface ClassBody {
  id: string;
  organizationId: string;
  name: string;
  status: "active" | "ended";
  startsOn: string | null;
  endsOn: string | null;
  /** When the class and everything in it is deleted. */
  deleteOn: string;
  /** The asker's role; null for a case manager. */
  role: "teacher" | "co-teacher" | "aide" | null;
  version: number;
}

export interface StudentBody {
  id: string;
  name: string;
  version: number;
}

export interface StaffBody {
  userId: string;
  name: string;
  email: string;
  role: "teacher" | "co-teacher" | "aide";
}

function id(value: unknown, what: string): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(value))
    throw new ApiFormatError(`${what} is not an id.`);
  return value;
}

function name(value: unknown): string {
  const checked = typeof value === "string" ? checkName(value) : null;
  if (!checked || "problem" in checked) throw new ApiFormatError("name is not a name.");
  return checked.name;
}

/** A calendar date, or null. */
function day(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const real =
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    new Date(`${value}T00:00:00Z`).toJSON()?.startsWith(value);
  if (!real) throw new ApiFormatError("should be a date (YYYY-MM-DD).");
  return value as string;
}

export function parseVersion(value: unknown): number {
  const version = record(value).version;
  if (!Number.isSafeInteger(version) || (version as number) < 1) throw new ApiFormatError("version is missing.");
  return version as number;
}

export interface ClassDetails {
  name: string;
  startsOn: string | null;
  endsOn: string | null;
}

export function parseClassDetails(value: unknown): ClassDetails {
  const body = record(value);
  const details = { name: textField(body, "name", 200), startsOn: day(body.startsOn), endsOn: day(body.endsOn) };
  if (details.startsOn && details.endsOn && details.startsOn > details.endsOn)
    throw new ApiFormatError("endsOn is before startsOn.");
  return details;
}

export function parseNewClass(value: unknown): ClassDetails & { organizationId: string } {
  return { organizationId: id(record(value).organizationId, "organizationId"), ...parseClassDetails(value) };
}

export function parseApproval(value: unknown): { version: string } {
  return { version: textField(record(value), "version", 40) };
}

function list(value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > ROSTER_MAX)
    throw new ApiFormatError(`should be a list of 1 to ${ROSTER_MAX}.`);
  return value;
}

/** Each is a new student's name, or an existing student to add to this class too. */
export function parseStudentsToAdd(value: unknown): ({ name: string } | { studentId: string })[] {
  return list(record(value).students).map((entry) => {
    const item = record(entry);
    return item.studentId === undefined ? { name: name(item.name) } : { studentId: id(item.studentId, "studentId") };
  });
}

export function parseNames(value: unknown): string[] {
  return list(record(value).names).map(name);
}

export function parseStudentRename(value: unknown): { name: string; version: number } {
  return { name: name(record(value).name), version: parseVersion(value) };
}

export function parseEmail(value: unknown): string {
  return textField(record(value), "email", 320).toLowerCase();
}

export function parseStaff(value: unknown): { email: string; role: "co-teacher" | "aide" } {
  const role = record(value).role;
  if (role !== "co-teacher" && role !== "aide") throw new ApiFormatError("role should be co-teacher or aide.");
  return { email: parseEmail(value), role };
}
