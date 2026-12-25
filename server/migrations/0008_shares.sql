-- Share links (docs/phase3-plan.md, step C11): a link that gives another teacher a copy of an assignment. Only the
-- SHA-256 of its token is kept. Cancelled links stay, marked, and the assignment takes its links with it.
CREATE TABLE assignment_shares (
  token_hash TEXT PRIMARY KEY CHECK (length(token_hash) = 64),
  assignment_id TEXT NOT NULL REFERENCES assignments (id) ON DELETE CASCADE,
  made_by TEXT NOT NULL,
  made_at INTEGER NOT NULL,
  cancelled_at INTEGER
) STRICT;

CREATE INDEX assignment_shares_assignment ON assignment_shares (assignment_id);
-- At most one link of an assignment works at a time.
CREATE UNIQUE INDEX assignment_shares_live ON assignment_shares (assignment_id) WHERE cancelled_at IS NULL;
