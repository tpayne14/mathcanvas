import { expect, test } from "./test";
import {
  addWithKeyboard,
  boardObjects,
  expectAccessible,
  fakeSpeech,
  focusBoard,
  openApp,
  outlineItems,
} from "./helpers";

/** The scientific calculator on the board (roadmap 2.15, Track F step F2): added, named, read aloud and drawn. */

type Obj = { type: string; angle?: string; lines?: unknown[]; input?: string };

test.describe("the calculator object", () => {
  test("Add object → Calculator puts an empty one on the board, named and read aloud", async ({ page }, testInfo) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Calculator", x: 200, y: 200 });
    const [calc] = (await boardObjects(page)) as unknown as Obj[];
    expect(calc).toMatchObject({ type: "calculator", angle: "degrees", lines: [], input: "" });
    await expect(outlineItems(page).first()).toContainText("Calculator");
    await expect(page.locator('[data-part="calculator-input"]')).toBeVisible();
    await expect(page.getByTestId("key-hint")).toContainText("Enter");
    await expectAccessible(page, testInfo, "calculator-added");
  });

  test("the command box adds one, and Read board says what it is", async ({ page }) => {
    await fakeSpeech(page);
    await openApp(page);
    await focusBoard(page);
    await page.getByRole("combobox", { name: "What do you want to do?" }).fill("add a calculator");
    await expect(page.getByRole("listbox", { name: "Things to do" }).getByRole("option").first()).toBeVisible();
    await page.keyboard.press("Enter");
    await expect.poll(async () => ((await boardObjects(page)) as unknown as Obj[]).length).toBe(1);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Read board" }).focus();
    await page.keyboard.press("Enter");
    await expect
      .poll(async () =>
        (await page.evaluate(() => (window as unknown as { __spoken?: string[] }).__spoken ?? [])).join(" "),
      )
      .toContain("Calculator, no lines yet");
  });
});
