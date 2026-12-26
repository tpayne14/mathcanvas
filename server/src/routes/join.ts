/**
 * A student joining (docs/phase3-plan.md, step B4), and the student's own endpoints. A wrong, used, cancelled or
 * expired card or code is answered the same way, as not found.
 */
import {
  CLASS_CODE_LENGTH,
  NOTICE_VERSION,
  normalizeCode,
  parseCardSecret,
  parseClassCode,
  parseNoticeVersion,
  parsePersonalCode,
  PERSONAL_CODE_LENGTH,
} from "../../../shared/join";
import { todayFor } from "../access/dates";
import { limitKey } from "../address";
import { ApiError, errorResponse, json, type Route, type RouteContext } from "../app";
import { requireStudent, signedInStudent } from "../http";
import { newId, newToken } from "../ids";
import { signInStudent } from "../joining";
import { requireLicense } from "../licenses";
import { hashToken } from "../sessions";
import { hasOpenClass } from "../studentAccess";

export const WAITING_COOKIE = "__Host-mathcanvas-waiting";
const REQUEST_LASTS = 30 * 60 * 1000;
const WAITING_MAX = 100;

const waitingCookie = (token: string, maxAge: number) =>
  `${WAITING_COOKIE}=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`;

function waitingToken(request: Request): string | null {
  const found = (request.headers.get("Cookie") ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${WAITING_COOKIE}=`))
    .map((part) => part.slice(WAITING_COOKIE.length + 1));
  return found.length === 1 && /^[A-Za-z0-9_-]{43}$/.test(found[0]!) ? found[0]! : null;
}

/** A whole school may share one address, so the limit is generous. The address is neither stored nor logged by us. */
async function limit({ env, request }: RouteContext): Promise<void> {
  const { success } = await env.JOIN_LIMIT.limit({ key: limitKey(request) });
  if (!success) throw new ApiError("rate_limited");
}

/**
 * Forgets the class code this browser asked with, if it is still waiting for an answer, and says what clears its
 * cookie. Without this, on a shared device a yes could later sign the next person in as whoever walked away.
 */
export async function dropWaiting(db: D1Database, request: Request): Promise<string | null> {
  const token = waitingToken(request);
  if (!token) return null;
  await db
    .prepare("DELETE FROM join_requests WHERE token_hash = ?1")
    .bind(await hashToken(token))
    .run();
  return waitingCookie("", 0);
}

/** Signed in by card or personal code: whatever this browser was waiting for is over. */
async function signedIn(db: D1Database, request: Request, cookie: string): Promise<Response> {
  const response = json({ status: "ok" }, 200, { "Set-Cookie": cookie });
  const cleared = await dropWaiting(db, request);
  if (cleared) response.headers.append("Set-Cookie", cleared);
  return response;
}

export const joinRoutes: readonly Route[] = [
  {
    method: "POST",
    path: "/api/join/card",
    async handler(context) {
      await limit(context);
      const asked = parseCardSecret(context.body);
      const { env, request, now } = context;
      // One statement, whatever is wrong: a card for one's own device is used up as it is read, so it works once
      // even when two arrive together.
      const card = await env.DB.prepare(
        `UPDATE join_cards SET used_at = ?2 WHERE secret_hash = ?1 AND (kind = 'shared' OR used_at IS NULL)
         AND ${hasOpenClass("join_cards.student_id", "?3")} RETURNING student_id, kind`,
      )
        .bind(await hashToken(asked.secret), now, todayFor(now))
        .first<{ student_id: string; kind: "own" | "shared" }>();
      if (!card) return errorResponse("not_found");
      // The card's own record decides first: a shared card never gives more than a shared sign-in, whatever is said.
      const shared = card.kind === "shared" || asked.shared;
      const way = card.kind === "shared" ? "shared-card" : "card";
      const cookie = await signInStudent(env, request, card.student_id, shared, way, now);
      if (cookie) context.note("sign_in_ok");
      return cookie ? signedIn(env.DB, request, cookie) : errorResponse("not_found");
    },
  },
  {
    method: "POST",
    path: "/api/join/code",
    async handler(context) {
      await limit(context);
      const { code, shared } = parsePersonalCode(context.body);
      const { env, request, now } = context;
      // Something that couldn't be a code is looked up all the same.
      const studentId = await env.DB.prepare("SELECT student_id FROM personal_codes WHERE code_hash = ?1")
        .bind(await hashToken(normalizeCode(code, PERSONAL_CODE_LENGTH) ?? ""))
        .first<string>("student_id");
      const cookie = studentId && (await signInStudent(env, request, studentId, shared, "code", now));
      if (cookie) context.note("sign_in_ok");
      return cookie ? signedIn(env.DB, request, cookie) : errorResponse("not_found");
    },
  },
  {
    // A class's code only asks to join. The answer says nothing about the class.
    method: "POST",
    path: "/api/join/class",
    async handler(context) {
      await limit(context);
      const { code, name, shared } = parseClassCode(context.body);
      const { env, request, now } = context;
      // A signed-in student asks as themselves, whatever else is sent.
      const self = await signedInStudent(context);
      if (!self && name === null) throw new ApiError("bad_request");

      const open = await env.DB.prepare(
        `SELECT c.id, c.organization_id FROM class_codes k JOIN classes c ON c.id = k.class_id
         WHERE k.code = ?1 AND k.closes_at > ?2 AND c.status = 'active' AND c.delete_on >= ?3
           AND (c.ends_on IS NULL OR c.ends_on >= ?3)`,
      )
        .bind(normalizeCode(code, CLASS_CODE_LENGTH) ?? "", now, todayFor(now))
        .first<{ id: string; organization_id: string }>();
      // Another school's code is as wrong as any other.
      if (!open || (self && self.organizationId !== open.organization_id)) return errorResponse("not_found");
      // Nobody can be let in: joining changes the class (licenses.ts).
      await requireLicense(env.DB, { classId: open.id }, now);
      if (!(await env.CLASS_JOIN_LIMIT.limit({ key: open.id })).success) throw new ApiError("rate_limited");

      const token = newToken();
      const tokenHash = await hashToken(token);
      const previous = waitingToken(request);
      const [, , added] = await env.DB.batch([
        env.DB.prepare("DELETE FROM join_requests WHERE expires_at <= ?1").bind(now),
        // Asking again replaces what this browser, or this student, asked before.
        env.DB.prepare("DELETE FROM join_requests WHERE token_hash = ?1 OR (student_id = ?2 AND class_id = ?3)").bind(
          previous ? await hashToken(previous) : "",
          self?.studentId ?? null,
          open.id,
        ),
        env.DB.prepare(
          `INSERT INTO join_requests (id, token_hash, class_id, organization_id, name, student_id, shared_device,
             created_at, expires_at)
           SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9
           WHERE (SELECT COUNT(*) FROM join_requests WHERE class_id = ?3 AND status = 'waiting') < ?10`,
        ).bind(
          newId(),
          tokenHash,
          open.id,
          open.organization_id,
          self ? null : name,
          self?.studentId ?? null,
          Number(self ? self.sharedDevice : shared),
          now,
          now + REQUEST_LASTS,
          WAITING_MAX,
        ),
      ]);
      if (added!.meta.changes === 0) throw new ApiError("limit");
      return json({ status: "waiting" }, 201, { "Set-Cookie": waitingCookie(token, REQUEST_LASTS / 1000) });
    },
  },
  {
    // The waiting page asks every few seconds. The token is 256 random bits, so it isn't counted against the limit.
    method: "POST",
    path: "/api/join/waiting",
    async handler(context) {
      const { env, request, now } = context;
      const token = waitingToken(request);
      const tokenHash = token ? await hashToken(token) : "";
      const row = await env.DB.prepare(
        "SELECT status, student_id FROM join_requests WHERE token_hash = ?1 AND expires_at > ?2",
      )
        .bind(tokenHash, now)
        .first<{ status: "waiting" | "admitted" | "refused"; student_id: string | null }>();
      if (!row) return errorResponse("not_found");
      if (row.status === "waiting") return json({ status: "waiting" });
      // A student who asked as themselves must still be signed in as themselves: on a shared device the next person
      // gets nothing.
      if (row.student_id && (await signedInStudent(context))?.studentId !== row.student_id) {
        return errorResponse("not_found");
      }
      // Taken as it is read, so an answer is collected once.
      const taken = await env.DB.prepare(
        `DELETE FROM join_requests WHERE token_hash = ?1 AND status = ?2
         RETURNING admitted_student_id, shared_device`,
      )
        .bind(tokenHash, row.status)
        .first<{ admitted_student_id: string | null; shared_device: number }>();
      if (!taken) return errorResponse("not_found");
      const cleared = waitingCookie("", 0);
      if (row.status === "refused") return json({ status: "refused" }, 200, { "Set-Cookie": cleared });
      const cookie = await signInStudent(
        env,
        request,
        taken.admitted_student_id!,
        taken.shared_device === 1,
        "class-code",
        now,
      );
      if (!cookie) return errorResponse("not_found");
      context.note("sign_in_ok");
      const response = json({ status: "admitted" }, 200, { "Set-Cookie": cleared });
      response.headers.append("Set-Cookie", cookie);
      return response;
    },
  },
  {
    // "Stop waiting": takes this browser's own name off the waiting list.
    method: "POST",
    path: "/api/join/cancel",
    async handler({ env, request }) {
      const cleared = await dropWaiting(env.DB, request);
      return json({ status: "ok" }, 200, cleared ? { "Set-Cookie": cleared } : {});
    },
  },
  {
    method: "GET",
    path: "/api/student/me",
    async handler(context) {
      const student = await requireStudent(context, { beforeNotice: true });
      const name = await context.env.DB.prepare("SELECT display_name FROM students WHERE id = ?1")
        .bind(student.studentId)
        .first<string>("display_name");
      // Their classes' names, once they have confirmed what teachers can see.
      const classes = student.noticeConfirmed
        ? (
            await context.env.DB.prepare(
              `SELECT c.id, c.name FROM enrollments e JOIN classes c ON c.id = e.class_id
               WHERE e.student_id = ?1 AND e.removed_at IS NULL AND c.status = 'active' AND c.delete_on >= ?2
                 AND (c.ends_on IS NULL OR c.ends_on >= ?2) ORDER BY c.name, c.id LIMIT 50`,
            )
              .bind(student.studentId, todayFor(context.now))
              .all<{ id: string; name: string }>()
          ).results
        : [];
      return json({
        student: { id: student.studentId, name },
        classes,
        sharedDevice: student.sharedDevice,
        notice: { needed: !student.noticeConfirmed, version: NOTICE_VERSION },
      });
    },
  },
  {
    method: "POST",
    path: "/api/student/notice",
    async handler(context) {
      const { version } = parseNoticeVersion(context.body);
      const { studentId } = await requireStudent(context, { beforeNotice: true });
      // Confirming words that have since changed counts for nothing.
      if (version !== NOTICE_VERSION) throw new ApiError("conflict");
      await context.env.DB.prepare(
        `INSERT INTO student_notices (student_id, version, confirmed_at) VALUES (?1, ?2, ?3)
         ON CONFLICT (student_id) DO UPDATE SET version = excluded.version, confirmed_at = excluded.confirmed_at
         WHERE student_notices.version <> excluded.version`,
      )
        .bind(studentId, version, context.now)
        .run();
      return json({ status: "ok" });
    },
  },
];
