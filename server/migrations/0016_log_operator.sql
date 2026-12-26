-- The access log, again, to add our own (operator) looks at stored records, made with server/scripts/operator-read.mjs.
-- Its rows are kept. `reason` is one of a few fixed words (the log never holds names), and only those lines have one.
CREATE TABLE access_log_2 (
  id TEXT PRIMARY KEY CHECK (length(id) = 22 AND id NOT GLOB '*[^A-Za-z0-9_-]*'),
  organization_id TEXT NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  class_id TEXT,
  actor_kind TEXT NOT NULL CHECK (actor_kind IN ('staff', 'student', 'system')),
  actor_id TEXT,
  action TEXT NOT NULL CHECK (action IN ('open_work', 'open_goals', 'export', 'export_goals', 'delete',
    'license_on', 'license_change', 'license_end', 'account_delete', 'operator_access')),
  target_kind TEXT NOT NULL CHECK (target_kind IN ('class', 'student', 'board', 'goal', 'license', 'account',
    'organization')),
  target_id TEXT,
  at INTEGER NOT NULL,
  reason TEXT CHECK (reason IN ('problem', 'request', 'security', 'legal')),
  CHECK ((actor_kind = 'system') = (actor_id IS NULL)),
  CHECK (target_id IS NOT NULL OR action IN ('delete', 'account_delete')),
  CHECK ((action = 'operator_access') = (reason IS NOT NULL))
) STRICT;

INSERT INTO access_log_2 SELECT *, NULL FROM access_log;

DROP TABLE access_log;

ALTER TABLE access_log_2 RENAME TO access_log;

CREATE INDEX access_log_organization ON access_log (organization_id, at);

CREATE INDEX access_log_class ON access_log (class_id, at);
