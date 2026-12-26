/** A class's students (docs/phase3-plan.md, step B3). A display name is the only thing kept that identifies one. */
import { parseNames, parseStudentRename, parseStudentsToAdd } from "../../../shared/classes";
import { nameKey, ROSTER_MAX } from "../../../shared/roster";
import { enrollableStudents, visibleRoster } from "../access/lists";
import { ApiError, json, type Route } from "../app";
import { retryCleanups } from "../boards";
import { deleteStudent } from "../deletion";
import { requireAccess, requireUser } from "../http";
import { newId } from "../ids";
import { classesOf, disconnect } from "../liveRooms";
import { findClass } from "./classes";

export const studentRoutes: readonly Route[] = [
  {
    method: "GET",
    path: "/api/classes/:classId/students",
    async handler(context) {
      const userId = await requireUser(context);
      const classId = context.params.classId!;
      await requireAccess(context, { action: "class.see", classId });
      return json({ students: await visibleRoster(context.env.DB, userId, classId, context.now) });
    },
  },
  {
    method: "POST",
    path: "/api/classes/:classId/students",
    async handler(context) {
      const userId = await requireUser(context);
      const wanted = parseStudentsToAdd(context.body);
      const classId = context.params.classId!;
      await requireAccess(context, { action: "class.change", classId });
      const { env, now } = context;
      const { organizationId } = await findClass(env.DB, userId, classId);

      // Students already there are added to this class too only by someone who already teaches them.
      const existing = [...new Set(wanted.flatMap((w) => ("studentId" in w ? [w.studentId] : [])))];
      const found = existing.length ? await enrollableStudents(env.DB, userId, organizationId, now, existing) : [];
      if (found.length !== existing.length) throw new ApiError("not_found");
      const added = wanted.flatMap((w) => ("name" in w ? [{ id: newId(), name: w.name, version: 1 }] : []));
      const ids = [...added.map((s) => s.id), ...existing];

      const after = await env.DB.prepare(
        `SELECT COUNT(*) AS n FROM enrollments WHERE class_id = ?1 AND removed_at IS NULL
         AND student_id NOT IN (SELECT value FROM json_each(?2))`,
      )
        .bind(classId, JSON.stringify(ids))
        .first<number>("n");
      if (after! + ids.length > ROSTER_MAX) throw new ApiError("limit");

      // One statement each, however long the list.
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO students (id, organization_id, display_name)
           SELECT json_extract(value, '$.id'), ?1, json_extract(value, '$.name') FROM json_each(?2)`,
        ).bind(organizationId, JSON.stringify(added)),
        env.DB.prepare(
          `INSERT INTO enrollments (class_id, organization_id, student_id, added_at)
           SELECT ?1, ?2, value, ?3 FROM json_each(?4) WHERE true
           ON CONFLICT (class_id, student_id) DO UPDATE SET removed_at = NULL`,
        ).bind(classId, organizationId, now, JSON.stringify(ids)),
      ]);
      return json({ students: [...added, ...found] }, 201);
    },
  },
  {
    // Before adding: which of these names might be students one already teaches. Nothing is joined by itself.
    method: "POST",
    path: "/api/classes/:classId/students/matches",
    async handler(context) {
      const userId = await requireUser(context);
      const names = parseNames(context.body);
      const classId = context.params.classId!;
      await requireAccess(context, { action: "class.change", classId });
      const { env, now } = context;
      const { organizationId } = await findClass(env.DB, userId, classId);
      const here = new Set((await visibleRoster(env.DB, userId, classId, now)).map((s) => s.id));
      const known = (await enrollableStudents(env.DB, userId, organizationId, now)).filter((s) => !here.has(s.id));
      const matches = [...new Set(names)].flatMap((name) => {
        const students = known.filter((s) => nameKey(s.name) === nameKey(name)).map(({ id }) => ({ id, name }));
        return students.length ? [{ name, students: students.slice(0, 10) }] : [];
      });
      return json({ matches });
    },
  },
  {
    method: "DELETE",
    path: "/api/classes/:classId/students/:studentId",
    async handler(context) {
      await requireUser(context);
      const { classId, studentId } = context.params as { classId: string; studentId: string };
      await requireAccess(context, { action: "class.change", classId });
      const { env, now } = context;
      // Not from their only class: nobody could reach them any more, and nothing would ever delete them.
      const result = await env.DB.prepare(
        `UPDATE enrollments SET removed_at = ?3 WHERE class_id = ?1 AND student_id = ?2 AND removed_at IS NULL
         AND EXISTS (SELECT 1 FROM enrollments o WHERE o.student_id = ?2 AND o.class_id <> ?1
           AND o.removed_at IS NULL)`,
      )
        .bind(classId, studentId, now)
        .run();
      if (result.meta.changes === 0) {
        const there = await env.DB.prepare(
          "SELECT 1 AS found FROM enrollments WHERE class_id = ?1 AND student_id = ?2 AND removed_at IS NULL",
        )
          .bind(classId, studentId)
          .first();
        throw new ApiError(there ? "last_class" : "not_found");
      }
      await disconnect(env, { role: "student", id: studentId }, [classId]);
      return json({ status: "ok" });
    },
  },
  {
    method: "PATCH",
    path: "/api/students/:studentId",
    async handler(context) {
      await requireUser(context);
      const { name, version } = parseStudentRename(context.body);
      const studentId = context.params.studentId!;
      await requireAccess(context, { action: "profile.change", studentId });
      const result = await context.env.DB.prepare(
        "UPDATE students SET display_name = ?3, version = version + 1 WHERE id = ?1 AND version = ?2",
      )
        .bind(studentId, version, name)
        .run();
      if (result.meta.changes === 0) throw new ApiError("conflict");
      return json({ id: studentId, name, version: version + 1 });
    },
  },
  {
    method: "DELETE",
    path: "/api/students/:studentId",
    async handler(context) {
      const userId = await requireUser(context);
      const studentId = context.params.studentId!;
      await requireAccess(context, { action: "student.delete", studentId });
      const who = { role: "student", id: studentId } as const;
      const classes = await classesOf(context.env.DB, who);
      await deleteStudent(context.env.DB, studentId, userId, context.now);
      await disconnect(context.env, who, classes);
      await retryCleanups(context.env, 40);
      return json({ status: "ok" });
    },
  },
];
