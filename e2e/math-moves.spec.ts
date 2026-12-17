import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { fakeRecognition, fakeSpeech, lastAnnouncement, openApp, say, typeMath } from "./helpers";

/** Moving through an equation, spoken (roadmap 2.16, Track G step G1): what a math field says is plain words. */

/** What the field's live regions say now. */
const said = (page: Page) =>
  page.evaluate(() => {
    const f = document.querySelector("dialog math-field") as HTMLElement;
    return [...f.shadowRoot!.querySelectorAll("[aria-live]")]
      .map((e) => e.textContent ?? "")
      .join(" ")
      .trim();
  });

test.describe("moving through an equation", () => {
  test("every announcement is plain words, and names each part as the cursor enters and leaves it", async ({
    page,
  }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Add object" }).click();
    const dialog = page.getByRole("dialog", { name: "Add object" });
    await dialog.getByRole("radio", { name: "Formula", exact: true }).click();
    await typeMath(page, dialog.locator("math-field"), "\\frac{3}{4}+x^2+\\sqrt{5}");
    const heard: string[] = [];
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press("ArrowLeft");
      await expect.poll(() => said(page)).not.toMatch(/[<>]/);
      heard.push(await said(page));
    }
    const all = heard.join(" | ");
    for (const part of ["radicand", "square root", "superscript", "denominator", "numerator"])
      expect(all, part).toContain(part);
    expect(all).not.toMatch(/mark name|break time/);
  });
});

test.describe("asking where you are", () => {
  async function inDenominator(page: Page) {
    await openApp(page);
    await page.getByRole("button", { name: "Add object" }).click();
    const dialog = page.getByRole("dialog", { name: "Add object" });
    await dialog.getByRole("radio", { name: "Formula", exact: true }).click();
    await typeMath(page, dialog.locator("math-field"), "\\frac{3}{4}+\\sqrt{5}");
    // Left through the root, its plus, and into the denominator.
    for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowLeft");
    return dialog;
  }
  const WHOLE = /The whole formula: .*three quarter.*square root of 5/;

  test("Alt + W says the part, and the whole formula", async ({ page }) => {
    await fakeSpeech(page);
    await inDenominator(page);
    await page.keyboard.press("Alt+W");
    await expect.poll(() => lastAnnouncement(page, "assertive")).toMatch(WHOLE);
    await expect.poll(() => lastAnnouncement(page, "assertive")).toMatch(/^You are in 4/);
    expect(await lastAnnouncement(page, "assertive")).not.toMatch(/[<>]/);
  });

  test("the Where am I button does the same", async ({ page }) => {
    await fakeSpeech(page);
    const dialog = await inDenominator(page);
    await dialog.getByRole("button", { name: /^Read out where the cursor is in / }).click();
    await expect.poll(() => lastAnnouncement(page, "assertive")).toMatch(WHOLE);
    await expect.poll(() => lastAnnouncement(page, "assertive")).toMatch(/^You are in 4/);
  });

  test("saying it does the same", async ({ page }) => {
    await fakeRecognition(page);
    await fakeSpeech(page);
    await inDenominator(page);
    await page.keyboard.down("Shift");
    await page.keyboard.down("Space");
    await say(page, "where am I");
    await page.keyboard.up("Space");
    await page.keyboard.up("Shift");
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^You are in 4.*The whole formula/);
  });
});
