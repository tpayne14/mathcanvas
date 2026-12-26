/** What a teacher does so students can join (docs/phase3-plan.md, step B4). Secrets are returned only when made. */
import {
  CLASS_CODE_LENGTH,
  CODE_ALPHABET,
  parseAnswer,
  parseCardKind,
  PERSONAL_CODE_LENGTH,
} from "../../../shared/join";
import { ROSTER_MAX } from "../../../shared/roster";
import { ApiError, json, type Route } from "../app";
import { requireAccess, requireUser } from "../http";
import { newId, newToken, randomCode } from "../ids";
import { disconnectEverywhere } from "../liveRooms";
import { hashToken, revokeAllSessions } from "../sessions";

const CLASS_CODE_LASTS = 8 * 60 * 60 * 1000;
/** How long the waiting page has to collect a yes. */
const COLLECT_WITHIN = 10 * 60 * 1000;

/** A new card replaces the student's older one of that kind. ?1 is a JSON list of {student, hash}. */
const SAVE_CARDS = `INSERT INTO join_cards (student_id, kind, secret_hash, created_at, used_at)
  SELECT json_extract(value, '$.student'), ?2, json_extract(value, '$.hash'), ?3, NULL FROM json_each(?1) WHERE true
  ON CONFLICT (student_id, kind) DO UPDATE SET secret_hash = excluded.secret_hash, created_at = excluded.created_at,
    used_at = NULL`;

export const cardRoutes: readonly Route[] = [
  {
    method: "POST",
    path: "/api/classes/:classId/students/:studentId/card",
    async handler(context) {
      await requireUser(context);
      const kind = parseCardKind(context.body);
      const { classId, studentId } = context.params as { classId: string; studentId: string };
      await requireAccess(context, { action: "join.student", classId, studentId });
      const secret = newToken();
      await context.env.DB.prepare(SAVE_CARDS)
        .bind(JSON.stringify([{ student: studentId, hash: await hashToken(secret) }]), kind, context.now)
        .run();
      return json({ studentId, kind, secret }, 201);
    },
  },
  {
    method: "DELETE",
    path: "/api/classes/:classId/students/:studentId/card/:kind",
    async handler(context) {
      await requireUser(context);
      const { classId, studentId, kind } = context.params as { classId: string; studentId: string; kind: string };
      await requireAccess(context, { action: "join.student", classId, studentId });
      await context.env.DB.prepare("DELETE FROM join_cards WHERE student_id = ?1 AND kind = ?2")
        .bind(studentId, kind)
        .run();
      return json({ status: "ok" });
    },
  },
  {
    // A card for everyone in the class, to print in one go.
    method: "POST",
    path: "/api/classes/:classId/cards",
    async handler(context) {
      await requireUser(context);
      const kind = parseCardKind(context.body);
      const classId = context.params.classId!;
      await requireAccess(context, { action: "join.manage", classId });
      const { env, now } = context;
      const { results } = await env.DB.prepare(
        `SELECT s.id, s.display_name AS name FROM enrollments e JOIN students s ON s.id = e.student_id
         WHERE e.class_id = ?1 AND e.removed_at IS NULL ORDER BY s.display_name COLLATE NOCASE, s.id LIMIT ?2`,
      )
        .bind(classId, ROSTER_MAX)
        .all<{ id: string; name: string }>();
      const cards = results.map((s) => ({ studentId: s.id, name: s.name, secret: newToken() }));
      const hashed = await Promise.all(
        cards.map(async (c) => ({ student: c.studentId, hash: await hashToken(c.secret) })),
      );
      await env.DB.prepare(SAVE_CARDS).bind(JSON.stringify(hashed), kind, now).run();
      return json({ kind, cards }, 201);
    },
  },
  {
    method: "POST",
    path: "/api/classes/:classId/students/:studentId/code",
    async handler(context) {
      await requireUser(context);
      const { classId, studentId } = context.params as { classId: string; studentId: string };
      await requireAccess(context, { action: "join.student", classId, studentId });
      const code = randomCode(CODE_ALPHABET, PERSONAL_CODE_LENGTH);
      await context.env.DB.prepare(
        `INSERT INTO personal_codes (student_id, code_hash, created_at) VALUES (?1, ?2, ?3)
         ON CONFLICT (student_id) DO UPDATE SET code_hash = excluded.code_hash, created_at = excluded.created_at`,
      )
        .bind(studentId, await hashToken(code), context.now)
        .run();
      return json({ studentId, code }, 201);
    },
  },
  {
    method: "DELETE",
    path: "/api/classes/:classId/students/:studentId/code",
    async handler(context) {
      await requireUser(context);
      const { classId, studentId } = context.params as { classId: string; studentId: string };
      await requireAccess(context, { action: "join.student", classId, studentId });
      await context.env.DB.prepare("DELETE FROM personal_codes WHERE student_id = ?1").bind(studentId).run();
      return json({ status: "ok" });
    },
  },
  {
    method: "POST",
    path: "/api/students/:studentId/sign-out",
    worksUnlicensed: true,
    async handler(context) {
      await requireUser(context);
      const studentId = context.params.studentId!;
      await requireAccess(context, { action: "student.signout", studentId });
      // A yes not yet collected would sign them straight back in.
      await context.env.DB.prepare("DELETE FROM join_requests WHERE admitted_student_id = ?1").bind(studentId).run();
      await revokeAllSessions(context.env.DB, { kind: "student", studentId });
      await disconnectEverywhere(context.env, { role: "student", id: studentId });
      return json({ status: "ok" });
    },
  },
  {
    method: "POST",
    path: "/api/classes/:classId/code",
    async handler(context) {
      await requireUser(context);
      const classId = context.params.classId!;
      await requireAccess(context, { action: "join.manage", classId });
      const { env, now } = context;
      const closesAt = now + CLASS_CODE_LASTS;
      // Drawn again in the unlikely case that another class has it open.
      for (let attempt = 0; ; attempt++) {
        const code = randomCode(CODE_ALPHABET, CLASS_CODE_LENGTH);
        try {
          await env.DB.batch([
            env.DB.prepare("DELETE FROM class_codes WHERE closes_at <= ?1").bind(now),
            env.DB.prepare(
              `INSERT INTO class_codes (class_id, code, closes_at) VALUES (?1, ?2, ?3)
               ON CONFLICT (class_id) DO UPDATE SET code = excluded.code, closes_at = excluded.closes_at`,
            ).bind(classId, code, closesAt),
          ]);
          return json({ code, closesAt }, 201);
        } catch (error) {
          if (attempt === 2) throw error;
        }
      }
    },
  },
  {
    method: "GET",
    path: "/api/classes/:classId/code",
    async handler(context) {
      await requireUser(context);
      const classId = context.params.classId!;
      await requireAccess(context, { action: "join.manage", classId });
      const open = await context.env.DB.prepare(
        "SELECT code, closes_at AS closesAt FROM class_codes WHERE class_id = ?1 AND closes_at > ?2",
      )
        .bind(classId, context.now)
        .first<{ code: string; closesAt: number }>();
      return json({ open });
    },
  },
  {
    method: "DELETE",
    path: "/api/classes/:classId/code",
    async handler(context) {
      await requireUser(context);
      const classId = context.params.classId!;
      await requireAccess(context, { action: "join.manage", classId });
      await context.env.DB.prepare("DELETE FROM class_codes WHERE class_id = ?1").bind(classId).run();
      return json({ status: "ok" });
    },
  },
  {
    method: "GET",
    path: "/api/classes/:classId/waiting",
    async handler(context) {
      await requireUser(context);
      const classId = context.params.classId!;
      await requireAccess(context, { action: "join.manage", classId });
      const { results } = await context.env.DB.prepare(
        // A student asking as themselves is named by their record.
        `SELECT r.id, COALESCE(r.name, s.display_name) AS name, r.student_id AS studentId, r.created_at AS askedAt
         FROM join_requests r LEFT JOIN students s ON s.id = r.student_id
         WHERE r.class_id = ?1 AND r.status = 'waiting' AND r.expires_at > ?2 ORDER BY r.created_at, r.id LIMIT 100`,
      )
        .bind(classId, context.now)
        .all<{ id: string; name: string; studentId: string | null; askedAt: number }>();
      return json({ waiting: results });
    },
  },
  {
    method: "POST",
    path: "/api/classes/:classId/waiting/:requestId",
    async handler(context) {
      await requireUser(context);
      const answer = parseAnswer(context.body);
      const { classId, requestId } = context.params as { classId: string; requestId: string };
      await requireAccess(context, { action: "join.manage", classId });
      const { env, now } = context;
      const asked = await env.DB.prepare(
        `SELECT organization_id, name, student_id FROM join_requests
         WHERE id = ?1 AND class_id = ?2 AND status = 'waiting' AND expires_at > ?3`,
      )
        .bind(requestId, classId, now)
        .first<{ organization_id: string; name: string | null; student_id: string | null }>();
      if (!asked) throw new ApiError("not_found");
      const stillWaiting = "id = ?1 AND class_id = ?2 AND status = 'waiting' AND expires_at > ?3";
      if (!answer.admit) {
        await env.DB.prepare(`UPDATE join_requests SET status = 'refused' WHERE ${stillWaiting}`)
          .bind(requestId, classId, now)
          .run();
        return json({ status: "ok" });
      }

      // Someone who asked as themselves can only be let in as themselves.
      if (asked.student_id && answer.studentId && answer.studentId !== asked.student_id) {
        throw new ApiError("bad_request");
      }
      if (answer.studentId) {
        const there = await env.DB.prepare(
          "SELECT 1 AS found FROM enrollments WHERE class_id = ?1 AND student_id = ?2 AND removed_at IS NULL",
        )
          .bind(classId, answer.studentId)
          .first();
        if (!there) throw new ApiError("not_found");
      }
      const studentId = asked.student_id ?? answer.studentId ?? newId();
      const isNew = !asked.student_id && !answer.studentId;
      const others = await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM enrollments WHERE class_id = ?1 AND removed_at IS NULL AND student_id <> ?2",
      )
        .bind(classId, studentId)
        .first<number>("n");
      if (others! >= ROSTER_MAX) throw new ApiError("limit");

      // One transaction, each step only while the request still waits or was answered by this very call.
      const admitted = `EXISTS (SELECT 1 FROM join_requests WHERE id = ?1 AND admitted_student_id = ?2)`;
      await env.DB.batch([
        ...(isNew
          ? [
              env.DB.prepare(
                `INSERT INTO students (id, organization_id, display_name)
                 SELECT ?4, organization_id, name FROM join_requests WHERE ${stillWaiting}`,
              ).bind(requestId, classId, now, studentId),
            ]
          : []),
        env.DB.prepare(
          `UPDATE join_requests SET status = 'admitted', admitted_student_id = ?4, expires_at = ?5
           WHERE ${stillWaiting}`,
        ).bind(requestId, classId, now, studentId, now + COLLECT_WITHIN),
        env.DB.prepare(
          `INSERT INTO enrollments (class_id, organization_id, student_id, added_at)
           SELECT ?3, ?4, ?2, ?5 WHERE ${admitted}
           ON CONFLICT (class_id, student_id) DO UPDATE SET removed_at = NULL`,
        ).bind(requestId, studentId, classId, asked.organization_id, now),
      ]);
      return json({ status: "ok", studentId });
    },
  },
  {
    // When each student last joined, and which way.
    method: "GET",
    path: "/api/classes/:classId/joins",
    async handler(context) {
      await requireUser(context);
      const classId = context.params.classId!;
      await requireAccess(context, { action: "join.manage", classId });
      const { results } = await context.env.DB.prepare(
        `SELECT s.id AS studentId, s.display_name AS name, j.joined_at AS joinedAt, j.way
         FROM enrollments e JOIN students s ON s.id = e.student_id LEFT JOIN student_joins j ON j.student_id = s.id
         WHERE e.class_id = ?1 AND e.removed_at IS NULL ORDER BY s.display_name COLLATE NOCASE, s.id LIMIT ?2`,
      )
        .bind(classId, ROSTER_MAX)
        .all();
      return json({ joins: results });
    },
  },
];
