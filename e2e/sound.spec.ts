import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  expectAccessible,
  fakeSpeech,
  openApp,
  openSettings,
  openDetails,
  openDetailsSection,
} from "./helpers";

const listen = (page: Page) => page.getByTestId("graph-sound");
const spoken = (page: Page) => page.evaluate(() => (window as unknown as { __spoken?: string[] }).__spoken ?? []);

test.describe("graph sounds", () => {
  test.beforeEach(async ({ page }) => {
    await fakeSpeech(page);
  });

  test("a function plays from left to right with a playhead on the graph, and the same button stops it", async ({
    page,
  }, testInfo) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x^2-4" });
    await openDetails(page);
    await openDetailsSection(page, "Listen and read", { optional: true });
    await expect(listen(page)).toBeVisible();
    // Nothing plays until it's asked for.
    await expect(page.getByTestId("graph-cursor")).toHaveCount(0);
    await expectAccessible(page, testInfo, "graph-sound");

    await listen(page).getByRole("button", { name: "Play function 1" }).click();
    const stop = listen(page).getByRole("button", { name: "Stop function 1" });
    await expect(stop).toBeVisible();
    // The playhead crosses the graph: a guide line, and a ring wherever the curve is in view.
    await expect(page.getByTestId("graph-cursor")).toBeVisible();
    await expect(page.getByTestId("graph-cursor-point")).toBeVisible();
    await stop.click();
    await expect(listen(page).getByRole("button", { name: "Play function 1" })).toBeVisible();
    await expect(page.getByTestId("graph-cursor")).toHaveCount(0);
  });

  test("it stops by itself after the length chosen in Settings", async ({ page }) => {
    await openApp(page);
    await openSettings(page, "Graph sounds");
    await page.getByRole("radio", { name: "2 seconds (quick)" }).check();
    await page.getByRole("button", { name: "Close settings" }).click();
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x" });
    const started = Date.now();
    await openDetails(page);
    await openDetailsSection(page, "Listen and read", { optional: true });
    await listen(page).getByRole("button", { name: "Play function 1" }).click();
    await expect(listen(page).getByRole("button", { name: "Stop function 1" })).toBeVisible();
    await expect(listen(page).getByRole("button", { name: "Play function 1" })).toBeVisible({ timeout: 6000 });
    expect(Date.now() - started).toBeGreaterThan(1500);
  });

  test("arrow keys step along a curve, hearing, seeing and saying each point", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x^2-4" });
    const explore = listen(page).getByRole("slider", { name: "Explore function 1" });
    await openDetails(page);
    await openDetailsSection(page, "Listen and read", { optional: true });
    await explore.focus();
    await expect(explore).toHaveAttribute("aria-valuetext", "x is 0, y is -4");
    await expect(page.getByTestId("graph-cursor-point")).toBeVisible();

    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(explore).toHaveAttribute("aria-valuetext", "x is 2, y is 0, on the x-axis");
    await expect(listen(page).getByTestId("graph-explore-point")).toHaveText("x is 2, y is 0, on the x-axis");
    await expect.poll(async () => (await spoken(page)).at(-1)).toBe("x is 2, y is 0, on the x-axis");
    // The reading strip stays away: the point is already on screen.
    await expect(page.getByTestId("reading-strip")).toHaveCount(0);

    await page.keyboard.press("End");
    await expect(explore).toHaveAttribute("aria-valuetext", "x is 10, y is 96, above the view");
    await expect(page.getByTestId("graph-cursor-point")).toHaveCount(0);

    // Turned off, points are no longer said (a screen reader reads the slider anyway).
    const sayPoints = listen(page).getByRole("switch", { name: /Say each point aloud/ });
    await expect(sayPoints).toHaveAttribute("aria-checked", "true");
    await sayPoints.click();
    const before = (await spoken(page)).length;
    await openDetails(page);
    await openDetailsSection(page, "Listen and read", { optional: true });
    await explore.focus();
    await page.keyboard.press("Home");
    await expect(explore).toHaveAttribute("aria-valuetext", "x is -10, y is 96, above the view");
    expect((await spoken(page)).length).toBe(before);

    // Leaving the slider takes the marker away.
    await page.keyboard.press("Tab");
    await expect(page.getByTestId("graph-cursor")).toHaveCount(0);
  });

  test("a circle's top and bottom are both found, and x = … is explored from bottom to top", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "x^2+y^2=25" });
    const explore = listen(page).getByRole("slider", { name: "Explore function 1" });
    await openDetails(page);
    await openDetailsSection(page, "Listen and read", { optional: true });
    await explore.focus();
    for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
    await expect(explore).toHaveAttribute("aria-valuetext", "x is 3, y is -4 or 4");
    await expect(page.getByTestId("graph-cursor-point")).toHaveCount(2);

    await addWithKeyboard(page, { kind: "Graph", latex: "x=y^2" });
    const sideways = listen(page).getByRole("slider", { name: "Explore function 1, bottom to top" });
    await sideways.focus();
    await page.keyboard.press("ArrowRight");
    await expect(sideways).toHaveAttribute("aria-valuetext", "y is 1, x is 1");
  });

  test("a number line plays from left to right, with its answer written under the button, and the button stops it", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Number line", latex: "x>3" });
    await expect(page.locator("#details-region")).toContainText("Number line");
    await openDetails(page);
    await openDetailsSection(page, "Listen and read", { optional: true });
    await expect(listen(page)).toBeVisible();
    await expect(listen(page).getByTestId("number-line-words")).toContainText("Open circle at 3");
    await listen(page).getByRole("button", { name: "Play function 1" }).click();
    await expect(listen(page).getByRole("button", { name: "Stop function 1" })).toBeVisible();
    await listen(page).getByRole("button", { name: "Stop function 1" }).click();
    await expect(listen(page).getByRole("button", { name: "Play function 1" })).toBeVisible();
    // It stops by itself at the end.
    await listen(page).getByRole("button", { name: "Play function 1" }).click();
    await expect(listen(page).getByRole("button", { name: "Play function 1" })).toBeVisible({ timeout: 15_000 });
  });
});
