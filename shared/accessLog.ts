/** The access log as it is read: codes for the screens to word, and names only of people of the organization. */

/** The license ones and `operator_access` are the app's owner's doing; an account's deletion is by "a deleted account". */
export const LOG_ACTIONS = [
  "open_work",
  "open_goals",
  "export",
  "export_goals",
  "delete",
  "license_on",
  "license_change",
  "license_end",
  "account_delete",
  "operator_access",
] as const;
export const LOG_TARGETS = ["class", "student", "board", "goal", "license", "account", "organization"] as const;
/** Why MathCanvas looked at stored records by hand (server/scripts/operator-read.mjs). */
export const LOG_REASONS = ["problem", "request", "security", "legal"] as const;
/** "deleted": a deleted account. "system": MathCanvas itself (the yearly deletion). */
export const LOG_ACTORS = ["staff", "deleted", "system"] as const;

export const LOG_PAGE_MAX = 100;

export interface LogLineBody {
  id: string;
  at: number;
  actor: { kind: (typeof LOG_ACTORS)[number]; name: string | null };
  action: (typeof LOG_ACTIONS)[number];
  /** The name is null when what it was is gone, or isn't the reader's to see. */
  target: { kind: (typeof LOG_TARGETS)[number]; name: string | null };
  classId: string | null;
  /** On `operator_access` lines only. */
  reason?: (typeof LOG_REASONS)[number];
}

export interface AccessLogBody {
  /** Newest first. */
  lines: LogLineBody[];
  /** Ask for older ones with `?before=` this; null at the end. */
  next: string | null;
}
