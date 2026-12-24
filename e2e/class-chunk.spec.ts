// docs/phase3-plan.md, section 2: the class area is loaded on demand, so the board downloads none of src/class.
import { openApp } from "./helpers";
import { expect, test } from "./test";

test("a visit to / downloads no src/class chunk", async ({ page, context }) => {
  const scripts: { path: string; content: Promise<string> }[] = [];
  context.on("response", (response) => {
    const { pathname } = new URL(response.url());
    if (pathname.endsWith(".js")) scripts.push({ path: pathname, content: response.text().catch(() => "") });
  });
  // Two signs, so the test doesn't lean on how the build names or splits its files: chunks holding src/class are
  // named for it (vite.config.ts), and the class area's own markup is in whatever file holds it.
  const fromClass = async () => {
    const found = [];
    for (const { path, content } of scripts) {
      if (path.startsWith("/assets/class-") || (await content).includes("data-class-area")) found.push(path);
    }
    return found;
  };
  await openApp(page);
  await page.waitForLoadState("networkidle");
  expect(scripts.length).toBeGreaterThan(0);
  expect(await fromClass()).toEqual([]);
  // The check can see them: the class area is one.
  await page.goto("/class");
  await expect(page.getByRole("heading", { name: "Classes aren't available here yet" })).toBeVisible();
  expect((await fromClass()).length).toBeGreaterThan(0);
});

// The test link: built without VITE_CLASSES, so the board offers no classes until they are switched on.
test("the board's menu has no Classes item in a build that doesn't ask for it", async ({ page }) => {
  await openApp(page);
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  const menu = page.getByTestId("main-menu");
  await expect(menu.getByRole("button", { name: "Settings", exact: true })).toBeVisible();
  await expect(menu.getByRole("button", { name: "Classes" })).toHaveCount(0);
});
