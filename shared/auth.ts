/** Sign-in and invitations, as they cross the network. */
import { ApiFormatError, record, textField } from "./api";
import type { ComingDeletion, LicenseState } from "./license";

/** Where a sign-in may come back to: pages of this site, and nothing else. */
export const RETURN_PATHS = ["/", "/class", "/class/copy"] as const;

/** Added to the return path as ?sign-in=… when signing in didn't happen. */
export const SIGN_IN_REFUSALS = ["not-invited", "unverified-email", "denied", "failed"] as const;
export type SignInRefusal = (typeof SIGN_IN_REFUSALS)[number];

export const INVITATION_DAYS = 14;

export interface ProvidersBody {
  providers: { id: string; name: string }[];
  /** Present on a test site (the preview): for made-up students only. */
  testSite?: true;
}

export interface MeBody {
  user: { id: string; name: string; email: string; owner: boolean };
  organizations: {
    id: string;
    name: string;
    kind: "school" | "individual";
    admin: boolean;
    /** Always sent; absent only in what a device remembered before it was. */
    license?: LicenseState;
  }[];
  /** One's own classes (teacher or co-teacher) to be deleted this 31 August, told from 1 August. */
  deletions?: ComingDeletion[];
}

export interface InvitationBody {
  id: string;
  email: string;
  organizationId: string | null;
  admin: boolean;
  expiresAt: number;
}

export interface InvitationsBody {
  invitations: InvitationBody[];
}

export interface NewInvitation {
  email: string;
  /** Null: the person gets a space of their own (the app's owner only). */
  organizationId: string | null;
  admin: boolean;
}

export function parseNewInvitation(value: unknown): NewInvitation {
  const body = record(value);
  const email = textField(body, "email", 320).toLowerCase();
  if (!/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(email)) throw new ApiFormatError("email is not an address.");
  const organizationId = body.organizationId === null ? null : textField(body, "organizationId", 64);
  if (body.admin !== undefined && typeof body.admin !== "boolean")
    throw new ApiFormatError("admin should be a boolean.");
  return { email, organizationId, admin: body.admin === true };
}
