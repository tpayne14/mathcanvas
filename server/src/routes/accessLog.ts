/**
 * Reading the access log, newest first, a page at a time. A class's: its teacher or co-teacher (the rules' log.see). An
 * organization's: its admin (log.organization), who may not see its classes or students, so it names neither.
 */
import { LOG_PAGE_MAX, type AccessLogBody, type LogLineBody } from "../../../shared/accessLog";
import { DELETED_ACTOR } from "../account";
import { ApiError, json, type Route, type RouteContext } from "../app";
import { requireAccess, requireUser } from "../http";

const PAGE = 50;

interface Row {
  id: string;
  at: number;
  class_id: string | null;
  actor_kind: "staff" | "student" | "system";
  actor_id: string | null;
  action: LogLineBody["action"];
  target_kind: LogLineBody["target"]["kind"];
  /** Null unless the actor is a user still, and belongs or belonged to the organization. */
  actor_name: string | null;
  actor_there: number;
  target_name: string | null;
  reason: LogLineBody["reason"] | null;
}

/** `?limit=` and `?before=`, the `next` of the page before. */
function page(context: RouteContext): { limit: number; at: number | null; id: string | null } {
  const limit = context.url.searchParams.get("limit") ?? String(PAGE);
  if (!/^\d{1,3}$/.test(limit) || Number(limit) < 1 || Number(limit) > LOG_PAGE_MAX) throw new ApiError("bad_request");
  const before = context.url.searchParams.get("before");
  if (before === null) return { limit: Number(limit), at: null, id: null };
  const found = /^(\d{1,15})\.([A-Za-z0-9_-]{1,64})$/.exec(before);
  if (!found) throw new ApiError("bad_request");
  return { limit: Number(limit), at: Number(found[1]), id: found[2]! };
}

/**
 * The lines `where` picks out (its parameters ?1 and ?2), newest first. `named`: give the names of the classes and
 * students they are about.
 */
async function read(context: RouteContext, where: string, values: [string, string], named: boolean) {
  const { limit, at, id } = page(context);
  const target = named
    ? `CASE l.target_kind
         WHEN 'student' THEN (SELECT display_name FROM students s
           WHERE s.id = l.target_id AND s.organization_id = l.organization_id)
         WHEN 'class' THEN (SELECT name FROM classes c
           WHERE c.id = l.target_id AND c.organization_id = l.organization_id)
       END`
    : "NULL";
  const { results } = await context.env.DB.prepare(
    `SELECT l.id, l.at, l.class_id, l.actor_kind, l.actor_id, l.action, l.target_kind, l.reason,
       (SELECT u.name FROM users u JOIN organization_members m ON m.user_id = u.id
         AND m.organization_id = l.organization_id WHERE u.id = l.actor_id) AS actor_name,
       EXISTS (SELECT 1 FROM users u WHERE u.id = l.actor_id) AS actor_there,
       ${target} AS target_name
     FROM access_log l WHERE ${where} AND (?3 IS NULL OR l.at < ?3 OR (l.at = ?3 AND l.id < ?4))
     ORDER BY l.at DESC, l.id DESC LIMIT ?5`,
  )
    .bind(...values, at, id, limit + 1)
    .all<Row>();
  const rows = results.slice(0, limit);
  const last = rows.at(-1);
  return json({
    lines: rows.map((row) => ({
      id: row.id,
      at: row.at,
      actor:
        row.actor_kind === "system"
          ? { kind: "system", name: null }
          : row.actor_id === DELETED_ACTOR || !row.actor_there
            ? { kind: "deleted", name: null }
            : { kind: "staff", name: row.actor_name },
      action: row.action,
      target: { kind: row.target_kind, name: row.target_name },
      classId: row.class_id,
      ...(row.reason && { reason: row.reason }),
    })),
    next: results.length > limit && last ? `${last.at}.${last.id}` : null,
  } satisfies AccessLogBody);
}

export const accessLogRoutes: readonly Route[] = [
  {
    method: "GET",
    path: "/api/classes/:classId/access-log",
    async handler(context) {
      await requireUser(context);
      const classId = context.params.classId!;
      await requireAccess(context, { action: "log.see", classId });
      // The class's own lines, and those about its students' goals, which belong to no class.
      return read(
        context,
        `(l.class_id = ?1 OR (l.class_id IS NULL AND l.target_kind = 'student' AND l.organization_id =
            (SELECT organization_id FROM classes WHERE id = ?2) AND l.target_id IN
            (SELECT student_id FROM enrollments WHERE class_id = ?2 AND removed_at IS NULL)))`,
        [classId, classId],
        true,
      );
    },
  },
  {
    method: "GET",
    path: "/api/organizations/:organizationId/access-log",
    async handler(context) {
      await requireUser(context);
      const organizationId = context.params.organizationId!;
      await requireAccess(context, { action: "log.organization", organizationId });
      return read(
        context,
        "l.organization_id = ?1 AND l.organization_id = ?2",
        [organizationId, organizationId],
        false,
      );
    },
  },
];
