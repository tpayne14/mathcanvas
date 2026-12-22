/** The deployed Worker's routes. */
import type { HealthBody } from "../../shared/api";
import { json, type Route } from "./app";
import { authRoutes } from "./routes/auth";
import { classRoutes } from "./routes/classes";
import { invitationRoutes } from "./routes/invitations";
import { memberRoutes } from "./routes/members";
import { peopleRoutes } from "./routes/people";
import { studentRoutes } from "./routes/students";

export const routes: readonly Route[] = [
  { method: "GET", path: "/api/health", handler: () => json({ status: "ok" } satisfies HealthBody) },
  ...authRoutes,
  ...invitationRoutes,
  ...classRoutes,
  ...studentRoutes,
  ...peopleRoutes,
  ...memberRoutes,
];
