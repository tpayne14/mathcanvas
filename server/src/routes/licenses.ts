/**
 * Licenses, switched on by hand by the app's owner (the rules' license.grant), and read by an organization's admin
 * (license.manage). There is no payment here.
 */
import { parseNewLicense, type LicenseBody, type LicensedOrganization } from "../../../shared/license";
import { logLicense } from "../accessLog";
import { authorize, type AccessRequest } from "../access";
import { ApiError, json, type Route, type RouteContext } from "../app";
import { ownerEmails } from "../env";
import { requireAccess, requireUser } from "../http";
import { newId } from "../ids";
import { licenseState, type LicenseDays } from "../licenses";

const PER_ORGANIZATION = 100;
const ORGANIZATIONS_MAX = 1000;

interface Row extends LicenseDays {
  id: string;
  organization_id: string;
  note: string;
}

const body = (row: Row, owner: boolean): LicenseBody => ({
  id: row.id,
  startsOn: row.starts_on,
  endsOn: row.ends_on,
  endedAt: row.ended_at,
  ...(owner && { note: row.note }),
});

const SELECT = "SELECT id, organization_id, starts_on, ends_on, ended_at, note FROM licenses";

async function find(db: D1Database, organizationId: string, licenseId: string): Promise<Row> {
  const row = await db
    .prepare(`${SELECT} WHERE id = ?1 AND organization_id = ?2`)
    .bind(licenseId, organizationId)
    .first<Row>();
  if (!row) throw new ApiError("not_found");
  return row;
}

/** Whether the signed-in user may, without refusing them. */
async function may(context: RouteContext, userId: string, request: AccessRequest): Promise<boolean> {
  const actor = { kind: "user", userId } as const;
  return (await authorize(context.env.DB, actor, request, context.now, ownerEmails(context.env))).allowed;
}

/** The app's owner, for the organization in the path. */
async function granting(context: RouteContext): Promise<{ userId: string; organizationId: string }> {
  const userId = await requireUser(context);
  const organizationId = context.params.organizationId!;
  await requireAccess(context, { action: "license.grant", organizationId });
  return { userId, organizationId };
}

export const licenseRoutes: readonly Route[] = [
  {
    // Every organization and its licenses, so the owner can find the one to switch on.
    method: "GET",
    path: "/api/licenses",
    async handler(context) {
      await requireUser(context);
      await requireAccess(context, { action: "license.grant", organizationId: null });
      const { env, now } = context;
      const [organizations, licenses] = await env.DB.batch([
        env.DB.prepare("SELECT id, name, kind FROM organizations ORDER BY name, id LIMIT ?1").bind(ORGANIZATIONS_MAX),
        env.DB.prepare(`${SELECT} ORDER BY starts_on, made_at, id`),
      ]);
      const rows = licenses!.results as unknown as Row[];
      return json({
        organizations: (organizations!.results as unknown as Pick<LicensedOrganization, "id" | "name" | "kind">[]).map(
          (organization) => {
            const theirs = rows.filter((l) => l.organization_id === organization.id);
            return { ...organization, ...licenseState(theirs, now), licenses: theirs.map((l) => body(l, true)) };
          },
        ),
      });
    },
  },
  {
    method: "GET",
    path: "/api/organizations/:organizationId/licenses",
    async handler(context) {
      const userId = await requireUser(context);
      const organizationId = context.params.organizationId!;
      const owner = await may(context, userId, { action: "license.grant", organizationId });
      if (!owner) await requireAccess(context, { action: "license.manage", organizationId });
      const { results } = await context.env.DB.prepare(
        `${SELECT} WHERE organization_id = ?1 ORDER BY starts_on, made_at, id`,
      )
        .bind(organizationId)
        .all<Row>();
      return json({ ...licenseState(results, context.now), licenses: results.map((l) => body(l, owner)) });
    },
  },
  {
    method: "POST",
    path: "/api/organizations/:organizationId/licenses",
    async handler(context) {
      await requireUser(context);
      const wanted = parseNewLicense(context.body);
      const { userId, organizationId } = await granting(context);
      const { env, now } = context;
      const id = newId();
      const insert = env.DB.prepare(
        `INSERT INTO licenses (id, organization_id, starts_on, ends_on, made_by, made_at, note)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
         WHERE (SELECT COUNT(*) FROM licenses WHERE organization_id = ?2) < ?8`,
      ).bind(id, organizationId, wanted.startsOn, wanted.endsOn, userId, now, wanted.note, PER_ORGANIZATION);
      const [made] = await env.DB.batch([insert, logLicense(env.DB, "license_on", id, userId, now)]);
      if (made!.meta.changes === 0) throw new ApiError("limit");
      return json(body(await find(env.DB, organizationId, id), true), 201);
    },
  },
  {
    // Its days or note. One that was ended stays ended: switch on a new one.
    method: "PATCH",
    path: "/api/organizations/:organizationId/licenses/:licenseId",
    async handler(context) {
      await requireUser(context);
      const wanted = parseNewLicense(context.body);
      const { userId, organizationId } = await granting(context);
      const { env, now } = context;
      const license = await find(env.DB, organizationId, context.params.licenseId!);
      const [, saved] = await env.DB.batch([
        logLicense(env.DB, "license_change", license.id, userId, now),
        env.DB.prepare(
          "UPDATE licenses SET starts_on = ?2, ends_on = ?3, note = ?4 WHERE id = ?1 AND ended_at IS NULL",
        ).bind(license.id, wanted.startsOn, wanted.endsOn, wanted.note),
      ]);
      if (saved!.meta.changes === 0) throw new ApiError("conflict");
      return json(body(await find(env.DB, organizationId, license.id), true));
    },
  },
  {
    // At once: from now its classes are read-only, unless another license covers them.
    method: "POST",
    path: "/api/organizations/:organizationId/licenses/:licenseId/end",
    async handler(context) {
      const { userId, organizationId } = await granting(context);
      const { env, now } = context;
      const license = await find(env.DB, organizationId, context.params.licenseId!);
      await env.DB.batch([
        logLicense(env.DB, "license_end", license.id, userId, now),
        env.DB.prepare("UPDATE licenses SET ended_at = COALESCE(ended_at, ?2) WHERE id = ?1").bind(license.id, now),
      ]);
      return json(body(await find(env.DB, organizationId, license.id), true));
    },
  },
];
