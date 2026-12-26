// docs/pm/phase3-handoff.md, step O1: the app opens and reloads with no internet. Runs only under
// playwright.offline.config.ts, against a build that has the service worker.
import { readdir, readFile, writeFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { addWithKeyboard, expectAccessible, mathOnBoard, openApp } from "./helpers";
import { expect, test } from "./test";

const WORKER = "dist-offline/sw.js";

/** Waits until the files are kept, then opens the page again so the service worker is the one answering. */
async function kept(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await expect(page.getByRole("button", { name: "Shapes" })).toBeEnabled({ timeout: 30_000 });
}

/** The path of every address in every cache. */
const cached = (page: Page) =>
  page.evaluate(async () => {
    const found: string[] = [];
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) found.push(new URL(request.url).pathname);
    }
    return found;
  });

test("after one visit, the app opens and reloads with no internet, and keeps what is made", async ({
  page,
  context,
}) => {
  await openApp(page);
  await addWithKeyboard(page, { kind: "Text", text: "Before the internet went" });
  await kept(page);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("button", { name: "Shapes" })).toBeEnabled({ timeout: 30_000 });
  await expect(page.locator("#canvas-region")).toContainText("Before the internet went");

  // The board works: the math engine, and something new that is kept.
  await addWithKeyboard(page, { kind: "Formula", latex: "\\frac{1}{2}" });
  await expect(mathOnBoard(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Pen", exact: true }).click();
  await page.mouse.move(500, 500);
  await page.mouse.down();
  await page.mouse.move(650, 560, { steps: 8 });
  await page.mouse.up();
  const objects = page.locator(".mc-objects > [data-object-id]");
  await expect(objects).toHaveCount(3);
  await page.reload();
  await expect(objects).toHaveCount(3);
  await expect(mathOnBoard(page).locator(".ML__latex")).toBeVisible();
});

test("every file of the build is kept, so nothing loaded later is missing, and nothing else", async ({ page }) => {
  await openApp(page);
  await kept(page);
  const files = (await readdir("dist-offline", { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath}/${entry.name}`.replace(/^.*?dist-offline/, ""))
    // The headers file, the worker itself, older font files no browser with service workers asks for, and the class
    // bench's own page of question boxes.
    .filter((path) => !/^\/(_headers|sw\.js|e2e-class\/)|\.woff$/.test(path));
  const paths = await cached(page);
  expect(files.length).toBeGreaterThan(30);
  expect([...new Set(paths)].sort()).toEqual(expect.arrayContaining(files.sort()));
  expect(paths.filter((path) => path.startsWith("/api"))).toEqual([]);
  // Only files of the build, and the copy of the page for /join.
  expect(paths.filter((path) => path !== "/join" && !files.includes(path) && !path.startsWith("/e2e-class/"))).toEqual(
    [],
  );
});

test("the class and joining pages open with no internet, the joining page still allowed the camera", async ({
  page,
  context,
}) => {
  await openApp(page);
  await kept(page);
  await context.setOffline(true);
  const joining = await page.goto("/join");
  expect(joining!.fromServiceWorker()).toBe(true);
  expect(joining!.headers()["permissions-policy"]).toContain("camera=(self)");
  expect(joining!.headers()["content-security-policy"]).toContain("default-src 'self'");
  await expect(page.locator("[data-class-area]")).toBeVisible();
  const classes = await page.goto("/class/boards");
  expect(classes!.headers()["permissions-policy"]).toContain("camera=()");
  await expect(page.locator("[data-class-area]")).toBeVisible();
  // The server is never answered from the device.
  await expect(page.goto("/api/me")).rejects.toThrow(/ERR_INTERNET_DISCONNECTED/);
});

test("a new version is offered quietly, and used only when Reload is pressed", async ({ page, context }, testInfo) => {
  const built = await readFile(WORKER, "utf8");
  try {
    await openApp(page);
    await kept(page);
    const notice = page.getByTestId("update-notice");
    await expect(notice).toBeEmpty();
    await page.evaluate(() => Object.assign(window, { sameLoad: true }));
    const same = () => page.evaluate(() => "sameLoad" in window);
    const focused = () => page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80));
    const focusBefore = await focused();

    // A newer version on the server: any change to the worker's bytes is one.
    await writeFile(WORKER, `${built}\n// a newer version`);
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update());
    await expect(notice).toContainText("A new version of MathCanvas is ready. Reload to use it.");
    expect(await focused()).toBe(focusBefore);
    expect(await same()).toBe(true);
    const reload = notice.getByRole("button", { name: "Reload" });
    for (const button of await notice.getByRole("button").all()) {
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    for (const theme of ["light", "dark", "high-contrast"]) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      await expectAccessible(page, testInfo, `update-notice-${theme}`);
    }

    // With another tab open it waits, and says why.
    const other = await context.newPage();
    await other.goto("/");
    await reload.click();
    await expect(notice).toContainText("Close your other MathCanvas tabs, then press Reload.");
    expect(await same()).toBe(true);
    await other.close();

    await reload.focus();
    const reloaded = page.waitForEvent("load");
    await page.keyboard.press("Enter");
    await reloaded;
    expect(await same()).toBe(false);
    await expect(page.getByRole("button", { name: "Shapes" })).toBeEnabled({ timeout: 30_000 });
    await expect(page.getByTestId("update-notice")).toBeEmpty();
  } finally {
    await writeFile(WORKER, built);
  }
});
