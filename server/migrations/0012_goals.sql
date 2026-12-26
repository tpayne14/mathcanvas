-- Students' goals, their data points and the questions linked to them (docs/phase3-plan.md, "Goals and reports").
-- What is readable about a goal or a point is in its one `body` field (JSON, shared/goals.ts), so end-to-end
-- encryption can later replace it; the other columns are ids, times and fixed words. They go with their student
-- (ON DELETE CASCADE).

CREATE TABLE goals (
  id TEXT PRIMARY KEY CHECK (length(id) = 22 AND id NOT GLOB '*[^A-Za-z0-9_-]*'),
  organization_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  made_by TEXT NOT NULL,
  made_at INTEGER NOT NULL,
  ended_at INTEGER,
  version INTEGER NOT NULL DEFAULT 1,
  body TEXT NOT NULL CHECK (length(body) <= 20000),
  FOREIGN KEY (student_id, organization_id) REFERENCES students (id, organization_id) ON DELETE CASCADE
) STRICT;

CREATE INDEX goals_student ON goals (student_id);

-- The questions of what a class was given whose answers give a goal points. Unlinking, or taking back what was given,
-- removes the link.
CREATE TABLE goal_links (
  goal_id TEXT NOT NULL REFERENCES goals (id) ON DELETE CASCADE,
  given_id TEXT NOT NULL REFERENCES givens (id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  added_by TEXT NOT NULL,
  added_at INTEGER NOT NULL,
  PRIMARY KEY (goal_id, given_id, question_id)
) STRICT;

CREATE INDEX goal_links_given ON goal_links (given_id);

-- by_user: who typed it, or marked its question; NULL: the computer's check. A point from a question keeps its row
-- when someone removes it (removed_at, the body emptied), so it isn't made again. When what was given is taken back
-- the point stays, without the ids.
CREATE TABLE goal_points (
  id TEXT PRIMARY KEY CHECK (length(id) = 22 AND id NOT GLOB '*[^A-Za-z0-9_-]*'),
  goal_id TEXT NOT NULL REFERENCES goals (id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  by_user TEXT,
  source TEXT NOT NULL CHECK (source IN ('typed', 'question')),
  given_id TEXT REFERENCES givens (id) ON DELETE SET NULL,
  question_id TEXT,
  work_id TEXT REFERENCES works (id) ON DELETE SET NULL,
  removed_at INTEGER,
  body TEXT NOT NULL CHECK (length(body) <= 4000),
  UNIQUE (goal_id, work_id, question_id)
) STRICT;

CREATE INDEX goal_points_goal ON goal_points (goal_id, at);
CREATE INDEX goal_points_work ON goal_points (work_id);
CREATE INDEX goal_points_given ON goal_points (given_id);

-- The access log, again, to add opening a student's goals and exporting them. Its rows are kept.
CREATE TABLE access_log_2 (
  id TEXT PRIMARY KEY CHECK (length(id) = 22 AND id NOT GLOB '*[^A-Za-z0-9_-]*'),
  organization_id TEXT NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  class_id TEXT,
  actor_kind TEXT NOT NULL CHECK (actor_kind IN ('staff', 'student', 'system')),
  actor_id TEXT,
  action TEXT NOT NULL CHECK (action IN ('open_work', 'open_goals', 'export', 'export_goals', 'delete')),
  target_kind TEXT NOT NULL CHECK (target_kind IN ('class', 'student', 'board', 'goal')),
  target_id TEXT,
  at INTEGER NOT NULL,
  CHECK ((actor_kind = 'system') = (actor_id IS NULL)),
  CHECK (target_id IS NOT NULL OR action = 'delete')
) STRICT;

INSERT INTO access_log_2 SELECT * FROM access_log;

DROP TABLE access_log;

ALTER TABLE access_log_2 RENAME TO access_log;

CREATE INDEX access_log_organization ON access_log (organization_id, at);

CREATE INDEX access_log_class ON access_log (class_id, at);
