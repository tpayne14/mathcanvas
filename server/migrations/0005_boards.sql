-- Boards online (docs/phase3-plan.md, step B5). A teacher's own boards: the owner's alone. A board's content (its Yjs
-- updates) is in its Durable Object and its pictures in R2; here is what it is called and how much room it takes.

-- A class's board would be a column added later (class_id), with a rule of its own in access/rules.ts.
-- Organizations are never deleted out from under a board (no cascade): its room and pictures must be cleared first.
CREATE TABLE boards (
  id TEXT PRIMARY KEY CHECK (length(id) = 22 AND id NOT GLOB '*[^A-Za-z0-9_-]*'),
  organization_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 200),
  version INTEGER NOT NULL DEFAULT 1,
  -- Bytes of updates stored (and, for a moment, of an update on its way in).
  update_bytes INTEGER NOT NULL DEFAULT 0 CHECK (update_bytes >= 0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id, owner_id) REFERENCES organization_members (organization_id, user_id)
) STRICT;

CREATE INDEX boards_owner ON boards (owner_id);

CREATE TABLE board_pictures (
  board_id TEXT NOT NULL REFERENCES boards (id) ON DELETE CASCADE,
  id TEXT NOT NULL CHECK (length(id) BETWEEN 8 AND 64 AND id NOT GLOB '*[^A-Za-z0-9_-]*'),
  type TEXT NOT NULL CHECK (type IN ('image/png', 'image/jpeg', 'image/gif', 'image/webp')),
  bytes INTEGER NOT NULL CHECK (bytes > 0),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (board_id, id)
) STRICT;

-- What a deleted board still has outside this database, until it has been cleared (server/src/boards.ts).
CREATE TABLE board_cleanups (
  board_id TEXT PRIMARY KEY,
  deleted_at INTEGER NOT NULL
) STRICT;
