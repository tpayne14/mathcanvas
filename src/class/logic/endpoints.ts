/** The server's sign-in, class and people endpoints (server/README.md), typed. */
import type { NewInvitation } from "../../../shared/auth";
import type { ClassDetails, StudentToAdd } from "../../../shared/classes";
import { NOTICE_VERSION, type CardKind } from "../../../shared/join";
import { decodeUpdates } from "../../../shared/boards";
import type { Shown, Tools } from "../../../shared/live";
import {
  parseAdminLog,
  parseAdminOrganizations,
  parseAdminStudents,
  parseAdminTeachers,
  parseCaseload,
  parseCaseloadSearch,
  parseFolder,
  parseFolders,
  parseId,
  parseAsked,
  parseAssignment,
  parseAssignments,
  parseGivenDetail,
  parseGivenList,
  parseHistory,
  parseGiveResult,
  parseKeys,
  parseBoard,
  parseBoards,
  parseCard,
  parseCards,
  parseCaseManagers,
  parseClass,
  parseClassCodeMade,
  parseClassCodeOpen,
  parseClasses,
  parseCopied,
  parseShareToken,
  parseInvitation,
  parseInvitations,
  parseJoins,
  parseMatches,
  parseMe,
  parseMembers,
  parsePersonalCodeMade,
  parseProviders,
  parseAccessLog,
  parseAllLicenses,
  parseLicense,
  parseOrganizationLicenses,
  parseStaffAdded,
  parseStaffList,
  parseSchoolClasses,
  parseStaffAssigned,
  parseStatus,
  parseStudent,
  parseStudentMe,
  parseShownAnswers,
  parseStudentWork,
  parseStudentWorkList,
  parseStaffWork,
  parseSupports,
  parseStudents,
  parseUserId,
  parseWaiting,
  parseWaitingAnswer,
} from "../../../shared/replies";
import type { Answer, Keys, Question, Settings } from "../../../shared/questions";
import {
  parseProfile,
  type GivenChange,
  type LeaveOut,
  type NewEntry,
  type NewMark,
  type ProfileBody,
} from "../../../shared/work";
import {
  parseGoal,
  parseGoals,
  parsePoint,
  type GoalBody,
  type LinksWrite,
  type PointWrite,
} from "../../../shared/goals";
import { call, fetchBytes, fetchText } from "./api";
import type { NewLicense } from "../../../shared/license";

const id = encodeURIComponent;

export interface AssignmentWrite {
  title: string;
  settings: Settings;
  questions: Question[];
  keys: Keys;
}

export const api = {
  providers: () => call("GET", "auth/providers", parseProviders),
  me: () => call("GET", "auth/me", parseMe),
  signOut: () => call("POST", "auth/sign-out", parseStatus),
  signOutEverywhere: () => call("POST", "auth/sign-out-everywhere", parseStatus),
  /** One's own account and what is only theirs (logic/session.ts deleteAccount clears the device too). */
  deleteAccount: () => call("DELETE", "me", parseStatus),

  // Licenses: an organization's admin reads theirs; the rest is the app's owner's.
  licenses: (organizationId: string) =>
    call("GET", `organizations/${id(organizationId)}/licenses`, parseOrganizationLicenses),
  allLicenses: () => call("GET", "licenses", parseAllLicenses),
  addLicense: (organizationId: string, license: NewLicense) =>
    call("POST", `organizations/${id(organizationId)}/licenses`, parseLicense, license),
  changeLicense: (organizationId: string, licenseId: string, license: NewLicense) =>
    call("PATCH", `organizations/${id(organizationId)}/licenses/${id(licenseId)}`, parseLicense, license),
  endLicense: (organizationId: string, licenseId: string) =>
    call("POST", `organizations/${id(organizationId)}/licenses/${id(licenseId)}/end`, parseLicense),

  // The access log, newest first; `before` is the last page's `next`.
  classAccessLog: (classId: string, before?: string) =>
    call("GET", `classes/${id(classId)}/access-log${before ? `?before=${id(before)}` : ""}`, parseAccessLog),
  organizationAccessLog: (organizationId: string, before?: string) =>
    call(
      "GET",
      `organizations/${id(organizationId)}/access-log${before ? `?before=${id(before)}` : ""}`,
      parseAccessLog,
    ),

  classes: () => call("GET", "classes", parseClasses),
  class: (classId: string) => call("GET", `classes/${id(classId)}`, parseClass),
  createClass: (details: ClassDetails & { organizationId?: string; confirmAdult?: boolean }) =>
    call("POST", "classes", parseClass, details),
  moveClass: (classId: string, organizationId: string) =>
    call("POST", `classes/${id(classId)}/move`, parseClass, { organizationId }),
  changeClass: (classId: string, details: ClassDetails & { version: number }) =>
    call("PATCH", `classes/${id(classId)}`, parseClass, details),
  endClass: (classId: string, version: number) => call("POST", `classes/${id(classId)}/end`, parseClass, { version }),
  reopenClass: (classId: string, version: number) =>
    call("POST", `classes/${id(classId)}/reopen`, parseClass, { version }),
  deleteClass: (classId: string) => call("DELETE", `classes/${id(classId)}`, parseStatus),
  classList: (classId: string) => fetchText(`classes/${id(classId)}/export`, "text/csv"),
  /** Writes one student's record download to the access log; asked before anything is put together. */
  studentExported: (classId: string, studentId: string) =>
    call("GET", `classes/${id(classId)}/students/${id(studentId)}/export`, parseStatus),
  approve: (organizationId: string, version: string) =>
    call("POST", `organizations/${id(organizationId)}/approval`, parseStatus, { version }),

  students: (classId: string) => call("GET", `classes/${id(classId)}/students`, parseStudents),
  addStudents: (classId: string, students: StudentToAdd[]) =>
    call("POST", `classes/${id(classId)}/students`, parseStudents, { students }),
  matches: (classId: string, names: string[]) =>
    call("POST", `classes/${id(classId)}/students/matches`, parseMatches, { names }),
  unlinkStudent: (studentId: string) => call("DELETE", `students/${id(studentId)}/link`, parseStatus),
  takeOut: (classId: string, studentId: string) =>
    call("DELETE", `classes/${id(classId)}/students/${id(studentId)}`, parseStatus),
  renameStudent: (studentId: string, name: string, version: number) =>
    call("PATCH", `students/${id(studentId)}`, parseStudent, { name, version }),
  deleteStudent: (studentId: string) => call("DELETE", `students/${id(studentId)}`, parseStatus),

  staff: (classId: string) => call("GET", `classes/${id(classId)}/staff`, parseStaffList),
  addStaff: (classId: string, email: string, role: "co-teacher") =>
    call("POST", `classes/${id(classId)}/staff`, parseStaffAdded, { email, role }),
  removeStaff: (classId: string, userId: string) =>
    call("DELETE", `classes/${id(classId)}/staff/${id(userId)}`, parseStatus),
  // A school's admin: the school's classes by name with their staff, and changing who that is.
  schoolClasses: (organizationId: string) =>
    call("GET", `organizations/${id(organizationId)}/classes`, parseSchoolClasses),
  assignStaff: (classId: string, userId: string, role: "teacher" | "co-teacher") =>
    call("POST", `classes/${id(classId)}/school-staff`, parseStaffAssigned, { userId, role }),
  unassignStaff: (classId: string, userId: string) =>
    call("DELETE", `classes/${id(classId)}/school-staff/${id(userId)}`, parseStatus),
  caseManagers: (studentId: string) => call("GET", `students/${id(studentId)}/case-managers`, parseCaseManagers),
  addCaseManager: (studentId: string, email: string) =>
    call("POST", `students/${id(studentId)}/case-managers`, parseUserId, { email }),
  removeCaseManager: (studentId: string, userId: string) =>
    call("DELETE", `students/${id(studentId)}/case-managers/${id(userId)}`, parseStatus),

  // Case managers' caseloads.
  caseload: () => call("GET", "caseload", parseCaseload),
  findStudents: (q: string) => call("GET", `caseload/students?q=${id(q)}`, parseCaseloadSearch),
  askForStudent: (studentId: string) => call("POST", "caseload/requests", parseId, { studentId }),
  approveRequest: (requestId: string) => call("POST", `caseload/requests/${id(requestId)}/approve`, parseStatus),
  declineRequest: (requestId: string) => call("POST", `caseload/requests/${id(requestId)}/decline`, parseStatus),
  dropStudent: (studentId: string, userId: string) =>
    call("DELETE", `caseload/${id(studentId)}/${id(userId)}`, parseStatus),

  // What admins see of their school or district.
  adminOrganizations: () => call("GET", "admin/organizations", parseAdminOrganizations),
  adminStudents: (organizationId: string, q: string, after?: string) =>
    call(
      "GET",
      `organizations/${id(organizationId)}/students?q=${id(q)}${after ? `&after=${id(after)}` : ""}`,
      parseAdminStudents,
    ),
  adminTeachers: (organizationId: string) =>
    call("GET", `organizations/${id(organizationId)}/teachers`, parseAdminTeachers),
  adminLog: (organizationId: string, before?: string) =>
    call(
      "GET",
      `admin/access-log?organization=${id(organizationId)}${before ? `&before=${id(before)}` : ""}`,
      parseAdminLog,
    ),

  // Folders of one's own boards.
  folders: (as: string) => call("GET", `folders?as=${id(as)}`, parseFolders),
  makeFolder: (as: string, organizationId: string, parentId: string | null, name: string) =>
    call("POST", `folders?as=${id(as)}`, parseFolder, { organizationId, parentId, name }),
  changeFolder: (as: string, folderId: string, change: { name?: string; parentId?: string | null; version: number }) =>
    call("PATCH", `folders/${id(folderId)}?as=${id(as)}`, parseFolder, change),
  deleteFolder: (as: string, folderId: string) => call("DELETE", `folders/${id(folderId)}?as=${id(as)}`, parseStatus),
  moveBoard: (as: string, boardId: string, folderId: string | null) =>
    call("PUT", `boards/${id(boardId)}/folder?as=${id(as)}`, parseBoard, { folderId }),

  // The owner's districts.
  makeDistrict: (name: string) => call("POST", "licenses/districts", parseId, { name }),
  setDistrict: (organizationId: string, districtId: string | null) =>
    call("PUT", `organizations/${id(organizationId)}/district`, parseStatus, { districtId }),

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

  // A teacher's assignments, and what was given. Each request says whose it is, as with boards.
  assignments: (as: string) => call("GET", `assignments?as=${id(as)}`, parseAssignments),
  assignment: (as: string, assignmentId: string) =>
    call("GET", `assignments/${id(assignmentId)}?as=${id(as)}`, parseAssignment),
  assignmentKeys: (as: string, assignmentId: string, questions: readonly Question[]) =>
    call("GET", `assignments/${id(assignmentId)}/key?as=${id(as)}`, (v) => parseKeys(questions, v)),
  createAssignment: (as: string, body: AssignmentWrite & { organizationId: string }) =>
    call("POST", `assignments?as=${id(as)}`, parseAssignment, body),
  saveAssignment: (as: string, assignmentId: string, body: AssignmentWrite & { version: number }) =>
    call("PATCH", `assignments/${id(assignmentId)}?as=${id(as)}`, parseAssignment, body),
  deleteAssignment: (as: string, assignmentId: string, withGiven: boolean) =>
    call("DELETE", `assignments/${id(assignmentId)}?as=${id(as)}`, parseStatus, { withGiven }),
  // Share links. The token goes in a body, never in an address.
  share: (as: string, assignmentId: string) =>
    call("POST", `assignments/${id(assignmentId)}/share?as=${id(as)}`, parseShareToken),
  stopSharing: (as: string, assignmentId: string) =>
    call("DELETE", `assignments/${id(assignmentId)}/share?as=${id(as)}`, parseStatus),
  copyShared: (as: string, token: string, organizationId: string) =>
    call("POST", `shared/copy?as=${id(as)}`, parseCopied, { token, organizationId }),
  give: (
    as: string,
    assignmentId: string,
    body: { classId: string; studentIds?: string[]; leaveOut: LeaveOut; due: number | null },
  ) => call("POST", `assignments/${id(assignmentId)}/give?as=${id(as)}`, parseGiveResult, body),
  given: (classId: string, quiet?: boolean) =>
    call("GET", `classes/${id(classId)}/given`, parseGivenList, undefined, { quiet }),
  givenDetail: (givenId: string, quiet?: boolean) =>
    call("GET", `given/${id(givenId)}`, parseGivenDetail, undefined, { quiet }),
  givenKeys: (givenId: string, questions: readonly Question[]) =>
    call("GET", `given/${id(givenId)}/key`, (v) => parseKeys(questions, v)),
  changeGiven: (as: string, givenId: string, change: GivenChange) =>
    call("PATCH", `given/${id(givenId)}?as=${id(as)}`, parseStatus, change),
  correctGiven: (as: string, givenId: string, questions: Question[], keys: Keys) =>
    call("POST", `given/${id(givenId)}/correct?as=${id(as)}`, parseStatus, { questions, keys }),
  addToGiven: (as: string, givenId: string, studentIds: string[], leaveOut: LeaveOut) =>
    call("POST", `given/${id(givenId)}/students?as=${id(as)}`, parseStatus, { studentIds, leaveOut }),
  takeBack: (as: string, givenId: string) => call("DELETE", `given/${id(givenId)}?as=${id(as)}`, parseStatus),
  // One student's work, for the teacher: what the computer made of it, and the teacher's marks.
  staffWork: (as: string, workId: string, quiet?: boolean) =>
    call("GET", `work/${id(workId)}?as=${id(as)}`, parseStaffWork, undefined, { quiet }),
  /** Every change kept on a student's board (or the teacher's marks) after number `after`, a page at a time. */
  workHistory: (as: string, workId: string, layer: "work" | "marks" | "help", after = 0) =>
    call("GET", `work/${id(workId)}/history?as=${id(as)}&layer=${layer}&after=${after}`, parseHistory),
  // Quiet: with marks typed and not saved, the marking page stays up and says they are signed out.
  saveMarks: (as: string, workId: string, marks: NewMark[]) =>
    call("PUT", `work/${id(workId)}/marks?as=${id(as)}`, parseStatus, { marks }, { quiet: true }),
  sendBack: (as: string, workId: string) => call("POST", `work/${id(workId)}/return?as=${id(as)}`, parseStatus),
  acceptLate: (as: string, workId: string, accept: boolean) =>
    call("POST", `work/${id(workId)}/accept-late?as=${id(as)}`, parseStatus, { accept }),
  profile: (studentId: string) => call("GET", `students/${id(studentId)}/profile`, parseProfile),
  saveProfile: (as: string, studentId: string, profile: ProfileBody) =>
    call("PUT", `students/${id(studentId)}/profile?as=${id(as)}`, parseProfile, profile),

  // A student.
  joinWithCard: (secret: string, shared: boolean) => call("POST", "join/card", parseStatus, { secret, shared }),
  joinWithCode: (code: string, shared: boolean) => call("POST", "join/code", parseStatus, { code, shared }),
  askToJoin: (code: string, shared: boolean, name?: string) =>
    call("POST", "join/class", parseAsked, { code, shared, ...(name !== undefined && { name }) }),
  waitingAnswer: () => call("POST", "join/waiting", parseWaitingAnswer),
  stopWaiting: () => call("POST", "join/cancel", parseStatus),
  studentMe: () => call("GET", "student/me", parseStudentMe),
  confirmNotice: () => call("POST", "student/notice", parseStatus, { version: NOTICE_VERSION }),
  // A student's own work. Each request says whose it is (`as`): the server refuses another sign-in's as signed_out.
  studentWork: (as: string) => call("GET", `student/work?as=${id(as)}`, parseStudentWorkList),
  work: (as: string, workId: string) => call("GET", `work/${id(workId)}?as=${id(as)}`, parseStudentWork),
  /** The first call starts a test's clock; later ones only read. */
  openWork: (as: string, workId: string) => call("POST", `work/${id(workId)}/open?as=${id(as)}`, parseStudentWork),
  sendAnswers: (as: string, workId: string, entries: NewEntry[], sentAt: number) =>
    call("POST", `work/${id(workId)}/answers?as=${id(as)}`, parseStudentWork, { entries, sentAt }),
  handIn: (
    as: string,
    workId: string,
    body: { id: string; round: number; deviceAt: number; sentAt: number; answers: NewEntry[] },
  ) => call("POST", `work/${id(workId)}/hand-in?as=${id(as)}`, parseStudentWork, body),
  studentSupports: (as: string) => call("GET", `student/supports?as=${id(as)}`, parseSupports),

  // A student's goals (logic/goals), for staff and a linked case manager only.
  goals: (as: string, studentId: string, from?: number, to?: number) =>
    call(
      "GET",
      `students/${id(studentId)}/goals?as=${id(as)}` +
        (from === undefined ? "" : `&from=${from}`) +
        (to === undefined ? "" : `&to=${to}`),
      parseGoals,
    ),
  makeGoal: (as: string, studentId: string, body: GoalBody) =>
    call("POST", `students/${id(studentId)}/goals?as=${id(as)}`, parseGoal, { body }),
  changeGoal: (as: string, studentId: string, goalId: string, body: GoalBody, version: number) =>
    call("PATCH", `students/${id(studentId)}/goals/${id(goalId)}?as=${id(as)}`, parseGoal, { body, version }),
  endGoal: (as: string, studentId: string, goalId: string, version: number) =>
    call("POST", `students/${id(studentId)}/goals/${id(goalId)}/end?as=${id(as)}`, parseGoal, { version }),
  deleteGoal: (as: string, studentId: string, goalId: string) =>
    call("DELETE", `students/${id(studentId)}/goals/${id(goalId)}?as=${id(as)}`, parseStatus),
  addPoint: (as: string, studentId: string, goalId: string, point: PointWrite) =>
    call("POST", `students/${id(studentId)}/goals/${id(goalId)}/points?as=${id(as)}`, parsePoint, point),
  changePoint: (as: string, studentId: string, goalId: string, pointId: string, point: PointWrite) =>
    call(
      "PATCH",
      `students/${id(studentId)}/goals/${id(goalId)}/points/${id(pointId)}?as=${id(as)}`,
      parsePoint,
      point,
    ),
  removePoint: (as: string, studentId: string, goalId: string, pointId: string) =>
    call("DELETE", `students/${id(studentId)}/goals/${id(goalId)}/points/${id(pointId)}?as=${id(as)}`, parseStatus),
  linkQuestions: (as: string, studentId: string, goalId: string, links: LinksWrite) =>
    call("POST", `students/${id(studentId)}/goals/${id(goalId)}/links?as=${id(as)}`, parseStatus, links),
  unlinkQuestions: (as: string, studentId: string, goalId: string, links: LinksWrite) =>
    call("DELETE", `students/${id(studentId)}/goals/${id(goalId)}/links?as=${id(as)}`, parseStatus, links),
  /** Said when a report or a file of goals is made, for the access log. */
  goalsExported: (as: string, studentId: string) =>
    call("POST", `students/${id(studentId)}/goal-exports?as=${id(as)}`, parseStatus),

  // The class's live screens (logic/live). The teacher's and co-teachers' changes:
  livePause: (as: string, classId: string, paused: boolean, words: string) =>
    call("POST", `classes/${id(classId)}/live/pause?as=${id(as)}`, parseStatus, { paused, words }),
  liveTools: (as: string, classId: string, tools: Tools) =>
    call("POST", `classes/${id(classId)}/live/tools?as=${id(as)}`, parseStatus, tools),
  liveShow: (as: string, classId: string, shown: Shown | null) =>
    call("POST", `classes/${id(classId)}/live/show?as=${id(as)}`, parseStatus, { shown }),
  /** Shows or hides the teacher's help on the work shown since then. */
  liveShowHelp: (as: string, classId: string, since: number, help: boolean) =>
    call("POST", `classes/${id(classId)}/live/show-help?as=${id(as)}`, parseStatus, { since, help }),
  liveQuestion: (as: string, classId: string, question: Question | null) =>
    call("POST", `classes/${id(classId)}/live/question?as=${id(as)}`, parseStatus, { question }),
  liveClearStuck: (as: string, classId: string, studentId: string) =>
    call("POST", `classes/${id(classId)}/live/clear-stuck?as=${id(as)}`, parseStatus, { studentId }),
  // A student's, for themself.
  liveStuck: (as: string, classId: string, stuck: boolean) =>
    call("POST", `classes/${id(classId)}/live/stuck?as=${id(as)}`, parseStatus, { stuck }),
  liveAnswer: (as: string, classId: string, asked: number, answer: Answer) =>
    call("POST", `classes/${id(classId)}/live/answer?as=${id(as)}`, parseStatus, { asked, answer }),
  /** What is shown to the class, for anyone in it. */
  shownUpdates: async (as: string, classId: string, after: number) =>
    decodeUpdates(await fetchBytes(`classes/${id(classId)}/shown/updates?after=${after}&as=${id(as)}`)),
  /** The teacher's help on the work that is shown, while the teacher has it showing. */
  shownHelp: async (as: string, classId: string) =>
    decodeUpdates(await fetchBytes(`classes/${id(classId)}/shown/help?as=${id(as)}`)),
  /** The questions and answers of the student's work that is shown. */
  shownAnswers: (as: string, classId: string) =>
    call("GET", `classes/${id(classId)}/shown/answers?as=${id(as)}`, parseShownAnswers),
};
