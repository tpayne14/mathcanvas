-- Sign-in and invitations (docs/phase3-plan.md, step B2). The rules of 0001_base.sql hold here too.

-- A sign-in that has started and not come back yet. The browser holds a random token in a short-lived cookie; only its
-- SHA-256 is here. The row is deleted by the callback that uses it, so it works once.
CREATE TABLE sign_ins (
  token_hash TEXT PRIMARY KEY CHECK (length(token_hash) = 64 AND token_hash NOT GLOB '*[^0-9a-f]*'),
  provider TEXT NOT NULL CHECK (provider IN ('google', 'microsoft')),
  state TEXT NOT NULL,
  nonce TEXT NOT NULL,
  code_verifier TEXT NOT NULL,
  return_path TEXT NOT NULL,
  shared_device INTEGER NOT NULL CHECK (shared_device IN (0, 1)),
  -- The session this browser had when it started, to be ended when the new one begins.
  old_session_hash TEXT,
  expires_at INTEGER NOT NULL
) STRICT;

CREATE INDEX sign_ins_expires ON sign_ins (expires_at);

ALTER TABLE invitations ADD COLUMN withdrawn_at INTEGER;
CREATE INDEX invitations_organization ON invitations (organization_id);
