// docs/pm/phase3-handoff.md, step O1: a board saved online opens with no internet, and nothing the server said is in
// any cache. Runs only under playwright.offline.config.ts, against a build that has the service worker.
import type { Page } from "@playwright/test";
import { button, expect, heading, signedIn, test } from "./helpers";

async function saved(page: Page) {
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(page.getByTestId("save-status")).toContainText("Saved online.", { timeout: 20_000 });
  await page.keyboard.press("Escape");
}

const opened = (page: Page) => expect(page.getByRole("button", { name: "Shapes" })).toBeEnabled({ timeout: 30_000 });

async function write(page: Page, words: string, y: number) {
  await page.getByRole("button", { name: "Text", exact: true }).click();
  await page.mouse.click(420, y);
  await page.keyboard.type(words);
  await page.keyboard.press("Escape");
  await expect(page.locator(".mc-objects > [data-object-id]").filter({ hasText: words }).first()).toBeAttached();
}

test("a teacher's board reloads with no internet, and no reply from the server is kept", async ({
  page,
  context,
  people,
}) => {
  await signedIn(page, people, "staff");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.goto("/class/boards");
  await expect(heading(page, "My boards")).toBeVisible();
  await button(page, "New board").click();
  const dialog = page.getByRole("dialog", { name: "New board" });
  await dialog.getByRole("textbox", { name: "Board name" }).fill("Offline");
  await dialog.getByRole("button", { name: "Make it" }).click();
  await expect(page).toHaveURL(/\/class\/board\//);
  await opened(page);
  await write(page, "made online", 300);
  await saved(page);

  await context.setOffline(true);
  await page.reload();
  await opened(page);
  await expect(page.locator("#canvas-region")).toContainText("made online");
  await write(page, "made with no internet", 420);
  await page.reload();
  await opened(page);
  await expect(page.locator("#canvas-region")).toContainText("made with no internet");

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await saved(page);

  const kept = await page.evaluate(async () => {
    const found: string[] = [];
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) found.push(new URL(request.url).pathname);
    }
    return found;
  });
  expect(kept.length).toBeGreaterThan(30);
  expect(kept.filter((path) => path === "/api" || path.startsWith("/api/") || path.startsWith("/class"))).toEqual([]);
});
