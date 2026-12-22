-- MathCanvas server, the base tables (docs/phase3-plan.md, step B1).
--
-- Rules of this schema:
--   * ids are random (22 characters of base64url, 128 bits), never counted up;
--   * a class, its staff, its students and case links are always in one organization: the composite
--     foreign keys below make anything else impossible to insert or to change into;
--   * a display name is the only thing that identifies a student;
--   * no IEP, disability or goal fields.
-- Times are milliseconds since 1970 (UTC). Dates are 'YYYY-MM-DD'.
-- Each statement ends with a semicolon at the end of a line, and there is none inside a statement
-- (server/test/d1.ts splits on that).

CREATE TABLE organizations (
  id TEXT PRIMARY KEY CHECK (length(id) = 22 AND id NOT GLOB '*[^A-Za-z0-9_-]*'),
  kind TEXT NOT NULL CHECK (kind IN ('school', 'individual')),
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 200),
  created_at INTEGER NOT NULL
) STRICT;

-- Teachers, aides, case managers and admins. Students are not users.
CREATE TABLE users (
  id TEXT PRIMARY KEY CHECK (length(id) = 22 AND id NOT GLOB '*[^A-Za-z0-9_-]*'),
  provider TEXT NOT NULL CHECK (provider IN ('google', 'microsoft')),
  subject TEXT NOT NULL CHECK (length(subject) BETWEEN 1 AND 255),
  email TEXT NOT NULL CHECK (length(email) BETWEEN 3 AND 320),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
  created_at INTEGER NOT NULL,
  UNIQUE (provider, subject)
) STRICT;

CREATE TABLE organization_members (
  organization_id TEXT NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1)),
  created_at INTEGER NOT NULL,
  removed_at INTEGER,
  PRIMARY KEY (organization_id, user_id)
) STRICT;

CREATE INDEX organization_members_user ON organization_members (user_id);

-- organization_id NULL: the person invited gets their own space (kind 'individual').
CREATE TABLE invitations (
  id TEXT PRIMARY KEY CHECK (length(id) = 22 AND id NOT GLOB '*[^A-Za-z0-9_-]*'),
  email TEXT NOT NULL CHECK (length(email) BETWEEN 3 AND 320 AND email = lower(email)),
  organization_id TEXT REFERENCES organizations (id) ON DELETE CASCADE,
  is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1)),
  invited_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > created_at),
  accepted_at INTEGER,
  accepted_by TEXT REFERENCES users (id) ON DELETE SET NULL
) STRICT;

CREATE INDEX invitations_email ON invitations (email);

-- delete_on: the 31 August that ends the class's school year (the owner's decision, 22 December 2026). A class
-- made from 1 July on is for the coming school year, so it gets the next year's 31 August: one made in
-- September 2027, or on 10 August 2027, is deleted on 31 August 2028. There is no archive.
CREATE TABLE classes (
  id TEXT PRIMARY KEY CHECK (length(id) = 22 AND id NOT GLOB '*[^A-Za-z0-9_-]*'),
  organization_id TEXT NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 200),
  starts_on TEXT CHECK (starts_on IS NULL OR date(starts_on) IS starts_on),
  ends_on TEXT CHECK (ends_on IS NULL OR date(ends_on) IS ends_on),
  delete_on TEXT NOT NULL DEFAULT (
    CASE
      WHEN strftime('%m', 'now') < '07' THEN strftime('%Y', 'now') || '-08-31'
      ELSE strftime('%Y', 'now', '+1 year') || '-08-31'
    END
  ) CHECK (date(delete_on) IS delete_on),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended')),
  created_at INTEGER NOT NULL,
  CHECK (starts_on IS NULL OR ends_on IS NULL OR starts_on <= ends_on),
  UNIQUE (id, organization_id)
) STRICT;

CREATE INDEX classes_organization ON classes (organization_id);
CREATE INDEX classes_delete_on ON classes (delete_on);

-- Staff of a class. A removed person keeps their row (removed_at), which grants nothing.
CREATE TABLE class_staff (
  class_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('teacher', 'co-teacher', 'aide')),
  added_at INTEGER NOT NULL,
  removed_at INTEGER,
  PRIMARY KEY (class_id, user_id),
  FOREIGN KEY (class_id, organization_id) REFERENCES classes (id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id, user_id) REFERENCES organization_members (organization_id, user_id) ON DELETE CASCADE
) STRICT;

CREATE INDEX class_staff_member ON class_staff (organization_id, user_id);

-- A display name is the only thing that identifies a student.
CREATE TABLE students (
  id TEXT PRIMARY KEY CHECK (length(id) = 22 AND id NOT GLOB '*[^A-Za-z0-9_-]*'),
  organization_id TEXT NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 80),
  UNIQUE (id, organization_id)
) STRICT;

CREATE INDEX students_organization ON students (organization_id);

CREATE TABLE enrollments (
  class_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  added_at INTEGER NOT NULL,
  removed_at INTEGER,
  PRIMARY KEY (class_id, student_id),
  FOREIGN KEY (class_id, organization_id) REFERENCES classes (id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (student_id, organization_id) REFERENCES students (id, organization_id) ON DELETE CASCADE
) STRICT;

CREATE INDEX enrollments_student ON enrollments (student_id);

-- A case manager and the students linked to them.
CREATE TABLE case_links (
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  added_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, student_id),
  FOREIGN KEY (organization_id, user_id) REFERENCES organization_members (organization_id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (student_id, organization_id) REFERENCES students (id, organization_id) ON DELETE CASCADE
) STRICT;

CREATE INDEX case_links_student ON case_links (student_id);
CREATE INDEX case_links_member ON case_links (organization_id, user_id);

-- Only the SHA-256 of a session's token is kept (server/src/sessions.ts).
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY CHECK (length(token_hash) = 64 AND token_hash NOT GLOB '*[^0-9a-f]*'),
  kind TEXT NOT NULL CHECK (kind IN ('staff', 'student')),
  user_id TEXT REFERENCES users (id) ON DELETE CASCADE,
  student_id TEXT REFERENCES students (id) ON DELETE CASCADE,
  shared_device INTEGER NOT NULL CHECK (shared_device IN (0, 1)),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > created_at),
  CHECK (
    (kind = 'staff' AND user_id IS NOT NULL AND student_id IS NULL)
    OR (kind = 'student' AND student_id IS NOT NULL AND user_id IS NULL)
  )
) STRICT;

CREATE INDEX sessions_user ON sessions (user_id);
CREATE INDEX sessions_student ON sessions (student_id);
CREATE INDEX sessions_expires ON sessions (expires_at);

-- Who opened a student's work, exported or deleted, and when. Ids only, so it outlives what it names.
CREATE TABLE access_log (
  id TEXT PRIMARY KEY CHECK (length(id) = 22 AND id NOT GLOB '*[^A-Za-z0-9_-]*'),
  organization_id TEXT NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  class_id TEXT,
  actor_kind TEXT NOT NULL CHECK (actor_kind IN ('staff', 'student', 'system')),
  actor_id TEXT,
  action TEXT NOT NULL CHECK (action IN ('open_work', 'export', 'delete')),
  target_kind TEXT NOT NULL CHECK (target_kind IN ('class', 'student', 'board', 'goal')),
  target_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  CHECK ((actor_kind = 'system') = (actor_id IS NULL))
) STRICT;

CREATE INDEX access_log_organization ON access_log (organization_id, at);
CREATE INDEX access_log_class ON access_log (class_id, at);
