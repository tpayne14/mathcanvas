-- When a session was last used, so that a staff session left unused ends (sessions.ts, STAFF_IDLE). NULL: not used
-- since it was made. Written at most once an hour.
ALTER TABLE sessions ADD COLUMN used_at INTEGER;
