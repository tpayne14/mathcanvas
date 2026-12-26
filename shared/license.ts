/** Licenses, and what the server says about keeping and deleting, as they cross the network. */
import { ApiFormatError, record } from "./api";

export const LICENSE_NOTE_MAX = 500;

/** Whether an organization has a live license, and its last day: the live one's, or when the last one ended. */
export interface LicenseState {
  live: boolean;
  /** 'YYYY-MM-DD'; null if it never had one that started. */
  until: string | null;
}

export interface LicenseBody {
  id: string;
  startsOn: string;
  endsOn: string;
  /** When the app's owner ended it early, or null. */
  endedAt: number | null;
  /** The owner's note: sent to the owner only. */
  note?: string;
}

export interface OrganizationLicensesBody extends LicenseState {
  licenses: LicenseBody[];
}

export interface LicensedOrganization extends OrganizationLicensesBody {
  id: string;
  name: string;
  kind: "school" | "individual";
}

/** A class of one's own that will be deleted on `deleteOn`, told from 1 August. */
export interface ComingDeletion {
  classId: string;
  name: string;
  deleteOn: string;
}

export interface NewLicense {
  startsOn: string;
  endsOn: string;
  note: string;
}

function day(value: unknown): string {
  const real =
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    new Date(`${value}T00:00:00Z`).toJSON()?.startsWith(value);
  if (!real) throw new ApiFormatError("should be a date (YYYY-MM-DD).");
  return value as string;
}

export function parseNewLicense(value: unknown): NewLicense {
  const body = record(value);
  const [startsOn, endsOn] = [day(body.startsOn), day(body.endsOn)];
  const note = body.note ?? "";
  if (typeof note !== "string" || note.length > LICENSE_NOTE_MAX) throw new ApiFormatError("note is too long.");
  if (startsOn > endsOn) throw new ApiFormatError("endsOn is before startsOn.");
  return { startsOn, endsOn, note: note.trim() };
}
