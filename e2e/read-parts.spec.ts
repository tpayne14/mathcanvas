import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, expectAccessible, fakeRecognition, fakeSpeech, focusBoard, openApp, say } from "./helpers";

/** Reading a word problem one part at a time (roadmap 2.18, Track I step I1). */

const PROBLEM = "Maria buys 3 notebooks at $2.50 each. She pays with a $20 bill. How much change does she get?";
const spoken = (page: Page) => page.evaluate(() => (window as unknown as { __spoken?: string[] }).__spoken ?? []);
const strip = (page: Page) => page.getByTestId("reading-strip");

async function problem(page: Page) {
  await addWithKeyboard(page, { kind: "Text", text: PROBLEM, x: 100, y: 100 });
  await focusBoard(page);
  await page.keyboard.press("ControlOrMeta+A");
}

test.describe("read in parts", () => {
  test("the command box says one part, and the strip's buttons go on, back and again", async ({ page }) => {
    await fakeSpeech(page);
    await openApp(page);
    await problem(page);
    await page.keyboard.press("/");
    await page.keyboard.type("read it in parts");
    await expect(page.getByRole("listbox", { name: "Things to do" }).getByRole("option").first()).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("part-count")).toHaveText("Part 1 of 3");
    await expect.poll(() => spoken(page)).toEqual(["Maria buys 3 notebooks at $2.50 each."]);
    // It waits: nothing more is said by itself.
    await page.waitForTimeout(800);
    expect(await spoken(page)).toHaveLength(1);
    await expect(strip(page).getByRole("button", { name: "Previous part" })).toBeDisabled();
    await strip(page).getByRole("button", { name: "Next part" }).click();
    await expect(page.getByTestId("part-count")).toHaveText("Part 2 of 3");
    await expect.poll(async () => (await spoken(page)).at(-1)).toBe("She pays with a $20 bill.");
    await strip(page).getByRole("button", { name: "Say this part again" }).click();
    await expect
      .poll(async () => (await spoken(page)).slice(-2))
      .toEqual(["She pays with a $20 bill.", "She pays with a $20 bill."]);
    await strip(page).getByRole("button", { name: "Next part" }).click();
    await expect(strip(page).getByRole("button", { name: "Next part" })).toBeDisabled();
    await strip(page).getByRole("button", { name: "Stop reading" }).click();
    await expect(strip(page)).toBeHidden();
  });

  test("by voice: read in parts, next part, go back a part, say that again", async ({ page }) => {
    await fakeRecognition(page);
    await fakeSpeech(page);
    await openApp(page);
    await problem(page);
    const talk = async (words: string) => {
      await page.keyboard.down("Shift");
      await page.keyboard.down("Space");
      await say(page, words);
      await page.keyboard.up("Space");
      await page.keyboard.up("Shift");
      await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
    };
    await talk("read in parts");
    await expect(page.getByTestId("part-count")).toHaveText("Part 1 of 3");
    await talk("next part");
    await expect(page.getByTestId("part-count")).toHaveText("Part 2 of 3");
    await talk("go back a part");
    await expect(page.getByTestId("part-count")).toHaveText("Part 1 of 3");
    await talk("say that again");
    await expect.poll(async () => (await spoken(page)).filter((s) => s.startsWith("Maria")).length).toBe(3);
    await talk("stop");
    await expect(strip(page)).toBeHidden();
  });

  for (const theme of ["light", "dark", "high-contrast"] as const) {
    test(`axe passes with the part controls showing at the largest buttons, ${theme} theme`, async ({
      page,
    }, testInfo) => {
      await fakeSpeech(page);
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
      await problem(page);
      await page.keyboard.press("/");
      await page.keyboard.type("read it in parts");
      await expect(page.getByRole("listbox", { name: "Things to do" }).getByRole("option").first()).toBeVisible();
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("part-count")).toBeVisible();
      await expectAccessible(page, testInfo, `parts-${theme}`);
    });
  }
});
