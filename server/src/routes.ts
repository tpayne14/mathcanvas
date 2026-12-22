/** The deployed Worker's routes. */
import type { HealthBody } from "../../shared/api";
import { json, type Route } from "./app";
import { authRoutes } from "./routes/auth";
import { invitationRoutes } from "./routes/invitations";

export const routes: readonly Route[] = [
  { method: "GET", path: "/api/health", handler: () => json({ status: "ok" } satisfies HealthBody) },
  ...authRoutes,
  ...invitationRoutes,
];
