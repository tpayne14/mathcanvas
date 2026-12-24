-- Assignments, what was given out, each student's work, and students' supports (docs/phase3-plan.md, steps C1 to C5
-- and the server part of B7). The rules of 0001_base.sql hold here too: everything goes with its class or student
-- (ON DELETE CASCADE), and the triggers at the end note the rooms and pictures still to be cleared.

-- A teacher's own assignment. Its board is one of their boards (board_id), so saving, limits and deleting are the
-- boards' own. The questions hold only what a student may see; what is right is in assignment_keys.
CREATE TABLE assignments (
  id TEXT PRIMARY KEY CHECK (length(id) = 22 AND id NOT GLOB '*[^A-Za-z0-9_-]*'),
  organization_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  board_id TEXT NOT NULL UNIQUE REFERENCES boards (id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
  settings TEXT NOT NULL,
  questions TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id, owner_id) REFERENCES organization_members (organization_id, user_id)
) STRICT;

CREATE INDEX assignments_owner ON assignments (owner_id);

CREATE TABLE assignment_keys (
  assignment_id TEXT PRIMARY KEY REFERENCES assignments (id) ON DELETE CASCADE,
  keys TEXT NOT NULL
) STRICT;

-- An assignment given to a class: a frozen copy. Its board is in the room named by its id. It is the class's, and
-- stays when the original is deleted (assignment_id becomes NULL).
CREATE TABLE givens (
  id TEXT PRIMARY KEY CHECK (length(id) = 22 AND id NOT GLOB '*[^A-Za-z0-9_-]*'),
  assignment_id TEXT REFERENCES assignments (id) ON DELETE SET NULL,
  class_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  title TEXT NOT NULL,
  settings TEXT NOT NULL,
  questions TEXT NOT NULL,
  board_bytes INTEGER NOT NULL DEFAULT 0 CHECK (board_bytes >= 0),
  given_by TEXT NOT NULL,
  given_at INTEGER NOT NULL,
  released_at INTEGER,
  FOREIGN KEY (class_id, organization_id) REFERENCES classes (id, organization_id) ON DELETE CASCADE,
  UNIQUE (id, organization_id)
) STRICT;

CREATE INDEX givens_class ON givens (class_id);
CREATE INDEX givens_assignment ON givens (assignment_id);

CREATE TABLE given_keys (
  given_id TEXT PRIMARY KEY REFERENCES givens (id) ON DELETE CASCADE,
  keys TEXT NOT NULL
) STRICT;

CREATE TABLE given_pictures (
  given_id TEXT NOT NULL REFERENCES givens (id) ON DELETE CASCADE,
  id TEXT NOT NULL CHECK (length(id) BETWEEN 8 AND 64 AND id NOT GLOB '*[^A-Za-z0-9_-]*'),
  type TEXT NOT NULL CHECK (type IN ('image/png', 'image/jpeg', 'image/gif', 'image/webp')),
  bytes INTEGER NOT NULL CHECK (bytes > 0),
  PRIMARY KEY (given_id, id)
) STRICT;

-- One student's copy. seed: what their order and numbers come from. rev goes up whenever something the computer's
-- result depends on changes; result is that result as of result_rev. The work board is in the room named by the id,
-- and the teacher's marks on it in the room named id + '-m'.
CREATE TABLE works (
  id TEXT PRIMARY KEY CHECK (length(id) = 22 AND id NOT GLOB '*[^A-Za-z0-9_-]*'),
  given_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  seed INTEGER NOT NULL,
  left_out TEXT NOT NULL,
  opened_at INTEGER,
  time_factor REAL NOT NULL DEFAULT 1,
  round INTEGER NOT NULL DEFAULT 1,
  returned_at INTEGER,
  first_handed_at INTEGER,
  accept_late INTEGER NOT NULL DEFAULT 0 CHECK (accept_late IN (0, 1)),
  rev INTEGER NOT NULL DEFAULT 0,
  result TEXT,
  result_rev INTEGER NOT NULL DEFAULT -1,
  board_bytes INTEGER NOT NULL DEFAULT 0 CHECK (board_bytes >= 0),
  FOREIGN KEY (given_id, organization_id) REFERENCES givens (id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (student_id, organization_id) REFERENCES students (id, organization_id) ON DELETE CASCADE,
  UNIQUE (given_id, student_id)
) STRICT;

CREATE INDEX works_student ON works (student_id);

CREATE TABLE work_pictures (
  work_id TEXT NOT NULL REFERENCES works (id) ON DELETE CASCADE,
  id TEXT NOT NULL CHECK (length(id) BETWEEN 8 AND 64 AND id NOT GLOB '*[^A-Za-z0-9_-]*'),
  type TEXT NOT NULL CHECK (type IN ('image/png', 'image/jpeg', 'image/gif', 'image/webp')),
  bytes INTEGER NOT NULL CHECK (bytes > 0),
  stored INTEGER NOT NULL DEFAULT 0 CHECK (stored IN (0, 1)),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (work_id, id)
) STRICT;

-- Every answer sent, by the device's own id for it. by_user: the teacher or aide who entered it; null: the student.
CREATE TABLE work_answers (
  work_id TEXT NOT NULL REFERENCES works (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  answer TEXT NOT NULL,
  checked INTEGER NOT NULL CHECK (checked IN (0, 1)),
  device_at INTEGER NOT NULL,
  n INTEGER NOT NULL,
  made_at INTEGER NOT NULL,
  received_at INTEGER NOT NULL,
  by_user TEXT,
  PRIMARY KEY (work_id, id)
) STRICT;

CREATE TABLE work_handins (
  work_id TEXT NOT NULL REFERENCES works (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  round INTEGER NOT NULL,
  made_at INTEGER NOT NULL,
  received_at INTEGER NOT NULL,
  entries TEXT NOT NULL,
  by_user TEXT,
  PRIMARY KEY (work_id, id)
) STRICT;

-- The teacher's or an aide's marks, apart from the computer's. question_id '': the work as a whole.
CREATE TABLE work_marks (
  work_id TEXT NOT NULL REFERENCES works (id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  done INTEGER CHECK (done IN (0, 1)),
  points REAL,
  comment TEXT CHECK (comment IS NULL OR length(comment) <= 2000),
  by_user TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (work_id, question_id)
) STRICT;

-- A student's supports that the teacher sets. Nothing about why.
CREATE TABLE student_profiles (
  student_id TEXT PRIMARY KEY REFERENCES students (id) ON DELETE CASCADE,
  extra_time REAL NOT NULL CHECK (extra_time BETWEEN 1 AND 4),
  hints INTEGER NOT NULL CHECK (hints IN (0, 1)),
  calculator INTEGER NOT NULL CHECK (calculator IN (0, 1)),
  fewer_questions INTEGER NOT NULL CHECK (fewer_questions IN (0, 1)),
  version INTEGER NOT NULL
) STRICT;

-- What a deleted given or work leaves outside the database, noted whichever way it was deleted (server/src/boards.ts
-- clears it).
CREATE TRIGGER givens_owed AFTER DELETE ON givens BEGIN INSERT OR IGNORE INTO board_cleanups (board_id, deleted_at) VALUES (OLD.id, unixepoch() * 1000); END;
CREATE TRIGGER works_owed AFTER DELETE ON works BEGIN INSERT OR IGNORE INTO board_cleanups (board_id, deleted_at) VALUES (OLD.id, unixepoch() * 1000), (OLD.id || '-m', unixepoch() * 1000); END;
