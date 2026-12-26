-- When a class was paused, by the server's clock: a timed test's clock stops for that time (server/src/pauses.ts).
-- ended_at NULL: paused now, and a class has one such row at most. The class's room shows the pause; this is the record.
CREATE TABLE class_pauses (
  class_id TEXT NOT NULL REFERENCES classes (id) ON DELETE CASCADE,
  started_at INTEGER NOT NULL,
  ended_at INTEGER CHECK (ended_at IS NULL OR ended_at >= started_at)
) STRICT;

CREATE INDEX class_pauses_class ON class_pauses (class_id, started_at);
CREATE UNIQUE INDEX class_pauses_running ON class_pauses (class_id) WHERE ended_at IS NULL;
