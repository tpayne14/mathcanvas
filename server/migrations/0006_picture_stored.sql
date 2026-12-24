-- A picture counts as kept only once its bytes are in storage: the row is made first (to take the room), and marked
-- after the object is put (server/src/routes/boards.ts).
ALTER TABLE board_pictures ADD COLUMN stored INTEGER NOT NULL DEFAULT 0 CHECK (stored IN (0, 1));
