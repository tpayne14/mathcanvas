-- Licenses (docs/phase3-plan.md, step F1), switched on by hand by the app's owner. Without a live one an organization
-- can't make classes, and its classes are read-only (server/src/licenses.ts). They go with their organization.
--
-- starts_on and ends_on are whole days, both included. ended_at: the owner ended it early (or cancelled one not yet
-- started); such a license is never live again. made_by is the owner's user id, with no foreign key: the line stays
-- if that account goes.
CREATE TABLE licenses (
  id TEXT PRIMARY KEY CHECK (length(id) = 22 AND id NOT GLOB '*[^A-Za-z0-9_-]*'),
  organization_id TEXT NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  starts_on TEXT NOT NULL CHECK (date(starts_on) IS starts_on),
  ends_on TEXT NOT NULL CHECK (date(ends_on) IS ends_on),
  made_by TEXT NOT NULL,
  made_at INTEGER NOT NULL,
  ended_at INTEGER,
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 500),
  CHECK (starts_on <= ends_on)
) STRICT;

CREATE INDEX licenses_organization ON licenses (organization_id);
