import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  boardObjects,
  expectAccessible,
  fakeRecognition,
  fakeSpeech,
  focusBoard,
  lastAnnouncement,
  openApp,
  outlineItems,
  say,
} from "./helpers";

/** The scientific calculator on the board (roadmap 2.15, Track F step F2): added, named, read aloud and drawn. */

type Obj = { type: string; angle?: string; lines: { expr: string; result: string }[]; input?: string };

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
    await page.getByRole("combobox", { name: "What would you like to do?" }).fill("add a calculator");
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

const details = (page: Page) => page.getByTestId("calculator-details");
const key = (page: Page, name: string) => details(page).getByRole("button", { name, exact: true });
const calcObject = async (page: Page): Promise<Obj> =>
  ((await boardObjects(page)) as unknown as Obj[])[0] ?? { type: "none", lines: [] };

test.describe("calculating", () => {
  test("the text field: type a sum, Enter works it out, and the board and read-aloud show it", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Calculator", x: 200, y: 200 });
    await page.getByRole("textbox", { name: "Sum to work out" }).fill("2π(3+4)");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await calcObject(page)).lines).toEqual([{ expr: "2π(3+4)", result: "43.98229715" }]);
    await expect(details(page).getByTestId("calculator-lines")).toContainText("2π(3+4) = 43.98229715");
    await expect(page.locator('[data-part="calculator-line"]').first()).toContainText("= 43.98229715");
    await page.getByRole("textbox", { name: "Sum to work out" }).fill("1/0");
    await page.keyboard.press("Enter");
    await expect(details(page).getByTestId("calculator-problem")).toHaveText("Can't divide by zero");
    expect((await calcObject(page)).lines).toHaveLength(1);
  });

  test("the keys: every key is a labelled button, and Undo takes a press back", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Calculator", x: 200, y: 200 });
    for (const name of ["3", "times", "4", "equals"]) await key(page, name).click();
    await expect.poll(async () => (await calcObject(page)).lines).toEqual([{ expr: "3×4", result: "12" }]);
    await expect.poll(() => lastAnnouncement(page)).toBe("3 times 4 equals 12");
    for (const name of ["plus", "5", "equals"]) await key(page, name).click();
    await expect.poll(async () => (await calcObject(page)).lines.map((l) => l.result)).toEqual(["12", "17"]);
    await key(page, "DEG, in degrees, press to switch").click();
    await expect.poll(async () => (await calcObject(page)).angle).toBe("radians");
    await page.keyboard.press("ControlOrMeta+Z");
    await expect.poll(async () => (await calcObject(page)).angle).toBe("degrees");
    await key(page, "AC, clear everything").click();
    await expect.poll(async () => (await calcObject(page)).lines).toEqual([]);
  });

  test("by voice: calculate adds a calculator if there is none, and works out what is said", async ({ page }) => {
    await fakeRecognition(page);
    await fakeSpeech(page);
    await openApp(page);
    await focusBoard(page);
    await page.keyboard.down("Shift");
    await page.keyboard.down("Space");
    await say(page, "calculate 3 times 4");
    await page.keyboard.up("Space");
    await page.keyboard.up("Shift");
    await expect.poll(async () => (await calcObject(page)).lines).toEqual([{ expr: "3 × 4", result: "12" }]);
    await page.keyboard.down("Shift");
    await page.keyboard.down("Space");
    await say(page, "compute the sine of 30 degrees");
    await page.keyboard.up("Space");
    await page.keyboard.up("Shift");
    await expect.poll(async () => (await calcObject(page)).lines.map((l) => l.result)).toEqual(["12", "0.5"]);
    await expect.poll(() => lastAnnouncement(page)).toBe("sin(30) equals 0.5");
  });
});
