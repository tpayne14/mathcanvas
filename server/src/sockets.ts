/**
 * Opening a live socket (docs/pm/phase3-handoff.md, step L1a). The route has already asked the access rules; here is
 * what every socket needs besides: an upgrade, and the site's own Origin. A socket isn't covered by SameSite, so
 * without that check another site could open one with the person's cookie. The room is given ids only, never the
 * request (and so never the cookie).
 */
import { ApiError, type RouteContext } from "./app";
import type { BoardRoom } from "./boardRoom";

/** Refused like "no such thing". */
export function requireUpgrade({ request, url }: RouteContext): void {
  if (
    request.method !== "GET" ||
    request.headers.get("Upgrade")?.toLowerCase() !== "websocket" ||
    request.headers.get("Origin") !== url.origin
  )
    throw new ApiError("not_found");
}

export function openSocket(room: DurableObjectStub<BoardRoom>, layer: "work" | "marks" | "help", who: string) {
  return room.fetch(`https://room/live?${new URLSearchParams({ layer, who })}`, {
    headers: { Upgrade: "websocket" },
  });
}
