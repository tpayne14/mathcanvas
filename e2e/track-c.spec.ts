import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  expectAccessible,
  fakeRecognition,
  fakeSpeech,
  focusBoard,
  openApp,
  outlineItems,
  say,
} from "./helpers";

/**
 * Track C, the whole track (roadmap 2.11, Step C4): absolute value, ≠, a compound inequality and a piecewise function
 * on the plane, each with one way of working at a time. The pieces are in graphing-gaps.spec.ts; these take all four
 * through to the description a screen reader hears, and check them in every theme at the Largest size.
 */

const THEMES = ["light", "dark", "high-contrast"] as const;
const details = (page: Page) => page.getByTestId("details-description");

/** Counts every mouse, pen and touch press, so a test can say it used none. */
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

/** Seeds settings before the page loads, on top of what the app saves. */
async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((values) => {
    const key = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":16}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(key, JSON.stringify(saved));
  }, state);
}

/** Holds Shift + Space, says one thing, and lets go: every voice command. */
async function talk(page: Page, ...alternatives: string[]) {
  await page.keyboard.down("Shift");
  await page.keyboard.down("Space");
  await say(page, ...alternatives);
  await page.keyboard.up("Space");
  await page.keyboard.up("Shift");
  await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
}

/** Types one line into the command box, from the board. */
async function command(page: Page, text: string) {
  await page.keyboard.press("Escape");
  await focusBoard(page);
  await page.keyboard.press("/");
  await page.keyboard.type(text);
  await page.keyboard.press("Enter");
}

/** What each of the four is told as, once it is on a graph. */
const TOLD = {
  absolute: "V-shape opening upward",
  notEqual: "Shaded above and below the boundary",
  compound: "Shaded between the boundaries",
  piecewise: "Piecewise function in 2 pieces",
};

test.describe("Track C, one input method at a time", () => {
  test("with the keyboard only: all four are entered and told, and no pointer is pressed", async ({ page }) => {
    await countPointerPresses(page);
    await fakeSpeech(page);
    await openApp(page);
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("graph y = |x - 2|");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("inline-math")).toHaveJSProperty("value", "y=\\left|x-2\\right|");
    await page.keyboard.press("Enter");
    await expect(page.locator("#outline-region")).toContainText(TOLD.absolute);
    await addWithKeyboard(page, { kind: "Graph", latex: "y\\ne x" });
    await expect(page.locator("#outline-region")).toContainText(TOLD.notEqual);
    await addWithKeyboard(page, { kind: "Graph", latex: "y>-4\\land y<4" });
    await expect(page.locator("#outline-region")).toContainText(TOLD.compound);

    // A piecewise function from the command box, which is all keys.
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("plot y = x if x < 0 and 2 otherwise");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("group", { name: /^Edit Graph/ })).not.toContainText(TOLD.piecewise);

    // Read aloud tells each one by the keyboard.
    await page.keyboard.press("Escape");
    await outlineItems(page).first().focus();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Read board" }).focus();
    await page.keyboard.press("Enter");
    const spoken = () => page.evaluate(() => (window as unknown as { __spoken?: string[] }).__spoken ?? []);
    await expect.poll(async () => (await spoken()).join(" ")).toContain("V-shape opening upward");
    const all = (await spoken()).join(" ");
    for (const part of ["not equal", "Shaded between the boundaries", "Piecewise function in 2 pieces"])
      expect(all).toContain(part);
    expect(await presses(page)).toBe(0);
  });

  test("by voice only: all four are said and told", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await focusBoard(page);
    await talk(page, "graph y equals absolute value of x minus 2 end absolute value");
    await talk(page, "done");
    await expect(page.locator("#outline-region")).toContainText(TOLD.absolute);
    await talk(page, "graph y is not equal to 2 x plus 1");
    await expect(page.getByRole("group", { name: "Edit Graph 1" })).not.toContainText(TOLD.notEqual);
    await talk(page, "graph y is greater than negative 8 and y is less than negative 6");
    await expect(page.getByRole("group", { name: "Edit Graph 1" })).not.toContainText(TOLD.compound);
    await talk(page, "graph y equals x for x is less than 0 and 2 for x is at least 0");
    await expect(page.getByRole("group", { name: "Edit Graph 1" })).not.toContainText(TOLD.piecewise);
  });
});

test.describe("Track C at the largest buttons, in every theme", () => {
  for (const theme of THEMES) {
    test(`axe passes with all four on a graph, ${theme} theme`, async ({ page }, testInfo) => {
      await seed(page, { theme, buttonSize: "largest" });
      await fakeSpeech(page);
      await openApp(page);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.locator("html")).toHaveAttribute("data-targets", "largest");
      await command(page, "graph y = |x - 2|");
      await expect(page.getByTestId("inline-math")).toHaveJSProperty("value", "y=\\left|x-2\\right|");
      await page.keyboard.press("Enter");
      await expect(page.locator("#outline-region")).toContainText(TOLD.absolute);
      await addWithKeyboard(page, { kind: "Graph", latex: "y\\ne x" });
      await addWithKeyboard(page, { kind: "Graph", latex: "y>-4\\land y<4" });
      await focusBoard(page);
      await page.keyboard.press("/");
      await page.keyboard.type("plot y = x if x < 0 and 2 otherwise");
      await page.keyboard.press("Enter");
      const panel = page.getByRole("group", { name: "Edit Graph 3" });
      await expect(panel).not.toContainText(TOLD.compound);
      await expect(panel).not.toContainText(TOLD.piecewise);
      for (const told of [TOLD.absolute, TOLD.notEqual])
        await expect(page.locator("#outline-region")).toContainText(told);
      await expectAccessible(page, testInfo, `track-c-edit-${theme}`);
      await page.keyboard.press("Escape");
      await outlineItems(page).nth(2).click();
      await expect(details(page)).toContainText(TOLD.piecewise);
      await expectAccessible(page, testInfo, `track-c-graph-${theme}`);
    });
  }
});

/** Two switches: Space moves the ring on, Enter chooses. Nothing else is pressed in a switch test. */
const label = (page: Page) => page.getByTestId("scan-label");
const labelText = async (page: Page) => (await label(page).textContent())?.trim() ?? "";
async function scanTo(page: Page, name: RegExp | string, max = 80) {
  const seen: string[] = [];
  for (let i = 0; i < max; i++) {
    const text = await labelText(page);
    if (typeof name === "string" ? text === name : name.test(text)) return;
    seen.push(text);
    await page.keyboard.press("Space");
    await expect.poll(() => labelText(page)).not.toBe(text);
  }
  throw new Error(`The ring never reached ${String(name)}; it went over ${seen.join(" | ")}`);
}
async function choose(page: Page, ...names: (RegExp | string)[]) {
  for (const name of names) {
    await scanTo(page, name);
    await page.keyboard.press("Enter");
  }
}
/** Chooses a key of the big keyboard: the keyboard, the group it is in, then the key. */
async function chooseKey(page: Page, group: RegExp, name: string) {
  await choose(page, "On-screen keyboard", group, name);
}
/** Opens Add object's Graph, types with the big keyboard (a key is [group, name]) and adds it. */
async function addGraphWithSwitches(page: Page, keys: [RegExp, string][], expected: string) {
  await choose(page, "Dock", "Tools, part 5", "Add object", "Add object", "Add object, part 2", "Graph");
  await choose(page, "Add object", "Add object, part 3", /^Math keyboard for Function/);
  await expect(page.getByTestId("big-keyboard")).toBeVisible();
  for (const [group, name] of keys) await chooseKey(page, group, name);
  await expect(page.getByRole("dialog", { name: "Add object" }).locator("math-field")).toHaveJSProperty(
    "value",
    expected,
  );
  await choose(page, "Done typing");
  await choose(page, "Add object", "Add object, part 3", /^Add the /);
}

test.describe("Track C with two switches only", () => {
  test("absolute value, ≠ and a compound inequality are typed on the big keyboard, with no pointer press", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await seed(page, { scanning: "two", mathKeyboard: "big", typingKeys: "scan" });
    await countPointerPresses(page);
    await fakeSpeech(page);
    await openApp(page);
    await focusBoard(page);
    // The first Enter starts the ring; from here on only Space and Enter are pressed.
    await page.keyboard.press("Enter");

    const letters = /^Letters/;
    const numbers = /^Numbers/;
    const ops = /^Operations/;
    const symbols = /^Symbols/;
    const templates = /^Templates/;
    const moving = /^Moving and deleting/;

    // y ≠ x.
    await addGraphWithSwitches(
      page,
      [
        [letters, "y"],
        [symbols, "Not equal to"],
        [letters, "x"],
      ],
      "y\\ne x",
    );
    await expect(page.locator("#outline-region")).toContainText(TOLD.notEqual);

    // y = |x − 2|: the bars are a template; the caret is inside them.
    await addGraphWithSwitches(
      page,
      [
        [letters, "y"],
        [ops, "Equals"],
        [templates, "|x| absolute value"],
        [letters, "x"],
        [ops, "Minus"],
        [numbers, "2"],
      ],
      "y=\\left|x-2\\right|",
    );
    await expect(page.locator("#outline-region")).toContainText(TOLD.absolute);

    // y > −4 and y < 4.
    await addGraphWithSwitches(
      page,
      [
        [letters, "y"],
        [symbols, "Greater than"],
        [ops, "Minus"],
        [numbers, "4"],
        [symbols, "And"],
        [letters, "y"],
        [symbols, "Less than"],
        [numbers, "4"],
      ],
      "y>-4\\land y<4",
    );
    await expect(page.locator("#outline-region")).toContainText(TOLD.compound);

    // y = x for x < 0, 2 for x ≥ 0: the cases template, and Right to go from a box to the next.
    await addGraphWithSwitches(
      page,
      [
        [letters, "y"],
        [ops, "Equals"],
        [templates, "{ cases piecewise"],
        [letters, "x"],
        [moving, "Right"],
        [letters, "x"],
        [symbols, "Less than"],
        [numbers, "0"],
        [moving, "Right"],
        [numbers, "2"],
        [moving, "Right"],
        [letters, "x"],
        [symbols, "Greater than or equal to"],
        [numbers, "0"],
      ],
      "y=\\begin{cases}x & x<0\\\\ 2 & x\\ge0\\end{cases}",
    );
    await expect(page.locator("#outline-region")).toContainText(TOLD.piecewise);
    expect(await presses(page)).toBe(0);
  });
});
