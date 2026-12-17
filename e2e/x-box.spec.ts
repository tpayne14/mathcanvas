import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  boardObjects,
  expectAccessible,
  fakeRecognition,
  focusBoard,
  lastAnnouncement,
  openApp,
  openSettings,
  say,
  selectedIds,
} from "./helpers";

/** The guided X-box (roadmap 2.10, Track B step B3): factoring x² + 5x + 6 with taps, keys, voice and switches. */

type Box = {
  id: string;
  type: "xbox";
  a: number;
  b: number;
  c: number;
  entries: Record<string, number>;
  equation?: string;
};
type Eq = { id: string; type: "equation"; latex: string };
const boxes = async (page: Page) => ((await boardObjects(page)) as unknown as Box[]).filter((o) => o.type === "xbox");
const equations = async (page: Page) =>
  ((await boardObjects(page)) as unknown as Eq[]).filter((o) => o.type === "equation");
const bar = (page: Page) => page.getByRole("toolbar", { name: "X-box tools" });
const details = (page: Page) => page.getByTestId("xbox-details");
const field = (page: Page, name: string) => page.getByTestId(`xbox-field-${name}`).getByRole("textbox");
const note = (page: Page, name: string) => page.getByTestId(`xbox-note-${name}`);
const THEMES = ["light", "dark", "high-contrast"] as const;

async function countPointerPresses(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __presses: number };
    w.__presses = 0;
    for (const type of ["pointerdown", "mousedown", "touchstart", "click"])
      window.addEventListener(
        type,
        (e) => {
          if (type === "click" && (e as MouseEvent).detail === 0) return;
          w.__presses++;
        },
        true,
      );
  });
}
const presses = (page: Page) => page.evaluate(() => (window as unknown as { __presses: number }).__presses);

/** Presses a button of a toolbar with the keyboard, and a menu item of it. */
async function press(page: Page, toolbar: ReturnType<typeof bar>, name: string) {
  const button = toolbar.getByRole("button", { name, exact: true });
  await button.focus();
  await page.keyboard.press("Enter");
}
async function chooseFromMenu(page: Page, toolbar: ReturnType<typeof bar>, menu: string, item: string) {
  await press(page, toolbar, menu);
  const entry = page.getByRole("menuitem", { name: item, exact: true });
  await expect(entry).toBeVisible();
  await entry.focus();
  await page.keyboard.press("Enter");
}
async function type(page: Page, name: string, value: string) {
  const input = field(page, name);
  await input.focus();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type(value);
  await page.keyboard.press("Enter");
}
const ask = async (page: Page, text: string) => {
  await page.getByRole("combobox", { name: "What would you like to do?" }).fill(text);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox", { name: "Things to do" })).toHaveCount(0);
};

/** An equation, selected, and an X-box made from it by the equation's More menu. */
async function xboxFromEquation(page: Page, latex: string) {
  await addWithKeyboard(page, { kind: "Formula", latex, x: 40, y: 40 });
  await expect.poll(async () => (await equations(page)).length).toBe(1);
  const equationBar = page.getByRole("toolbar", { name: "Equation tools" });
  await expect(equationBar).toBeVisible();
  await chooseFromMenu(page, equationBar, "More", "Factor in an X-box");
  await expect.poll(async () => (await boxes(page)).length).toBe(1);
  await expect(bar(page)).toBeVisible();
}

test.describe("the X-box", () => {
  test("keyboard only: x² + 5x + 6 is factored box by box, with checks and hints, and written back", async ({
    page,
  }) => {
    await countPointerPresses(page);
    await openApp(page);
    await xboxFromEquation(page, "x^2+5x+6=0");
    const eqId = (await equations(page))[0]!.id;
    expect((await boxes(page))[0]).toMatchObject({ a: 1, b: 5, c: 6, entries: {}, equation: eqId });
    await expect(page.getByTestId("key-hint")).toContainText("four boxes");

    await press(page, bar(page), "Fill in the boxes");
    await expect(details(page)).toBeVisible();
    await press(page, bar(page), "Hint");
    await expect.poll(() => lastAnnouncement(page)).toContain("Multiply the number in front of x²");

    // A wrong top box is marked in words and a mark; a right one says so.
    await type(page, "top", "5");
    await expect(note(page, "top")).toContainText("✗ Not yet");
    await expect(note(page, "top")).toHaveAttribute("data-state", "wrong");
    await type(page, "top", "6");
    await expect(note(page, "top")).toContainText("✓ Right");
    await type(page, "bottom", "5");
    await expect(note(page, "bottom")).toContainText("✓ Right");

    // The hint button in the panel asks for the pairs now.
    await details(page).getByRole("button", { name: "Hint", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("xbox-hint")).toContainText("2 and 3");
    await type(page, "left", "1");
    await expect(note(page, "left")).toContainText("✗ Not yet");
    await type(page, "left", "2");
    await expect(note(page, "left")).toContainText("one of the two numbers");
    await expect(details(page).getByRole("button", { name: "Write factored form" })).toBeDisabled();
    await type(page, "right", "3");
    await expect(note(page, "right")).toContainText("✓ Right");
    await expect(page.getByTestId("xbox-hint")).toContainText("Factored form: (x+2)(x+3)");
    expect((await boxes(page))[0]!.entries).toEqual({ top: 6, bottom: 5, left: 2, right: 3 });

    // The solver's equation takes the factored form.
    await details(page).getByRole("button", { name: "Write factored form" }).focus();
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await equations(page))[0]!.latex).toBe("(x+2)(x+3)=0");
    expect(await presses(page)).toBe(0);
  });

  test("by the command box and by voice", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await focusBoard(page);
    await ask(page, "x box for x squared minus x minus 12");
    await expect.poll(async () => (await boxes(page)).length).toBe(1);
    expect((await boxes(page))[0]).toMatchObject({ a: 1, b: -1, c: -12 });
    await ask(page, "x box product 12");
    await expect.poll(() => lastAnnouncement(page)).toContain("Not yet");
    const talk = async (...words: string[]) => {
      await page.keyboard.down("Shift");
      await page.keyboard.down("Space");
      await say(page, ...words);
      await page.keyboard.up("Space");
      await page.keyboard.up("Shift");
      await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
    };
    await focusBoard(page);
    await talk("x box product negative 12");
    await expect.poll(async () => (await boxes(page))[0]!.entries.top).toBe(-12);
    await talk("x box sum negative 1");
    await talk("x box factors negative 4 and 3");
    await expect.poll(async () => (await boxes(page))[0]!.entries.right).toBe(3);
    await talk("write the factored form");
    await expect.poll(async () => (await equations(page))[0]?.latex).toBe("(x-4)(x+3)=0");
    const text = await page.evaluate(() => document.body.innerText);
    expect(text).toContain("X-box");
  });

  test("with two switches only, the factored form is written from the bar", async ({ page }) => {
    await openApp(page);
    await focusBoard(page);
    await ask(page, "make an x box for x squared plus 5 x plus 6");
    await expect.poll(async () => (await boxes(page)).length).toBe(1);
    await ask(page, "x box product 6");
    await ask(page, "x box sum 5");
    await ask(page, "x box factors 2 and 3");
    await expect.poll(async () => (await boxes(page))[0]!.entries.right).toBe(3);
    await focusBoard(page);
    await page.keyboard.press("Escape");
    await expect.poll(() => selectedIds(page)).toHaveLength(0);
    const dialog = await openSettings(page, "Switch scanning");
    await dialog.getByRole("radio", { name: "Two switches" }).click();
    await dialog.getByRole("button", { name: "Close settings" }).click();
    await expect(dialog).toBeHidden();
    await focusBoard(page);
    const label = page.getByTestId("scan-label");
    const labelText = async () => (await label.textContent())?.trim() ?? "";
    const scanTo = async (name: RegExp | string) => {
      for (let i = 0; i < 80; i++) {
        const text = await labelText();
        if (typeof name === "string" ? text === name : name.test(text)) return;
        await page.keyboard.press("Space");
        await expect.poll(labelText).not.toBe(text);
      }
      throw new Error(`The ring never reached ${String(name)}; it is on ${await labelText()}`);
    };
    await page.keyboard.press("Enter");
    await scanTo("Board");
    await page.keyboard.press("Enter");
    await scanTo(/^X-box/);
    await page.keyboard.press("Enter");
    await expect(label).toHaveText(/^Style of/);
    await scanTo(/^X-box tools/);
    await page.keyboard.press("Enter");
    await scanTo("Write factored form");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await equations(page))[0]?.latex).toBe("(x+2)(x+3)=0");
  });

  for (const theme of THEMES) {
    test(`axe passes with an X-box, its bar and its details open, ${theme} theme`, async ({ page }, testInfo) => {
      await openApp(page);
      await page.evaluate((t) => {
        localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { theme: t }, version: 1 }));
      }, theme);
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await xboxFromEquation(page, "x^2+5x+6=0");
      await press(page, bar(page), "Fill in the boxes");
      await expect(details(page)).toBeVisible();
      await type(page, "top", "6");
      await type(page, "bottom", "4");
      await details(page).getByRole("button", { name: "Hint", exact: true }).click();
      await expectAccessible(page, testInfo, `xbox-${theme}`);
    });
  }
});
