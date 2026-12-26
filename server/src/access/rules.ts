/**
 * Who may do what: the table in docs/phase3-plan.md, section 3. This file is the only place that decides it.
 *
 * `decide` is pure: it looks only at what it is given (who asks, what for, and facts loaded from the database by
 * load.ts). Anything it can't match to a row of the table is refused. A refusal carries no reason, and the server
 * answers it exactly as it answers "no such thing" (404 not_found).
 */

export type StaffRole = "teacher" | "co-teacher" | "aide";
export type ClassStatus = "active" | "ended";

export type Actor = { kind: "user"; userId: string } | { kind: "student"; studentId: string };

export type AccessRequest =
  /** See this student in this class's list. */
  | { action: "roster.see"; classId: string; studentId: string }
  /** Change the class, its people or its students. */
  | { action: "class.change"; classId: string }
  /** Change a student's profile and supports. */
  | { action: "profile.change"; studentId: string }
  /** See them (a student reads what applies to their own work another way). */
  | { action: "profile.see"; studentId: string }
  /** Make, give and mark assignments. */
  | { action: "assignments.manage"; classId: string }
  /** See a student's class work. */
  | { action: "work.see"; classId: string; studentId: string }
  /** Write marks or help on a student's board; for a student, do their own work. */
  | { action: "work.write"; classId: string; studentId: string }
  /** Get an answer key that is kept off students' devices. */
  | { action: "answerkey.get"; classId: string }
  /** See a student's goals and reports. */
  | { action: "goals.see"; studentId: string }
  /** Add, change or remove data points of a student's goal. */
  | { action: "goals.add"; studentId: string }
  /** Make, change, end and delete a student's goals, and link questions to them. */
  | { action: "goals.change"; studentId: string }
  /** See the class itself (its name and dates). */
  | { action: "class.see"; classId: string }
  /** Delete the class and everything in it, ended or not. */
  | { action: "class.delete"; classId: string }
  /** Download the class list. */
  | { action: "class.export"; classId: string }
  /** See and take away the class's staff, ended or not. */
  | { action: "people.manage"; classId: string }
  /** Delete a student and everything about them. */
  | { action: "student.delete"; studentId: string }
  /** Add a student one already has to another class. */
  | { action: "student.enroll"; studentId: string }
  /** See and take away a student's case managers. */
  | { action: "caselinks.manage"; studentId: string }
  /** Let students join: the class code, who is waiting, cards for the whole class, when each last joined. */
  | { action: "join.manage"; classId: string }
  /** Make or cancel one student's card or code. */
  | { action: "join.student"; classId: string; studentId: string }
  /** Sign a student out everywhere. */
  | { action: "student.signout"; studentId: string }
  /** Read a board saved online, and its pictures. */
  | { action: "board.see"; boardId: string }
  /** Save to it, rename or delete it. */
  | { action: "board.change"; boardId: string }
  /** Make a board of one's own. */
  | { action: "board.create"; organizationId: string }
  /** Run the class's live screens: watch them, and pause, show, set tools and ask. */
  | { action: "live.run"; classId: string }
  /** Take part in them, for a student themself: watch, say they are stuck, answer. */
  | { action: "live.join"; classId: string; studentId: string }
  /** Make a class. */
  | { action: "class.create"; organizationId: string }
  /** Confirm one's school has approved MathCanvas (an individual teacher). */
  | { action: "approval.confirm"; organizationId: string }
  /** Invite someone to an organization, or (null) to a space of their own; withdraw and list invitations. */
  | { action: "invitations.manage"; organizationId: string | null }
  /** Add and remove teachers. */
  | { action: "teachers.manage"; organizationId: string }
  /** See the organization's license. */
  | { action: "license.manage"; organizationId: string }
  /** Switch licenses on, change and end them; (null) see every organization's. The app's owner alone. */
  | { action: "license.grant"; organizationId: string | null }
  /** Make an ended class open again. */
  | { action: "class.reopen"; classId: string }
  /** Read a class's access log. */
  | { action: "log.see"; classId: string }
  /** Read an organization's access log. */
  | { action: "log.organization"; organizationId: string };

export type Action = AccessRequest["action"];

export interface ClassFacts {
  classId: string;
  organizationId: string;
  status: ClassStatus;
  /** The last day of the class, or null. */
  endsOn: string | null;
  /** The last day the class exists (31 August, ending its school year). */
  deleteOn: string;
  /** The actor's role in this class (users only; null when none, or removed). */
  staffRole: StaffRole | null;
  /** The request's student is in this class now. */
  studentEnrolled: boolean;
  /** Some student in this class now is linked to the actor. */
  caseLinked: boolean;
}

export interface Facts {
  /** 'YYYY-MM-DD', see dates.ts. */
  today: string;
  /**
   * The organization of what is asked about. Null only for an invitation to a space of one's own, and for the list of
   * every organization's license.
   */
  organizationId: string | null;
  organizationKind: "school" | "individual" | null;
  /** The actor has confirmed the current approval wording for this organization. */
  approved: boolean;
  /** The actor is the app's owner (env.OWNER_EMAILS). Loaded only where it can matter. */
  owner: boolean;
  /** The actor's current membership of that organization (users only). */
  membership: { organizationId: string; admin: boolean } | null;
  /** The actor, when a student. */
  self: { studentId: string; organizationId: string } | null;
  /** The student asked about. */
  student: { studentId: string; organizationId: string; caseLinked: boolean } | null;
  /** The board asked about. */
  board: { boardId: string; organizationId: string; ownerId: string } | null;
  /** The class asked about; for a request about a student only, every class they are in now. */
  classes: readonly ClassFacts[];
}

export type Decision =
  /** `needsApproval`: it would be allowed once they confirm their school's approval. */
  | { allowed: false; needsApproval?: true }
  /** `recorded`: who wrote what must be kept (an aide writing on a student's board). */
  | { allowed: true; recorded: boolean };

const DENY: Decision = Object.freeze({ allowed: false });
const ALLOW: Decision = Object.freeze({ allowed: true, recorded: false });
const ALLOW_RECORDED: Decision = Object.freeze({ allowed: true, recorded: true });

const NEEDS_APPROVAL: Decision = Object.freeze({ allowed: false, needsApproval: true });

const when = (allowed: boolean): Decision => (allowed ? ALLOW : DENY);

/** Past its deletion date, a class is treated as already gone. */
const exists = (c: ClassFacts, today: string) => today <= c.deleteOn;
/** An ended class is read-only. */
const open = (c: ClassFacts, today: string) =>
  c.status === "active" && exists(c, today) && (c.endsOn === null || today <= c.endsOn);

const leads = (role: StaffRole | null) => role === "teacher" || role === "co-teacher";
const works = (role: StaffRole | null) => leads(role) || role === "aide";

export function decide(actor: Actor | null, request: AccessRequest, facts: Facts | null): Decision {
  if (!actor || !facts) return DENY;
  const org = facts.organizationId;
  const { today } = facts;

  if (request.action === "invitations.manage") {
    // The app's owner, or the organization's admin.
    return when(
      actor.kind === "user" &&
        request.organizationId === org &&
        (facts.owner || (org !== null && facts.membership?.organizationId === org && facts.membership.admin)),
    );
  }
  if (request.action === "license.grant") {
    return when(actor.kind === "user" && request.organizationId === org && facts.owner);
  }
  if (org === null) return DENY;

  if (request.action === "board.see" || request.action === "board.change") {
    // A teacher's own board: its owner's alone, while they belong to its organization. (A class's board, later, gets
    // its own line here, by the class role.)
    const board = facts.board?.boardId === request.boardId ? facts.board : null;
    return when(
      actor.kind === "user" &&
        board?.organizationId === org &&
        board.ownerId === actor.userId &&
        facts.membership?.organizationId === org,
    );
  }
  if (request.action === "board.create") {
    return when(actor.kind === "user" && request.organizationId === org && facts.membership?.organizationId === org);
  }

  if (request.action === "class.create" || request.action === "approval.confirm") {
    const member =
      actor.kind === "user" && request.organizationId === org && facts.membership?.organizationId === org
        ? facts.membership
        : null;
    if (!member) return DENY;
    const own = facts.organizationKind === "individual";
    if (request.action === "approval.confirm") return when(own && member.admin);
    if (facts.organizationKind === "school") return ALLOW;
    // A space of one's own: its teacher, once they have confirmed their school's approval.
    if (!own || !member.admin) return DENY;
    return facts.approved ? ALLOW : NEEDS_APPROVAL;
  }

  if (
    request.action === "teachers.manage" ||
    request.action === "license.manage" ||
    request.action === "log.organization"
  ) {
    // Only the organization's admin. Nothing here reaches a class or a student.
    return when(
      actor.kind === "user" &&
        request.organizationId === org &&
        facts.membership?.organizationId === org &&
        facts.membership.admin,
    );
  }

  // Whoever asks must belong to the organization of what they ask about.
  if (actor.kind === "user") {
    if (facts.membership?.organizationId !== org) return DENY;
  } else if (facts.self?.studentId !== actor.studentId || facts.self.organizationId !== org) {
    return DENY;
  }

  const classes = facts.classes.filter((c) => c.organizationId === org && exists(c, today));
  const cls = "classId" in request ? classes.find((c) => c.classId === request.classId) : undefined;
  if ("classId" in request && !cls) return DENY;
  const student =
    "studentId" in request && facts.student?.studentId === request.studentId && facts.student.organizationId === org
      ? facts.student
      : null;
  if ("studentId" in request && !student) return DENY;

  const staff = actor.kind === "user";
  const role = (c: ClassFacts) => (staff ? c.staffRole : null);
  const caseManager = staff && student?.caseLinked === true;
  const oneself = actor.kind === "student" && student?.studentId === actor.studentId;
  switch (request.action) {
    case "roster.see":
    case "work.see":
      return when(!!cls?.studentEnrolled && (works(role(cls)) || caseManager || oneself));
    case "work.write": {
      if (!cls?.studentEnrolled || !open(cls, today)) return DENY;
      if (leads(role(cls))) return ALLOW;
      if (role(cls) === "aide") return ALLOW_RECORDED;
      return when(oneself);
    }
    case "live.run":
      return when(!!cls && open(cls, today) && works(role(cls)));
    case "live.join":
      return when(!!cls?.studentEnrolled && open(cls, today) && oneself);
    case "join.student":
      return when(!!cls?.studentEnrolled && open(cls, today) && leads(role(cls)));
    case "join.manage":
    case "class.change":
    case "assignments.manage":
      return when(!!cls && open(cls, today) && leads(role(cls)));
    case "answerkey.get":
      return when(!!cls && works(role(cls)));
    case "profile.change":
      return when(classes.some((c) => c.studentEnrolled && open(c, today) && leads(role(c))));
    case "profile.see":
      return when(caseManager || classes.some((c) => c.studentEnrolled && works(role(c))));
    case "goals.see":
      return when(caseManager || classes.some((c) => c.studentEnrolled && works(role(c))));
    case "class.see":
      return when(!!cls && (works(role(cls)) || (staff && cls.caseLinked)));
    case "class.delete":
    case "class.export":
    case "class.reopen":
    case "log.see":
    case "people.manage":
      return when(!!cls && leads(role(cls)));
    case "student.delete":
      // It takes them out of every class at once, so it needs to be all one's own.
      return when(classes.length > 0 && classes.every((c) => c.studentEnrolled && leads(role(c))));
    case "student.signout":
    case "student.enroll":
    case "caselinks.manage":
      return when(classes.some((c) => c.studentEnrolled && leads(role(c))));
    case "goals.add":
      return when(caseManager || classes.some((c) => c.studentEnrolled && open(c, today) && works(role(c))));
    case "goals.change":
      // Not an aide: they record data, they don't set goals.
      return when(caseManager || classes.some((c) => c.studentEnrolled && open(c, today) && leads(role(c))));
    default:
      return DENY;
  }
}
