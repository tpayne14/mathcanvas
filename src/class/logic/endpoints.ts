/** The server's sign-in, class and people endpoints (server/README.md), typed. */
import type { NewInvitation } from "../../../shared/auth";
import type { ClassDetails } from "../../../shared/classes";
import { NOTICE_VERSION, type CardKind } from "../../../shared/join";
import {
  parseAsked,
  parseBoard,
  parseBoards,
  parseCard,
  parseCards,
  parseCaseManagers,
  parseClass,
  parseClassCodeMade,
  parseClassCodeOpen,
  parseClasses,
  parseInvitation,
  parseInvitations,
  parseJoins,
  parseMatches,
  parseMe,
  parseMembers,
  parsePersonalCodeMade,
  parseProviders,
  parseStaffAdded,
  parseStaffList,
  parseStatus,
  parseStudent,
  parseStudentMe,
  parseStudents,
  parseUserId,
  parseWaiting,
  parseWaitingAnswer,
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

  // A teacher, so students can join.
  makeCard: (classId: string, studentId: string, kind: CardKind) =>
    call("POST", `classes/${id(classId)}/students/${id(studentId)}/card`, parseCard, { kind }),
  cancelCard: (classId: string, studentId: string, kind: CardKind) =>
    call("DELETE", `classes/${id(classId)}/students/${id(studentId)}/card/${kind}`, parseStatus),
  classCards: (classId: string, kind: CardKind) => call("POST", `classes/${id(classId)}/cards`, parseCards, { kind }),
  makeCode: (classId: string, studentId: string) =>
    call("POST", `classes/${id(classId)}/students/${id(studentId)}/code`, parsePersonalCodeMade),
  cancelCode: (classId: string, studentId: string) =>
    call("DELETE", `classes/${id(classId)}/students/${id(studentId)}/code`, parseStatus),
  signOutStudent: (studentId: string) => call("POST", `students/${id(studentId)}/sign-out`, parseStatus),
  classCode: (classId: string) => call("GET", `classes/${id(classId)}/code`, parseClassCodeOpen),
  openClassCode: (classId: string) => call("POST", `classes/${id(classId)}/code`, parseClassCodeMade),
  closeClassCode: (classId: string) => call("DELETE", `classes/${id(classId)}/code`, parseStatus),
  waiting: (classId: string) => call("GET", `classes/${id(classId)}/waiting`, parseWaiting),
  answer: (classId: string, requestId: string, admit: boolean, studentId?: string) =>
    call("POST", `classes/${id(classId)}/waiting/${id(requestId)}`, parseStatus, {
      admit,
      ...(studentId && { studentId }),
    }),
  joins: (classId: string) => call("GET", `classes/${id(classId)}/joins`, parseJoins),

  // A teacher's own boards. Each request says whose it is (`as`), so another sign-in in this browser gets nothing.
  boards: (as: string) => call("GET", `boards?as=${id(as)}`, parseBoards),
  createBoard: (as: string, organizationId: string, name: string) =>
    call("POST", `boards?as=${id(as)}`, parseBoard, { organizationId, name }),
  renameBoard: (as: string, boardId: string, name: string, version: number) =>
    call("PATCH", `boards/${id(boardId)}?as=${id(as)}`, parseBoard, { name, version }),
  deleteBoard: (as: string, boardId: string) => call("DELETE", `boards/${id(boardId)}?as=${id(as)}`, parseStatus),

  // A student.
  joinWithCard: (secret: string, shared: boolean) => call("POST", "join/card", parseStatus, { secret, shared }),
  joinWithCode: (code: string, shared: boolean) => call("POST", "join/code", parseStatus, { code, shared }),
  askToJoin: (code: string, shared: boolean, name?: string) =>
    call("POST", "join/class", parseAsked, { code, shared, ...(name !== undefined && { name }) }),
  waitingAnswer: () => call("POST", "join/waiting", parseWaitingAnswer),
  stopWaiting: () => call("POST", "join/cancel", parseStatus),
  studentMe: () => call("GET", "student/me", parseStudentMe),
  confirmNotice: () => call("POST", "student/notice", parseStatus, { version: NOTICE_VERSION }),
};
