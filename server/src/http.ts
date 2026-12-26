/** What handlers share: the signed-in actor, and asking the access rules. */
import { NOTICE_VERSION } from "../../shared/join";
import { authorize, type AccessRequest, type Actor } from "./access";
import { ApiError, type RouteContext } from "./app";
import { isTestSite, ownerEmails } from "./env";
import { requireLicense } from "./licenses";
import { approvalVersion } from "../../shared/classes";
import { findSession, sessionToken } from "./sessions";

/** The signed-in teacher or aide. A student's session is answered as a refusal is. */
export async function requireUser({ requireSession }: RouteContext): Promise<string> {
  const { actor } = await requireSession();
  if (actor.kind !== "user") throw new ApiError("not_found");
  return actor.userId;
}

/**
 * Refusals look exactly like "no such thing". Then, for a change to a class or a student, the license (licenses.ts):
 * `reading` says that this time the request changes nothing, whatever its method.
 */
export async function requireAccess(
  context: RouteContext,
  request: AccessRequest,
  { reading = false }: { reading?: boolean } = {},
): Promise<Actor> {
  const { actor } = await context.requireSession();
  // A student who hasn't confirmed what teachers can see reaches nothing.
  if (actor.kind === "student" && !(await studentOf(context))?.noticeConfirmed) {
    context.note("access_refused");
    throw new ApiError("not_found");
  }
  const decision = await authorize(
    context.env.DB,
    actor,
    request,
    context.now,
    ownerEmails(context.env),
    approvalVersion(isTestSite(context.env)),
  );
  if (!decision.allowed) {
    context.note("access_refused");
    throw new ApiError("not_found");
  }
  // Only now, so that "no license" says nothing to someone who may not know the thing is there.
  if (context.needsLicense && !reading) {
    if ("classId" in request) await requireLicense(context.env.DB, { classId: request.classId }, context.now);
    else if ("studentId" in request)
      await requireLicense(context.env.DB, { studentId: request.studentId }, context.now);
  }
  return actor;
}

export interface Student {
  studentId: string;
  organizationId: string;
  sharedDevice: boolean;
  noticeConfirmed: boolean;
}

/** The student signed in on this browser, or null. */
async function studentOf(context: RouteContext): Promise<Student | null> {
  const token = sessionToken(context.request);
  const session = token && (await findSession(context.env.DB, token, context.now));
  if (!session || session.actor.kind !== "student") return null;
  const { studentId } = session.actor;
  const row = await context.env.DB.prepare(
    `SELECT organization_id, EXISTS (SELECT 1 FROM student_notices n WHERE n.student_id = s.id AND n.version = ?2)
       AS confirmed FROM students s WHERE id = ?1`,
  )
    .bind(studentId, NOTICE_VERSION)
    .first<{ organization_id: string; confirmed: number }>();
  return (
    row && {
      studentId,
      organizationId: row.organization_id,
      sharedDevice: session.sharedDevice,
      noticeConfirmed: row.confirmed === 1,
    }
  );
}

/**
 * The signed-in student, for anything a student does, or null. Until they have confirmed what teachers can see, only
 * what says `beforeNotice` works (and signing out). This is the one place that holds that.
 */
export async function signedInStudent(context: RouteContext, { beforeNotice = false } = {}): Promise<Student | null> {
  const student = await studentOf(context);
  if (student && !student.noticeConfirmed && !beforeNotice) throw new ApiError("notice_needed");
  return student;
}

/** For the student's own endpoints: anyone else is answered as a refusal is. */
export async function requireStudent(context: RouteContext, options?: { beforeNotice?: boolean }): Promise<Student> {
  await context.requireSession();
  const student = await signedInStudent(context, options);
  if (!student) throw new ApiError("not_found");
  return student;
}
