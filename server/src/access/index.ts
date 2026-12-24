/** The access rules and the loader together: what the rest of the server calls. */
import { loadFacts } from "./load";
import { decide, type AccessRequest, type Actor, type Decision } from "./rules";

export { decide, loadFacts };
export type * from "./rules";

export async function authorize(
  db: D1Database,
  actor: Actor | null,
  request: AccessRequest,
  now = Date.now(),
  owners: readonly string[] = [],
  wording?: string,
): Promise<Decision> {
  if (!actor) return { allowed: false };
  return decide(actor, request, await loadFacts(db, actor, request, now, owners, wording));
}
