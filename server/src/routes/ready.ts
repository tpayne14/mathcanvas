/**
 * For the check after a deploy (scripts/deploy-api.mjs): can the storage be read, and does the visitor's address
 * reach the Worker through the Pages binding? The rate limits on joining and signing in go by that address
 * (CF-Connecting-IP): if Cloudflare didn't pass it on, everyone would share one limit.
 *
 * The caller says which address it believes it has, as a SHA-256, and is told only whether the Worker sees the same
 * one. No address is returned or logged, and nothing stored is told.
 */
import { textField, record } from "../../../shared/api";
import { ApiError, json, type Route } from "../app";
import { hashToken } from "../sessions";

export const readyRoutes: readonly Route[] = [
  {
    method: "POST",
    path: "/api/health/ready",
    async handler({ env, request, body }) {
      const address = request.headers.get("CF-Connecting-IP") ?? "";
      const { success } = await env.SIGN_IN_LIMIT.limit({ key: `ready:${address}` });
      if (!success) throw new ApiError("rate_limited");
      const said = textField(record(body), "address", 64);
      // A table of the newest kind and the picture store: an error here is a 500, which fails the check.
      await env.DB.prepare("SELECT 1 FROM students LIMIT 1").first();
      await env.PICTURES.head("ready-check");
      return json({ status: "ok", visitorAddress: address !== "" && (await hashToken(address)) === said });
    },
  },
];
