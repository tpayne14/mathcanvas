-- Classes and people (docs/phase3-plan.md, step B3). The rules of 0001_base.sql hold here too.

-- Goes up with every edit, so two co-teachers don't silently overwrite each other.
ALTER TABLE classes ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE students ADD COLUMN version INTEGER NOT NULL DEFAULT 1;

-- An individual teacher's confirmation that their school or district has approved MathCanvas: who, when, and which
-- wording they saw (shared/classes.ts).
CREATE TABLE approvals (
  organization_id TEXT NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  version TEXT NOT NULL CHECK (length(version) BETWEEN 1 AND 40),
  confirmed_at INTEGER NOT NULL,
  PRIMARY KEY (organization_id, user_id, version)
) STRICT;

-- The access log again (it is empty everywhere: nothing was deployed). A deletion is recorded without the id of what
-- was deleted, so nothing still mentions it (server/src/deletion.ts).
DROP TABLE access_log;

CREATE TABLE access_log (
  id TEXT PRIMARY KEY CHECK (length(id) = 22 AND id NOT GLOB '*[^A-Za-z0-9_-]*'),
  organization_id TEXT NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  class_id TEXT,
  actor_kind TEXT NOT NULL CHECK (actor_kind IN ('staff', 'student', 'system')),
  actor_id TEXT,
  action TEXT NOT NULL CHECK (action IN ('open_work', 'export', 'delete')),
  target_kind TEXT NOT NULL CHECK (target_kind IN ('class', 'student', 'board', 'goal')),
  target_id TEXT,
  at INTEGER NOT NULL,
  CHECK ((actor_kind = 'system') = (actor_id IS NULL)),
  CHECK (target_id IS NOT NULL OR action = 'delete')
) STRICT;

CREATE INDEX access_log_organization ON access_log (organization_id, at);
CREATE INDEX access_log_class ON access_log (class_id, at);
