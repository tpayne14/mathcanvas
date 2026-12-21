import type { Locator, Page } from "@playwright/test";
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
  say,
  openDetails,
} from "./helpers";

/**
 * Track F, the whole track (roadmap 2.15, Step F4): the same sum worked on the calculator with one way of working at
 * a time. The pieces are in calculator.spec.ts; these do the whole thing and count pointer presses.
 */

const THEMES = ["light", "dark", "high-contrast"] as const;
type Obj = { type: string; angle?: string; lines: { expr: string; result: string }[]; input?: string };
const calc = async (page: Page): Promise<Obj> =>
  ((await boardObjects(page)) as unknown as Obj[])[0] ?? { type: "none", lines: [] };
const results = async (page: Page) => (await calc(page)).lines.map((l) => l.result);
const details = (page: Page) => page.getByTestId("calculator-details");
const key = (page: Page, name: string) => details(page).getByRole("button", { name, exact: true });

async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((values) => {
    const k = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":16}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(k, JSON.stringify(saved));
  }, state);
}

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

async function talk(page: Page, ...alternatives: string[]) {
  await page.keyboard.down("Shift");
  await page.keyboard.down("Space");
  await say(page, ...alternatives);
  await page.keyboard.up("Space");
  await page.keyboard.up("Shift");
  await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
}

test.describe("Track F, one input method at a time", () => {
  test("with the keyboard only: add a calculator, work out sums, and read the board", async ({ page }) => {
    await countPointerPresses(page);
    await fakeSpeech(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Calculator", x: 200, y: 200 });
    const field = page.getByRole("textbox", { name: "Sum to work out" });
    await openDetails(page);
    await field.focus();
    await page.keyboard.type("2(3+4)^2");
    await page.keyboard.press("Enter");
    await expect.poll(() => results(page)).toEqual(["98"]);
    // Keys by keyboard: Tab to a key and Enter, here sin 30 and equals.
    await openDetails(page);
    await field.focus();
    await page.keyboard.type("sin 30");
    await page.keyboard.press("Enter");
    await expect.poll(() => results(page)).toEqual(["98", "0.5"]);
    await page.keyboard.press("Escape");
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("read the board");
    await expect(page.getByRole("listbox", { name: "Things to do" }).getByRole("option").first()).toBeVisible();
    await page.keyboard.press("Enter");
    await expect
      .poll(async () =>
        (await page.evaluate(() => (window as unknown as { __spoken?: string[] }).__spoken ?? [])).join(" "),
      )
      .toContain("equals 0.5");
    expect(await presses(page)).toBe(0);
  });

  test("by voice only: add, calculate, switch to radians, clear", async ({ page }) => {
    await fakeRecognition(page);
    await fakeSpeech(page);
    await openApp(page);
    await focusBoard(page);
    await talk(page, "add a calculator");
    await expect.poll(async () => (await calc(page)).type).toBe("calculator");
    await talk(page, "calculate 12 divided by 8");
    await expect.poll(() => results(page)).toEqual(["1.5"]);
    await expect.poll(() => lastAnnouncement(page)).toBe("12 divided by 8 equals 1.5");
    await talk(page, "switch to radians");
    await expect.poll(async () => (await calc(page)).angle).toBe("radians");
    await talk(page, "calculate the sine of pi over 2");
    await expect.poll(() => results(page)).toEqual(["1.5", "1"]);
    await talk(page, "clear the calculator");
    await expect.poll(() => results(page)).toEqual([]);
  });
});

test.describe("Track F at the largest buttons, in every theme", () => {
  for (const theme of THEMES) {
    test(`axe passes with the calculator on the board and its keys, ${theme} theme`, async ({ page }, testInfo) => {
      await seed(page, { theme, buttonSize: "largest", motion: "reduce", mathKeyboard: "big" });
      await openApp(page);
      await expect(page.locator("html")).toHaveAttribute("data-targets", "largest");
      await addWithKeyboard(page, { kind: "Calculator", x: 200, y: 200 });
      await openDetails(page);
      for (const name of ["3", "times", "4", "equals"]) await key(page, name).click();
      await expect.poll(() => results(page)).toEqual(["12"]);
      await expectAccessible(page, testInfo, `track-f-calculator-${theme}`);
    });
  }
});

/** Two switches: Space moves the ring on, Enter chooses. Nothing else is pressed in a switch test. */
const label = (page: Page) => page.getByTestId("scan-label");
const labelText = async (page: Page) => (await label(page).textContent())?.trim() ?? "";
async function scanTo(page: Page, name: RegExp | string, max = 160) {
  const seen: string[] = [];
  for (let i = 0; i < max; i++) {
    const text = await labelText(page);
    if (typeof name === "string" ? text === name : name.test(text)) return;
    seen.push(text);
    await page.keyboard.press("Space");
    await expect.poll(() => labelText(page)).not.toBe(text);
  }
  throw new Error(`The ring never reached ${String(name)}; it went over ${seen.slice(0, 40).join(" | ")}`);
}
async function choose(page: Page, ...names: (RegExp | string)[]) {
  for (const name of names) {
    await scanTo(page, name);
    await page.keyboard.press("Enter");
  }
}

test.describe("Track F with two switches only", () => {
  test("a sum is worked out on the keys with no pointer press", async ({ page }) => {
    test.setTimeout(300_000);
    await seed(page, { scanning: "two", boardPanel: { open: true, tab: "details" } });
    await countPointerPresses(page);
    await openApp(page);
    await focusBoard(page);
    // A calculator is put on the board through the command box, reached by keys before the ring starts.
    await page.keyboard.press("/");
    await page.keyboard.type("add a calculator");
    await expect(page.getByRole("listbox", { name: "Things to do" }).getByRole("option").first()).toBeVisible();
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await calc(page)).type).toBe("calculator");
    await focusBoard(page);
    // The first Enter starts the ring; from here on only Space and Enter are pressed.
    await page.keyboard.press("Enter");
    const pressKey = async (group: RegExp, name: string) => {
      if (!/^Board panel/.test(await labelText(page)) && !group.test(await labelText(page)))
        await choose(page, "Board panel");
      await choose(page, group, name);
    };
    await pressKey(/^Numbers/, "3");
    await pressKey(/^Operations/, "times");
    await pressKey(/^Numbers/, "4");
    await pressKey(/^Edit/, "equals");
    await expect.poll(() => results(page)).toEqual(["12"]);
    expect(await presses(page)).toBe(0);
  });
});

test.describe("Track F with dwell only", () => {
  test("a calculator is added and a sum is worked out on the keys with no pointer press", async ({ page }) => {
    test.setTimeout(120_000);
    await seed(page, { dwell: true, dwellMs: 500, scanning: "off", boardPanel: { open: true, tab: "details" } });
    await countPointerPresses(page);
    await openApp(page);
    const rest = async (el: Locator) => {
      await expect(el).toBeVisible();
      await el.scrollIntoViewIfNeeded();
      await page.mouse.move(2, 898);
      const box = (await el.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    };
    await rest(page.getByRole("button", { name: "Add object" }));
    const dialog = page.getByRole("dialog", { name: "Add object" });
    await rest(dialog.getByRole("radio", { name: "Calculator", exact: true }));
    await rest(dialog.getByRole("button", { name: "Add the calculator" }));
    await expect.poll(async () => (await calc(page)).type, { timeout: 15_000 }).toBe("calculator");
    const slow = { timeout: 15_000 };
    for (const [name, typed] of [
      ["8", "8"],
      ["times", "8×"],
      ["7", "8×7"],
    ] as const) {
      await rest(key(page, name));
      await expect.poll(async () => (await calc(page)).input, slow).toBe(typed);
    }
    await rest(key(page, "equals"));
    await expect.poll(() => results(page), { timeout: 15_000 }).toEqual(["56"]);
    expect(await presses(page)).toBe(0);
  });
});
