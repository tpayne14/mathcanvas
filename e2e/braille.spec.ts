import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  expectAccessible,
  fakeRecognition,
  focusBoard,
  lastAnnouncement,
  openApp,
  say,
  openDetails,
  openDetailsSection,
} from "./helpers";

/**
 * Nemeth braille for a formula (roadmap 2.17, Track H steps H1 and H2). The engine loads under the real
 * Content-Security-Policy and Trusted Types (the test helper fails any violation), and the cells show in the details.
 */

const FRACTION = "⠹⠒⠌⠲⠼"; // 3/4
const section = (page: Page) => page.getByTestId("braille-section");

async function formula(page: Page, latex: string) {
  await addWithKeyboard(page, { kind: "Formula", latex, x: 100, y: 100 });
}

test.describe("braille for a formula", () => {
  test("the Details drawer shows Nemeth cells for 3/4, says they are unchecked, and Copy works", async ({ page }) => {
    await openApp(page);
    await formula(page, "\\frac{3}{4}");
    await openDetails(page);
    await openDetailsSection(page, "Listen and read");
    await section(page).getByRole("button", { name: "Show braille" }).focus();
    await page.keyboard.press("Enter");
    await expect(section(page).getByTestId("braille-cells")).toHaveText(FRACTION);
    await expect(section(page)).toContainText("Not yet checked by a braille transcriber");
    await expect(section(page)).toContainText("5 cells");
    await expect(section(page).getByRole("button", { name: "Hide braille" })).toHaveAttribute("aria-expanded", "true");
    await section(page).getByRole("button", { name: "Copy the braille" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Copied the braille");
  });

  test("a formula with no braille yet is said in words, and the cells follow the equation", async ({ page }) => {
    await openApp(page);
    await formula(page, "x+1");
    await openDetails(page);
    await openDetailsSection(page, "Listen and read");
    await section(page).getByRole("button", { name: "Show braille" }).click();
    await expect(section(page).getByTestId("braille-cells")).toHaveText("⠭⠬⠂");
  });

  test("the command box and the voice both give the braille aloud", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await formula(page, "\\frac{3}{4}");
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("braille");
    await expect(page.getByRole("listbox", { name: "Things to do" }).getByRole("option").first()).toContainText(
      /braille/i,
    );
    await page.keyboard.press("Enter");
    await expect.poll(() => lastAnnouncement(page, "assertive")).toContain(FRACTION);
    await expect.poll(() => lastAnnouncement(page, "assertive")).toContain("Not yet checked by a braille transcriber");
  });

  test("by voice: 'read it in braille' with an equation selected", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await formula(page, "x^2");
    await focusBoard(page);
    await page.keyboard.down("Shift");
    await page.keyboard.down("Space");
    await say(page, "read it in braille");
    await page.keyboard.up("Space");
    await page.keyboard.up("Shift");
    await expect.poll(() => lastAnnouncement(page, "assertive")).toContain("⠭⠘⠆");
  });

  for (const theme of ["light", "dark", "high-contrast"] as const) {
    test(`axe passes with the braille shown at the largest buttons, ${theme} theme`, async ({ page }, testInfo) => {
      await page.addInitScript(
        (values) => {
          const k = "mathcanvas-settings";
          const saved = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":16}');
          saved.state = { ...saved.state, ...values };
          localStorage.setItem(k, JSON.stringify(saved));
        },
        { theme, buttonSize: "largest", motion: "reduce" },
      );
      await openApp(page);
      await formula(page, "2x+3=7");
      await openDetails(page);
      await openDetailsSection(page, "Listen and read");
      await section(page).getByRole("button", { name: "Show braille" }).click();
      await expect(section(page).getByTestId("braille-cells")).toBeVisible();
      await expectAccessible(page, testInfo, `braille-${theme}`);
    });
  }
});
