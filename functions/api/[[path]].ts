/**
 * Cloudflare Pages Function for /api and everything under it: passes the request to the API Worker over the `API`
 * service binding, so the page only ever talks to its own address. With no binding (production, until the owner adds
 * one) there is no server: 404, and the free app works as it always has.
 *
 * Every file under functions/ becomes a route, so tests for this live in server/test.
 */
import { API_HEADERS, errorBody } from "../../shared/api";

interface Context {
  request: Request;
  env: { API?: { fetch(request: Request): Promise<Response> } };
}

export function onRequest({ request, env }: Context): Response | Promise<Response> {
  if (env.API) return env.API.fetch(request);
  return new Response(JSON.stringify(errorBody("not_found")), {
    status: 404,
    headers: { ...API_HEADERS, "Content-Type": "application/json" },
  });
}
