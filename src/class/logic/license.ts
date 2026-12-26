/** The one place that says whether a teacher has the paid version. Logic only. */
import type { MeBody } from "../../../shared/auth";

/** A live license at any of their organizations; a server that says nothing about licenses means none. */
export const licensed = (me: MeBody) => me.organizations.some((o) => o.license?.live === true);
