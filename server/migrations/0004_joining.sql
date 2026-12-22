-- How students join (docs/phase3-plan.md, step B4). The rules of 0001_base.sql hold here too. Everything about a
-- student goes with them (ON DELETE CASCADE).

-- A student's QR cards, at most one of each kind: 'own' works once, 'shared' again and again. Only the SHA-256 of the
-- card's 32-byte secret is kept.
CREATE TABLE join_cards (
  student_id TEXT NOT NULL REFERENCES students (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('own', 'shared')),
  secret_hash TEXT NOT NULL UNIQUE CHECK (length(secret_hash) = 64 AND secret_hash NOT GLOB '*[^0-9a-f]*'),
  created_at INTEGER NOT NULL,
  used_at INTEGER,
  PRIMARY KEY (student_id, kind)
) STRICT;

-- A student's short personal code. Only its SHA-256 is kept (server/README.md says what that is worth).
CREATE TABLE personal_codes (
  student_id TEXT PRIMARY KEY REFERENCES students (id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE CHECK (length(code_hash) = 64 AND code_hash NOT GLOB '*[^0-9a-f]*'),
  created_at INTEGER NOT NULL
) STRICT;

-- A class's code while it is open. It only asks to join, is shown to the whole room and lasts hours, so it is kept as
-- it is: the class's teachers can see it again.
CREATE TABLE class_codes (
  class_id TEXT PRIMARY KEY REFERENCES classes (id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE CHECK (length(code) = 6),
  closes_at INTEGER NOT NULL
) STRICT;

-- Someone waiting to be let in: a new person (name) or a signed-in student asking as themselves (student_id). The
-- waiting browser holds a random token; only its SHA-256 is here.
CREATE TABLE join_requests (
  id TEXT PRIMARY KEY CHECK (length(id) = 22 AND id NOT GLOB '*[^A-Za-z0-9_-]*'),
  token_hash TEXT NOT NULL UNIQUE CHECK (length(token_hash) = 64 AND token_hash NOT GLOB '*[^0-9a-f]*'),
  class_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  name TEXT CHECK (name IS NULL OR length(trim(name)) BETWEEN 1 AND 80),
  student_id TEXT REFERENCES students (id) ON DELETE CASCADE,
  shared_device INTEGER NOT NULL CHECK (shared_device IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'admitted', 'refused')),
  admitted_student_id TEXT REFERENCES students (id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  CHECK ((name IS NULL) <> (student_id IS NULL)),
  FOREIGN KEY (class_id, organization_id) REFERENCES classes (id, organization_id) ON DELETE CASCADE
) STRICT;

CREATE INDEX join_requests_class ON join_requests (class_id, status);
CREATE INDEX join_requests_expires ON join_requests (expires_at);

-- When each student last joined, and which way. Nothing about the device or its address.
CREATE TABLE student_joins (
  student_id TEXT PRIMARY KEY REFERENCES students (id) ON DELETE CASCADE,
  joined_at INTEGER NOT NULL,
  way TEXT NOT NULL CHECK (way IN ('card', 'shared-card', 'code', 'class-code'))
) STRICT;

-- The student has been told what teachers can see: which wording, and when.
CREATE TABLE student_notices (
  student_id TEXT PRIMARY KEY REFERENCES students (id) ON DELETE CASCADE,
  version TEXT NOT NULL CHECK (length(version) BETWEEN 1 AND 40),
  confirmed_at INTEGER NOT NULL
) STRICT;
