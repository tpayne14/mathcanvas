-- A teacher's help on a student's board has a room of its own, named the work's id + '-h' (marks are in id + '-m').
-- It goes with the work, as they do.
DROP TRIGGER works_owed;
CREATE TRIGGER works_owed AFTER DELETE ON works BEGIN INSERT OR IGNORE INTO board_cleanups (board_id, deleted_at) VALUES (OLD.id, unixepoch() * 1000), (OLD.id || '-m', unixepoch() * 1000), (OLD.id || '-h', unixepoch() * 1000); END;
