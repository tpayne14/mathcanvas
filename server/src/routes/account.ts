/** Deleting one's own account (account.ts). */
import { deleteAccount } from "../account";
import { json, type Route } from "../app";
import { retryCleanups } from "../boards";
import { requireUser } from "../http";
import { classesOf, disconnect } from "../liveRooms";
import { CLEARED_SESSION_COOKIE } from "../sessions";

export const accountRoutes: readonly Route[] = [
  {
    // Only ever the account signed in: nothing in the request says whose.
    method: "DELETE",
    path: "/api/me",
    async handler(context) {
      const userId = await requireUser(context);
      const who = { role: "staff", id: userId } as const;
      const classes = await classesOf(context.env.DB, who);
      await deleteAccount(context.env.DB, userId, context.now);
      await disconnect(context.env, who, classes);
      await retryCleanups(context.env, 40);
      return json({ status: "ok" }, 200, { "Set-Cookie": CLEARED_SESSION_COOKIE });
    },
  },
];
