/** The deployed Worker's routes. B1 has only the health check: there is no way to sign in yet. */
import type { HealthBody } from "../../shared/api";
import { json, type Route } from "./app";

export const routes: readonly Route[] = [
  { method: "GET", path: "/api/health", handler: () => json({ status: "ok" } satisfies HealthBody) },
];
