/**
 * What the server answers to sign-in, classes and people, checked as it arrives in the app, by hand like the rest of
 * shared/. The types are those the server's routes use.
 */
import { ApiFormatError, record } from "./api";
import type { InvitationBody, InvitationsBody, MeBody, ProvidersBody } from "./auth";
import type { ClassBody, StaffBody, StudentBody } from "./classes";

function text(value: unknown): string {
  if (typeof value !== "string") throw new ApiFormatError("should be text.");
  return value;
}

function number(value: unknown): number {
  if (!Number.isFinite(value)) throw new ApiFormatError("should be a number.");
  return value as number;
}

function flag(value: unknown): boolean {
  if (typeof value !== "boolean") throw new ApiFormatError("should be a boolean.");
  return value;
}

const maybe = <T>(value: unknown, read: (value: unknown) => T): T | null => (value === null ? null : read(value));

function among<T extends string>(value: unknown, choices: readonly T[]): T {
  const found = choices.find((choice) => choice === value);
  if (found === undefined) throw new ApiFormatError(`should be one of ${choices.join(", ")}.`);
  return found;
}

function list<T>(value: unknown, read: (entry: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new ApiFormatError("should be a list.");
  return value.map(read);
}

export const parseStatus = (value: unknown): { status: "ok" } => ({
  status: among(record(value).status, ["ok"] as const),
});

export function parseProviders(value: unknown): ProvidersBody {
  return {
    providers: list(record(value).providers, (entry) => {
      const item = record(entry);
      return { id: text(item.id), name: text(item.name) };
    }),
  };
}

export function parseMe(value: unknown): MeBody {
  const body = record(value);
  const user = record(body.user);
  return {
    user: { id: text(user.id), name: text(user.name), email: text(user.email), owner: flag(user.owner) },
    organizations: list(body.organizations, (entry) => {
      const item = record(entry);
      return {
        id: text(item.id),
        name: text(item.name),
        kind: among(item.kind, ["school", "individual"] as const),
        admin: flag(item.admin),
      };
    }),
  };
}

export function parseClass(value: unknown): ClassBody {
  const item = record(value);
  return {
    id: text(item.id),
    organizationId: text(item.organizationId),
    name: text(item.name),
    status: among(item.status, ["active", "ended"] as const),
    startsOn: maybe(item.startsOn, text),
    endsOn: maybe(item.endsOn, text),
    deleteOn: text(item.deleteOn),
    role: maybe(item.role, (role) => among(role, ["teacher", "co-teacher", "aide"] as const)),
    version: number(item.version),
  };
}

export const parseClasses = (value: unknown) => ({ classes: list(record(value).classes, parseClass) });

export function parseStudent(value: unknown): StudentBody {
  const item = record(value);
  return { id: text(item.id), name: text(item.name), version: number(item.version) };
}

export const parseStudents = (value: unknown) => ({ students: list(record(value).students, parseStudent) });

/** Names that may be students one already teaches. */
export function parseMatches(value: unknown): { matches: { name: string; students: { id: string }[] }[] } {
  return {
    matches: list(record(value).matches, (entry) => {
      const item = record(entry);
      return { name: text(item.name), students: list(item.students, (s) => ({ id: text(record(s).id) })) };
    }),
  };
}

function person(value: unknown): { userId: string; name: string; email: string } {
  const item = record(value);
  return { userId: text(item.userId), name: text(item.name), email: text(item.email) };
}

export function parseStaffList(value: unknown): { staff: StaffBody[] } {
  return {
    staff: list(record(value).staff, (entry) => ({
      ...person(entry),
      role: among(record(entry).role, ["teacher", "co-teacher", "aide"] as const),
    })),
  };
}

export const parseStaffAdded = (value: unknown) => ({
  userId: text(record(value).userId),
  role: among(record(value).role, ["co-teacher", "aide"] as const),
});

export const parseCaseManagers = (value: unknown) => ({ caseManagers: list(record(value).caseManagers, person) });

export const parseUserId = (value: unknown) => ({ userId: text(record(value).userId) });

export const parseMembers = (value: unknown) => ({
  members: list(record(value).members, (entry) => ({ ...person(entry), admin: flag(record(entry).admin) })),
});

export function parseInvitation(value: unknown): InvitationBody {
  const item = record(value);
  return {
    id: text(item.id),
    email: text(item.email),
    organizationId: maybe(item.organizationId, text),
    admin: flag(item.admin),
    expiresAt: number(item.expiresAt),
  };
}

export const parseInvitations = (value: unknown): InvitationsBody => ({
  invitations: list(record(value).invitations, parseInvitation),
});
