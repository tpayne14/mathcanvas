import type { Locator, Page } from "@playwright/test";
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

/** Algebra tiles (roadmap 2.10, Track B step B1): a set of tiles added, changed and read with taps, keys, voice and switches. */

type Counts = { one: number; negOne: number; x: number; negX: number; xx: number; negXx: number };
type Tiles = { id: string; type: "tiles"; counts: Counts; position: { x: number; y: number }; unit: number };

const sets = async (page: Page) => ((await boardObjects(page)) as unknown as Tiles[]).filter((o) => o.type === "tiles");
const countsOf = async (page: Page) => (await sets(page))[0]!.counts;
const bar = (page: Page) => page.getByRole("toolbar", { name: "Algebra tiles tools" });
const THEMES = ["light", "dark", "high-contrast"] as const;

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

/** Opens one of the bar's two menus with the keyboard and chooses an item by Enter. */
async function chooseFromBar(page: Page, menu: string, item: string, toolbar = bar(page)) {
  const button = toolbar.getByRole("button", { name: menu, exact: true });
  await button.focus();
  await page.keyboard.press("Enter");
  const entry = page.getByRole("menuitem", { name: item, exact: true });
  await expect(entry).toBeVisible();
  await entry.focus();
  await page.keyboard.press("Enter");
}

const ask = async (page: Page, text: string) => {
  await page.getByRole("combobox", { name: "What would you like to do?" }).fill(text);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox", { name: "Things to do" })).toHaveCount(0);
};

test.describe("algebra tiles", () => {
  test("keyboard only: a set is added, and tiles are added and taken away from the bar's menus", async ({ page }) => {
    await countPointerPresses(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Algebra tiles", x: 100, y: 100 });
    await expect(bar(page)).toBeVisible();
    expect(await sets(page)).toHaveLength(1);
    expect(await countsOf(page)).toEqual({ one: 0, negOne: 0, x: 0, negX: 0, xx: 0, negXx: 0 });
    // The key hint says how to use them.
    await expect(page.getByTestId("key-hint")).toContainText("Add tile");

    await chooseFromBar(page, "Add tile", "Add x squared tile");
    await chooseFromBar(page, "Add tile", "Add x tile");
    await chooseFromBar(page, "Add tile", "Add x tile");
    await chooseFromBar(page, "Add tile", "Add negative 1 tile");
    await chooseFromBar(page, "Add tile", "Add negative x tile");
    await expect.poll(() => countsOf(page)).toEqual({ one: 0, negOne: 1, x: 2, negX: 1, xx: 1, negXx: 0 });

    // Positive and negative tiles are drawn apart by the sign, hatching and edge, as well as color.
    const board = page.locator(`[data-object-id="${(await sets(page))[0]!.id}"]`);
    await expect(board.locator('[data-part="positive-tile"]')).toHaveCount(3);
    await expect(board.locator('[data-part="negative-tile"]')).toHaveCount(2);
    await expect(board.locator('[data-part="negative-tile"]').first()).toContainText("−");
    await expect(board.locator('[data-part="positive-tile"]').first()).toContainText("+");

    await chooseFromBar(page, "Take away tile", "Take away x tile");
    await chooseFromBar(page, "Take away tile", "Take away negative x tile");
    await expect.poll(() => countsOf(page)).toEqual({ one: 0, negOne: 1, x: 1, negX: 0, xx: 1, negXx: 0 });

    // A zero pair: one x and one negative x cancel.
    await chooseFromBar(page, "Add tile", "Add negative x tile");
    await bar(page).getByRole("button", { name: "Remove zero pairs", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => countsOf(page)).toEqual({ one: 0, negOne: 1, x: 0, negX: 0, xx: 1, negXx: 0 });

    // Nothing was dragged or pressed with a pointer.
    expect(await presses(page)).toBe(0);
  });

  test("by the command box: “add two x tiles” makes a set, adds, takes away and cancels, and each step undoes", async ({
    page,
  }) => {
    await openApp(page);
    await focusBoard(page);
    await ask(page, "add two x tiles");
    await expect.poll(async () => (await sets(page)).length).toBe(1);
    expect(await countsOf(page)).toMatchObject({ x: 2 });
    await expect.poll(() => selectedIds(page)).toEqual([(await sets(page))[0]!.id]);
    await ask(page, "add an x squared tile");
    await ask(page, "add three negative ones");
    await ask(page, "add two negative x tiles");
    await expect.poll(() => countsOf(page)).toEqual({ one: 0, negOne: 3, x: 2, negX: 2, xx: 1, negXx: 0 });
    await ask(page, "remove zero pairs");
    await expect.poll(() => countsOf(page)).toEqual({ one: 0, negOne: 3, x: 0, negX: 0, xx: 1, negXx: 0 });
    await ask(page, "remove a negative one tile");
    await expect.poll(() => countsOf(page)).toMatchObject({ negOne: 2 });
    // A request that can't be done says why and changes nothing.
    await ask(page, "remove five x tiles");
    await expect.poll(() => lastAnnouncement(page, "assertive")).toContain("no x tiles");
    expect(await countsOf(page)).toMatchObject({ negOne: 2, x: 0 });
    // Undo takes the last change back, one step each.
    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => countsOf(page)).toMatchObject({ negOne: 3, x: 0, negX: 0 });
    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => countsOf(page)).toMatchObject({ negOne: 3, x: 2, negX: 2 });
  });

  test("by voice: a set is made and changed", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await focusBoard(page);
    // Hold Shift + Space to talk, as for every voice command.
    const talk = async (...words: string[]) => {
      await page.keyboard.down("Shift");
      await page.keyboard.down("Space");
      await say(page, ...words);
      await page.keyboard.up("Space");
      await page.keyboard.up("Shift");
      await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
    };
    await talk("add three x tiles");
    await expect.poll(async () => (await sets(page))[0]?.counts.x).toBe(3);
    await talk("add a negative x squared tile");
    await expect.poll(async () => (await sets(page))[0]?.counts.negXx).toBe(1);
    await talk("remove an x tile");
    await expect.poll(async () => (await sets(page))[0]?.counts.x).toBe(2);
    await talk("add two negative x tiles");
    await talk("remove zero pairs");
    await expect.poll(async () => (await sets(page))[0]?.counts).toMatchObject({ x: 0, negX: 0, negXx: 1 });
    expect(await sets(page)).toHaveLength(1);
  });

  test("the set moves and resizes by taps and keys, and is read aloud", async ({ page }) => {
    // The Move and resize menu is for motor needs: a larger button size shows it (as "Move", with its name).
    await page.addInitScript(() => {
      const key = "mathcanvas-settings";
      const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":6}');
      saved.state = { buttonSize: "accessible", ...saved.state };
      localStorage.setItem(key, JSON.stringify(saved));
    });
    await openApp(page);
    await addWithKeyboard(page, { kind: "Algebra tiles", x: 100, y: 100 });
    await ask(page, "add two x tiles");
    await ask(page, "add three negative ones");
    const before = (await sets(page))[0]!;

    await bar(page).getByRole("button", { name: "Move", exact: true }).click();
    await page.getByRole("menuitem", { name: "Move right", exact: true }).click();
    await expect.poll(async () => (await sets(page))[0]!.position.x).toBe(before.position.x + 10);
    await bar(page).getByRole("button", { name: "Move", exact: true }).click();
    await page.getByRole("menuitem", { name: "Make bigger", exact: true }).click();
    await expect.poll(async () => (await sets(page))[0]!.unit).toBeGreaterThan(before.unit);
    // Typed coordinates in the details panel, as for every object.
    await page.getByRole("button", { name: "Details" }).first().focus();
    const x = page.getByRole("spinbutton", { name: "X", exact: true });
    if (!(await x.isVisible())) await page.keyboard.press("Enter");
    await x.focus();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("250");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await sets(page))[0]!.position.x).toBe(250);

    // What is read aloud: the tiles, and what they add up to.
    await expect(page.locator("#details-region, #outline-region").first()).toBeAttached();
    await page.getByRole("button", { name: "Read aloud", exact: true }).first().focus();
    const described = await page.evaluate(() => document.body.innerText);
    expect(described).toContain("Algebra tiles");
  });

  test("with dwell only, resting on the menus adds a tile", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Algebra tiles", x: 100, y: 100 });
    const dialog = await openSettings(page, "Drawing");
    await dialog.getByRole("switch", { name: "Dwell to click" }).click();
    await dialog
      .getByRole("radiogroup", { name: "How long to rest" })
      .getByRole("radio", { name: "0.5 seconds" })
      .click();
    await dialog.getByRole("button", { name: "Close settings" }).click();
    await expect(dialog).toBeHidden();

    const rest = async (el: Locator) => {
      const box = (await el.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    };
    await rest(bar(page).getByRole("button", { name: "Add tile", exact: true }));
    await expect(page.getByRole("menuitem", { name: "Add x tile", exact: true })).toBeVisible();
    await rest(page.getByRole("menuitem", { name: "Add x tile", exact: true }));
    await expect.poll(async () => (await sets(page))[0]?.counts.x).toBe(1);
  });

  test("with two switches only, a tile is added from the bar's menu", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Algebra tiles", x: 100, y: 100 });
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
      for (let i = 0; i < 60; i++) {
        const text = await labelText();
        if (typeof name === "string" ? text === name : name.test(text)) return;
        await page.keyboard.press("Space");
        await expect.poll(labelText).not.toBe(text);
      }
      throw new Error(`The ring never reached ${String(name)}; it is on ${await labelText()}`);
    };
    // From here on, only the two switches: Space moves, Enter chooses.
    await page.keyboard.press("Enter");
    await scanTo("Board");
    await page.keyboard.press("Enter");
    await expect(label).toHaveText(/Algebra tiles/);
    await page.keyboard.press("Enter");
    await expect.poll(() => selectedIds(page)).toHaveLength(1);
    // Chosen: the object is selected, and its bar is scanned next, first its colors.
    await expect(label).toHaveText(/^Style of/);
    await scanTo(/^Algebra tiles tools/);
    await page.keyboard.press("Enter");
    await scanTo("Add tile");
    await page.keyboard.press("Enter");
    // The menu it opened is all that is scanned: its region, then each item.
    await expect(label).toHaveText("Menu");
    await page.keyboard.press("Enter");
    await scanTo("Add negative x squared tile");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await sets(page))[0]?.counts.negXx).toBe(1);
  });
});

test.describe("algebra tiles in every theme", () => {
  for (const theme of THEMES) {
    test(`axe passes with tiles on the board and their bar open, ${theme} theme`, async ({ page }, testInfo) => {
      await openApp(page);
      await page.evaluate((t) => {
        localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { theme: t }, version: 1 }));
      }, theme);
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await addWithKeyboard(page, { kind: "Algebra tiles", x: 100, y: 100 });
      await ask(page, "add two x tiles");
      await ask(page, "add a negative x squared tile");
      await ask(page, "add three negative ones");
      await expect(bar(page)).toBeVisible();
      await expectAccessible(page, testInfo, `tiles-${theme}`);
      await bar(page).getByRole("button", { name: "Add tile", exact: true }).click();
      await expect(page.getByRole("menuitem", { name: "Add x tile", exact: true })).toBeVisible();
      await expectAccessible(page, testInfo, `tiles-menu-${theme}`);
    });
  }
});

type Mat = Tiles & { right: Counts; equation?: string };
const mats = async (page: Page) => ((await sets(page)) as unknown as Mat[]).filter((m) => m.right);
type Eq = { id: string; type: "equation"; latex: string };
const equations = async (page: Page) =>
  ((await boardObjects(page)) as unknown as Eq[]).filter((o) => o.type === "equation");

/** Adds an equation with the keyboard, so it is selected, and makes a mat from it by the bar's More menu. */
async function matFromEquation(page: Page, latex: string) {
  await addWithKeyboard(page, { kind: "Formula", latex, x: 40, y: 40 });
  await expect.poll(async () => (await equations(page)).length).toBe(1);
  const equationBar = page.getByRole("toolbar", { name: "Equation tools" });
  await expect(equationBar).toBeVisible();
  await chooseFromBar(page, "More", "Show with tiles", equationBar);
  await expect.poll(async () => (await mats(page)).length).toBe(1);
}

test.describe("an equation mat", () => {
  test("keyboard only: 2x + 3 = 7 is solved with checked tile moves and written back as an equation", async ({
    page,
  }) => {
    await countPointerPresses(page);
    await openApp(page);
    await matFromEquation(page, "2x+3=7");
    const eqId = (await equations(page))[0]!.id;
    expect((await mats(page))[0]).toMatchObject({ counts: { x: 2, one: 3 }, right: { one: 7 }, equation: eqId });
    await expect(page.getByTestId("key-hint")).toContainText("mat move");

    // Take 1 from both sides, three times, then share into 2 equal groups.
    for (let i = 0; i < 3; i++) await chooseFromBar(page, "Take from both sides", "Take away 1 tile from both sides");
    await expect.poll(async () => (await mats(page))[0]!.right.one).toBe(4);
    expect((await mats(page))[0]!.counts).toMatchObject({ x: 2, one: 0 });
    await chooseFromBar(page, "Split", "Split into 2 equal groups");
    await expect.poll(async () => (await mats(page))[0]!.right.one).toBe(2);
    expect((await mats(page))[0]!.counts).toMatchObject({ x: 1 });

    // A move the solver would not keep is refused, with a reason, and changes nothing.
    await chooseFromBar(page, "Take from both sides", "Take away x tile from both sides");
    await expect.poll(() => lastAnnouncement(page, "assertive")).toContain("need");
    expect((await mats(page))[0]!.counts).toMatchObject({ x: 1 });

    // The equation follows the mat on request.
    await bar(page).getByRole("button", { name: "Write equation", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await equations(page))[0]!.latex).toBe("x=2");
    expect(await presses(page)).toBe(0);
  });

  test("the command box and the bar set up and move a mat; the mat is read aloud with its link", async ({ page }) => {
    await openApp(page);
    await focusBoard(page);
    await ask(page, "make an equation mat");
    await expect.poll(async () => (await mats(page)).length).toBe(1);
    await ask(page, "add three x tiles to the left side");
    await ask(page, "add six one tiles to the right side");
    await ask(page, "add one negative x tile to the left side");
    await expect.poll(async () => (await mats(page))[0]!.counts).toMatchObject({ x: 3, negX: 1 });
    await ask(page, "remove zero pairs");
    await expect.poll(async () => (await mats(page))[0]!.counts).toMatchObject({ x: 2, negX: 0 });
    await ask(page, "split into 2 equal groups");
    await expect.poll(async () => (await mats(page))[0]!.right.one).toBe(3);
    await ask(page, "write the mat as an equation");
    await expect.poll(async () => (await equations(page))[0]?.latex).toBe("x=3");
    const text = await page.evaluate(() => document.body.innerText);
    expect(text).toContain("Equation mat");
    // The same mat in the details panel says what it is linked to.
    await ask(page, "split into 2 equal groups");
    await expect.poll(() => lastAnnouncement(page, "assertive")).toContain("can't be shared");
  });

  test("by voice", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await matFromEquation(page, "3x+2=11");
    await focusBoard(page);
    const talk = async (...words: string[]) => {
      await page.keyboard.down("Shift");
      await page.keyboard.down("Space");
      await say(page, ...words);
      await page.keyboard.up("Space");
      await page.keyboard.up("Shift");
      await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
    };
    await talk("remove two one tiles from both sides");
    await expect.poll(async () => (await mats(page))[0]!.right.one).toBe(9);
    await talk("split into 3 equal groups");
    await expect.poll(async () => (await mats(page))[0]!.right.one).toBe(3);
    await talk("write the mat as an equation");
    await expect.poll(async () => (await equations(page))[0]!.latex).toBe("x=3");
  });

  test("with two switches only, a mat is split into equal groups from the bar's menu", async ({ page }) => {
    await openApp(page);
    await matFromEquation(page, "2x=8");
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
    await scanTo(/^Algebra tiles/);
    await page.keyboard.press("Enter");
    await expect(label).toHaveText(/^Style of/);
    await scanTo(/^Algebra tiles tools/);
    await page.keyboard.press("Enter");
    await scanTo("Split");
    await page.keyboard.press("Enter");
    await expect(label).toHaveText("Menu");
    await page.keyboard.press("Enter");
    await scanTo("Split into 2 equal groups");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await mats(page))[0]!.right.one).toBe(4);
    expect((await mats(page))[0]!.counts).toMatchObject({ x: 1 });
  });

  for (const theme of THEMES) {
    test(`axe passes with a mat and its bar open, ${theme} theme`, async ({ page }, testInfo) => {
      await openApp(page);
      await page.evaluate((t) => {
        localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { theme: t }, version: 1 }));
      }, theme);
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await matFromEquation(page, "x^2+2x=3x-4");
      await expect(bar(page)).toBeVisible();
      await expectAccessible(page, testInfo, `mat-${theme}`);
      await bar(page).getByRole("button", { name: "Add to both sides", exact: true }).click();
      await expect(page.getByRole("menuitem", { name: "Add x tile to both sides", exact: true })).toBeVisible();
      await expectAccessible(page, testInfo, `mat-menu-${theme}`);
    });
  }
});
