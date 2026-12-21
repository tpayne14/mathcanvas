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
  openDetails,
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

async function seedSettings(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((values) => {
    const key = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":6}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(key, JSON.stringify(saved));
  }, state);
}

const details = (page: Page) => page.getByTestId("calculator-details");
const key = (page: Page, name: string) => details(page).getByRole("button", { name, exact: true });
const calcObject = async (page: Page): Promise<Obj> =>
  ((await boardObjects(page)) as unknown as Obj[])[0] ?? { type: "none", lines: [] };

test.describe("calculating", () => {
  test("the text field: type a sum, Enter works it out, and the board and read-aloud show it", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Calculator", x: 200, y: 200 });
    await openDetails(page);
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
    // The keys are for motor needs (item 38): Big keys (or scanning, dwell) shows them.
    await seedSettings(page, { mathKeyboard: "big" });
    await openApp(page);
    await addWithKeyboard(page, { kind: "Calculator", x: 200, y: 200 });
    await openDetails(page);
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

test.describe("typing on the board (item 52)", () => {
  test("Enter opens a math field on the calculator; 2+3*4 shows 14 as it is typed and Enter works it out", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Calculator", x: 400, y: 300 });
    // No motor setting: the keys are not in Details, everyone types in the field.
    await expect(details(page).getByRole("group", { name: "Numbers" })).toHaveCount(0);
    await page.mouse.dblclick(450, 330);
    const field = page.getByTestId("calculator-math");
    await expect(field).toBeVisible();
    await page.keyboard.type("2+3*4");
    await expect(page.getByTestId("calculator-preview")).toHaveText("= 14");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await calcObject(page)).lines).toEqual([{ expr: "2+3×4", result: "14" }]);
    await expect(page.locator('[data-part="calculator-line"]').first()).toContainText("= 14");
    // Fractions and roots read as math, and Undo takes the sum back.
    await page.keyboard.type("1/2");
    await page.keyboard.press("Escape");
    await expect(field).toHaveCount(0);
    await expect.poll(async () => (await calcObject(page)).input).toBe("(1)÷(2)");
    await page.keyboard.press("ControlOrMeta+Z");
    await expect.poll(async () => (await calcObject(page)).input).toBe("");
  });

  test("a sum the calculator can't do says why and stays in the field", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Calculator", x: 400, y: 300 });
    await page.mouse.dblclick(450, 330);
    await expect(page.getByTestId("calculator-math")).toBeVisible();
    await page.keyboard.type("1/0");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("calculator-preview")).toHaveText("Can't divide by zero");
    expect((await calcObject(page)).lines).toHaveLength(0);
  });

  test("T45: the history is typeset math, and the arrow keys go through earlier sums and back to a blank field", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Calculator", x: 400, y: 300 });
    await page.mouse.dblclick(450, 330);
    const field = page.getByTestId("calculator-math");
    await expect(field).toBeVisible();
    await page.keyboard.type("2+3*4");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await calcObject(page)).lines.length).toBe(1);
    await page.keyboard.type("1/2");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await calcObject(page)).lines.length).toBe(2);
    // Each finished sum is typeset, with MathLive's own markup like the input, not plain text.
    const rows = page.getByTestId("calculator-history-row");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(1).locator(".mc-equation .ML__base").first()).toBeVisible();
    await expect(rows.nth(1)).toContainText("÷");
    // Up: the newest sum, then the one before; stops at the oldest.
    const text = () => field.evaluate((el) => (el as unknown as { value: string }).value);
    await page.keyboard.press("ArrowUp");
    await expect.poll(text).toContain("div");
    await page.keyboard.press("ArrowUp");
    await expect.poll(text).toContain("2+3");
    await page.keyboard.press("ArrowUp");
    await expect.poll(text).toContain("2+3");
    // Down: forward again, and past the newest it is blank.
    await page.keyboard.press("ArrowDown");
    await expect.poll(text).toContain("div");
    await page.keyboard.press("ArrowDown");
    await expect.poll(text).toBe("");
    await page.keyboard.press("ArrowDown");
    await expect.poll(text).toBe("");
  });
});
