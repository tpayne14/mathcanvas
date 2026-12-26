import { expect, test } from "./test";
import { boardPanel, boardPanelButton, openSettings, openShell } from "./helpers";
import { findLayoutProblems } from "../scripts/check-overlap.mjs";
import type { Page } from "@playwright/test";

/**
 * The layout check (docs/phase3-plan.md section 6) on the board itself, with the Board panel shut and open, at the
 * plan's window sizes, every text size from 100% to 200% and every button size, also with the pen in hand (its color
 * swatches showing): nothing overlaps, is cut off or is
 * out of reach. Where the floating rows run out of room they become two trays that scroll (useCramped).
 */
const WINDOWS = [
  [360, 640],
  [768, 1024],
  [1024, 768],
  [1280, 720],
  [1366, 768],
  [1366, 600],
] as const;

async function settings(page: Page, values: object) {
  await page.addInitScript((state) => {
    localStorage.setItem("mathcanvas-settings", JSON.stringify({ state, version: 16 }));
  }, values);
}

async function openPanel(page: Page) {
  const button = boardPanelButton(page);
  if (await button.isVisible()) await button.click();
  else {
    // A portrait phone has the Board panel's button in Settings.
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("group", { name: "Panels" }).getByRole("button", { name: "Board panel" }).click();
  }
  await expect(boardPanel(page)).toBeVisible();
}

for (const [width, height] of WINDOWS)
  for (const textScale of [1, 1.5, 2])
    for (const buttonSize of ["compact", "accessible", "largest"])
      test(`the board fits at ${width}x${height}, text ${textScale * 100}%, ${buttonSize}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await settings(page, { textScale, buttonSize });
        await openShell(page);
        await expect.poll(() => findLayoutProblems(page), { message: "panel shut" }).toEqual([]);
        await page.getByRole("navigation", { name: "Tools" }).getByRole("button", { name: "Pen" }).click();
        await expect(page.getByRole("button", { name: /, chosen$/ }).first()).toBeAttached();
        await expect.poll(() => findLayoutProblems(page), { message: "pen in hand" }).toEqual([]);
        await openPanel(page);
        await expect.poll(() => findLayoutProblems(page), { message: "panel open" }).toEqual([]);
      });

test("at 1366x768, 200% text and Largest buttons, the keyboard reaches every tool in the dock", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await settings(page, { textScale: 2, buttonSize: "largest" });
  await openShell(page);
  await openPanel(page);
  const tools = page.getByRole("navigation", { name: "Tools" }).getByRole("button");
  const count = await tools.count();
  expect(count).toBeGreaterThanOrEqual(10);
  await tools.first().focus();
  for (let i = 0; i < count; i++) {
    const tool = tools.nth(i);
    await expect(tool).toBeFocused();
    await expect(tool).toBeInViewport({ ratio: 0.99 });
    await page.keyboard.press("Tab");
  }
});

test("on a small window with the largest sizes, Settings still opens whole and can turn them down", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await settings(page, { textScale: 2, buttonSize: "largest" });
  await openShell(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const panel = page.getByRole("group", { name: "Text, buttons and view" });
  await expect(panel).toBeInViewport({ ratio: 0.99 });
  const largest = panel.getByRole("checkbox", { name: "Largest (64 px)" });
  await largest.click();
  await expect(largest).not.toBeChecked();
});

/** What is wrong inside a panel's own controls (what an open panel lies over isn't its overlap). */
const inside = async (page: Page) =>
  ((await findLayoutProblems(page)) as string[]).filter((p) =>
    /^(spills out|cut off|button holds|text under|too small|field cuts|ellipsized|off the side|out of reach)/.test(p),
  );

for (const textScale of [1, 1.5, 2])
  for (const buttonSize of ["compact", "accessible", "largest"])
    test(`Settings' switches hold their words at 360x640, text ${textScale * 100}%, ${buttonSize}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 640 });
      await settings(page, { textScale, buttonSize });
      await openShell(page);
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await expect(page.getByRole("switch", { name: "Accessible sizes" })).toBeVisible();
      await expect.poll(() => inside(page), { message: "the panel from the top bar" }).toEqual([]);
      await page.keyboard.press("Escape");
      const dialog = await openSettings(page, "Look and text");
      await expect(dialog.getByRole("switch", { name: "Accessible sizes" })).toBeVisible();
      await expect.poll(() => findLayoutProblems(page), { message: "the Settings dialog" }).toEqual([]);
    });
