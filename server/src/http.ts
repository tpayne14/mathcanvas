/** What handlers share: the signed-in actor, and asking the access rules. */
import { authorize, type AccessRequest, type Actor } from "./access";
import { ApiError, type RouteContext } from "./app";
import { ownerEmails } from "./env";

/** The signed-in teacher or aide. A student's session is answered as a refusal is. */
export async function requireUser({ requireSession }: RouteContext): Promise<string> {
  const { actor } = await requireSession();
  if (actor.kind !== "user") throw new ApiError("not_found");
  return actor.userId;
}

/** Refusals look exactly like "no such thing". */
export async function requireAccess(context: RouteContext, request: AccessRequest): Promise<Actor> {
  const { actor } = await context.requireSession();
  const decision = await authorize(context.env.DB, actor, request, context.now, ownerEmails(context.env));
  if (!decision.allowed) throw new ApiError("not_found");
  return actor;
}
