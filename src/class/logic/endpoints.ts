/** The server's sign-in, class and people endpoints (server/README.md), typed. */
import type { NewInvitation } from "../../../shared/auth";
import type { ClassDetails } from "../../../shared/classes";
import {
  parseCaseManagers,
  parseClass,
  parseClasses,
  parseInvitation,
  parseInvitations,
  parseMatches,
  parseMe,
  parseMembers,
  parseProviders,
  parseStaffAdded,
  parseStaffList,
  parseStatus,
  parseStudent,
  parseStudents,
  parseUserId,
} from "../../../shared/replies";
import { call, fetchText } from "./api";

const id = encodeURIComponent;

export const api = {
  providers: () => call("GET", "auth/providers", parseProviders),
  me: () => call("GET", "auth/me", parseMe),
  signOut: () => call("POST", "auth/sign-out", parseStatus),
  signOutEverywhere: () => call("POST", "auth/sign-out-everywhere", parseStatus),

  classes: () => call("GET", "classes", parseClasses),
  class: (classId: string) => call("GET", `classes/${id(classId)}`, parseClass),
  createClass: (details: ClassDetails & { organizationId: string }) => call("POST", "classes", parseClass, details),
  changeClass: (classId: string, details: ClassDetails & { version: number }) =>
    call("PATCH", `classes/${id(classId)}`, parseClass, details),
  endClass: (classId: string, version: number) => call("POST", `classes/${id(classId)}/end`, parseClass, { version }),
  deleteClass: (classId: string) => call("DELETE", `classes/${id(classId)}`, parseStatus),
  classList: (classId: string) => fetchText(`classes/${id(classId)}/export`, "text/csv"),
  approve: (organizationId: string, version: string) =>
    call("POST", `organizations/${id(organizationId)}/approval`, parseStatus, { version }),

  students: (classId: string) => call("GET", `classes/${id(classId)}/students`, parseStudents),
  addStudents: (classId: string, students: ({ name: string } | { studentId: string })[]) =>
    call("POST", `classes/${id(classId)}/students`, parseStudents, { students }),
  matches: (classId: string, names: string[]) =>
    call("POST", `classes/${id(classId)}/students/matches`, parseMatches, { names }),
  takeOut: (classId: string, studentId: string) =>
    call("DELETE", `classes/${id(classId)}/students/${id(studentId)}`, parseStatus),
  renameStudent: (studentId: string, name: string, version: number) =>
    call("PATCH", `students/${id(studentId)}`, parseStudent, { name, version }),
  deleteStudent: (studentId: string) => call("DELETE", `students/${id(studentId)}`, parseStatus),

  staff: (classId: string) => call("GET", `classes/${id(classId)}/staff`, parseStaffList),
  addStaff: (classId: string, email: string, role: "co-teacher" | "aide") =>
    call("POST", `classes/${id(classId)}/staff`, parseStaffAdded, { email, role }),
  removeStaff: (classId: string, userId: string) =>
    call("DELETE", `classes/${id(classId)}/staff/${id(userId)}`, parseStatus),
  caseManagers: (studentId: string) => call("GET", `students/${id(studentId)}/case-managers`, parseCaseManagers),
  addCaseManager: (studentId: string, email: string) =>
    call("POST", `students/${id(studentId)}/case-managers`, parseUserId, { email }),
  removeCaseManager: (studentId: string, userId: string) =>
    call("DELETE", `students/${id(studentId)}/case-managers/${id(userId)}`, parseStatus),

  members: (organizationId: string) => call("GET", `organizations/${id(organizationId)}/members`, parseMembers),
  removeMember: (organizationId: string, userId: string) =>
    call("DELETE", `organizations/${id(organizationId)}/members/${id(userId)}`, parseStatus),
  invitations: (organizationId: string | null) =>
    call("GET", organizationId ? `invitations?organization=${id(organizationId)}` : "invitations", parseInvitations),
  invite: (invitation: NewInvitation) => call("POST", "invitations", parseInvitation, invitation),
  withdraw: (invitationId: string) => call("POST", `invitations/${id(invitationId)}/withdraw`, parseStatus),
};
