// The invitation the preview's deploy script writes for the owner (scripts/deploy-api.mjs), against the real tables,
// with the values as Cloudflare's query API takes them: all text.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { INVITE_SQL } from "../../scripts/deploy-api.mjs";
import { accountFor } from "../src/auth/accounts";
import { PROVIDERS } from "../src/auth/providers";
import { newId } from "../src/ids";
import { startWorker } from "./d1";

let made: Awaited<ReturnType<typeof startWorker>>;

beforeAll(async () => {
  made = await startWorker();
});
afterAll(() => made?.mf.dispose());

const DAY = 86_400_000;
const invite = (address: string, now: number) =>
  made.db
    .prepare(INVITE_SQL)
    .bind(newId(), address, String(now), String(now + 14 * DAY))
    .run();
const open = () => made.db.prepare("SELECT COUNT(*) AS n FROM invitations").first<number>("n");

describe("the owner's invitation", () => {
  it("lets them make an account with a space of their own, and isn't written again while it isn't needed", async () => {
    const now = Date.now();
    await invite("owner@example.test", now);
    await invite("owner@example.test", now + DAY);
    expect(await open()).toBe(1);
    // Run out, it is written again.
    await invite("owner@example.test", now + 15 * DAY);
    expect(await open()).toBe(2);
    const account = await accountFor(
      made.db,
      PROVIDERS[0]!,
      { sub: "g-1", email: "Owner@Example.test", email_verified: true, name: "O" },
      now + 15 * DAY,
    );
    expect(account).toHaveProperty("userId");
    expect(await made.db.prepare("SELECT kind FROM organizations").first("kind")).toBe("individual");
    // With an account, no more.
    await invite("owner@example.test", now + 60 * DAY);
    expect(await open()).toBe(2);
  });
});
