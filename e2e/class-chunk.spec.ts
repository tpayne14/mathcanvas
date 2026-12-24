// docs/phase3-plan.md, section 2: the class area is loaded on demand, so the board downloads none of src/class.
import { openApp } from "./helpers";
import { expect, test } from "./test";

test("a visit to / downloads no src/class chunk", async ({ page, context }) => {
  const paths: string[] = [];
  context.on("request", (request) => paths.push(new URL(request.url()).pathname));
  await openApp(page);
  await page.waitForLoadState("networkidle");
  // Chunks holding src/class are named for it (vite.config.ts).
  const classChunks = () => paths.filter((path) => path.startsWith("/assets/class-"));
  expect(classChunks()).toEqual([]);
  // The check can see them: the class area is one.
  await page.goto("/class");
  await expect(page.getByRole("heading", { name: "Classes aren't available here yet" })).toBeVisible();
  expect(classChunks().length).toBeGreaterThan(0);
});
