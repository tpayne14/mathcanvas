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
type Piece = { kind: "one" | "x" | "xx"; sign: "positive" | "negative"; x: number; y: number; turned: boolean };
type Tiles = {
  id: string;
  type: "tiles";
  pieces: Record<string, Piece>;
  matLayout: "plain" | "equation" | "area";
  equalsX?: number;
  position: { x: number; y: number };
  unit: number;
  size: { width: number; height: number };
};

const sets = async (page: Page) => ((await boardObjects(page)) as unknown as Tiles[]).filter((o) => o.type === "tiles");
const X_LENGTH = 3.6;
const KEYS = {
  one: { positive: "one", negative: "negOne" },
  x: { positive: "x", negative: "negX" },
  xx: { positive: "xx", negative: "negXx" },
} as const;
/** The counts on a mat, or on one side of an equation mat, worked out from where the tiles lie. */
const countsOn = (mat: Tiles, side?: "left" | "right"): Counts => {
  const c: Counts = { one: 0, negOne: 0, x: 0, negX: 0, xx: 0, negXx: 0 };
  for (const p of Object.values(mat.pieces)) {
    const w = p.kind === "one" ? 1 : p.kind === "x" && p.turned ? 1 : X_LENGTH;
    const onLeft = mat.matLayout !== "equation" || p.x + w / 2 < (mat.equalsX ?? mat.size.width / mat.unit / 2);
    if (side === "right" ? onLeft : side === "left" && !onLeft) continue;
    c[KEYS[p.kind][p.sign]] += 1;
  }
  return c;
};
const countsOf = async (page: Page) => countsOn((await sets(page))[0]!);
const bar = (page: Page) => page.getByRole("toolbar", { name: "Algebra tiles tools" });
const tileMode = (page: Page) => page.getByTestId("tile-mode");
/** A tile command with a mat in hand opens the tile mode, which covers the command box: Escape goes back first. */
async function leaveTileMode(page: Page) {
  // A command just run opens the mode a moment later.
  await tileMode(page)
    .waitFor({ state: "visible", timeout: 500 })
    .catch(() => {});
  if (await tileMode(page).isVisible()) {
    await page.keyboard.press("Escape");
    await expect(tileMode(page)).toBeHidden();
  }
}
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
  // A tile command with a mat in hand opens the tile mode, which covers the command box: Escape goes back first.
  await leaveTileMode(page);
  await page.getByRole("combobox", { name: "What would you like to do?" }).fill(text);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox", { name: "Things to do" })).toHaveCount(0);
};

test.describe("algebra tiles", () => {
  test("keyboard only: a mat is added, its bar offers Edit tiles and no tile controls, and the mode opens and closes", async ({
    page,
  }) => {
    await countPointerPresses(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Algebra tiles", x: 100, y: 100 });
    await expect(bar(page)).toBeVisible();
    expect(await sets(page)).toHaveLength(1);
    expect(await countsOf(page)).toEqual({ one: 0, negOne: 0, x: 0, negX: 0, xx: 0, negXx: 0 });
    // The key hint says how to use them, and no tile controls are on the bar outside the mode.
    await expect(page.getByTestId("key-hint")).toContainText("move the tiles by hand");
    for (const name of ["Add tile", "Take away tile", "Remove zero pairs"])
      await expect(bar(page).getByRole("button", { name, exact: true })).toHaveCount(0);
    const edit = bar(page).getByRole("button", { name: "Edit tiles", exact: true });
    await edit.focus();
    await page.keyboard.press("Enter");
    await expect(tileMode(page)).toBeVisible();
    await expect(tileMode(page).getByRole("heading", { name: /Tile mode/ })).toBeAttached();
    await page.keyboard.press("Escape");
    await expect(tileMode(page)).toBeHidden();
    expect(await presses(page)).toBe(0);
  });

  test("a double-click on the mat opens the tile mode; Done goes back with the mat as it was", async ({ page }) => {
    await openApp(page);
    await focusBoard(page);
    await ask(page, "add two x tiles");
    await ask(page, "add three negative ones");
    await leaveTileMode(page);
    const before = JSON.stringify((await sets(page))[0]!.pieces);
    const box = (await page.locator(`[data-object-id="${(await sets(page))[0]!.id}"]`).boundingBox())!;
    await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
    await expect(tileMode(page)).toBeVisible();
    await expect(page.getByTestId("tile-sum")).toHaveText("2x − 3");
    await expect(page.getByTestId("tile-mat").locator('[data-part="positive-tile"]')).toHaveCount(2);
    await expect(page.getByTestId("tile-mat").locator('[data-part="negative-tile"]')).toHaveCount(3);
    await tileMode(page).getByRole("button", { name: "Done", exact: true }).click();
    await expect(tileMode(page)).toBeHidden();
    expect(JSON.stringify((await sets(page))[0]!.pieces)).toBe(before);
  });

  test("by the command box: “add two x tiles” makes a mat, adds, takes away and cancels, and each step undoes", async ({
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
    // A mat with a tile command opens the tile mode, where the tiles are, with its sum on the top line.
    await expect(tileMode(page)).toBeVisible();
    await expect(page.getByTestId("tile-sum")).toHaveText("x² − 3");
    // Only pairs that touch go (as the mode's button): tiles put in free spots don't touch.
    await ask(page, "remove zero pairs");
    await expect.poll(() => lastAnnouncement(page)).toContain("No zero pairs are touching");
    await ask(page, "remove two x tiles");
    await ask(page, "remove two negative x tiles");
    await expect.poll(() => countsOf(page)).toEqual({ one: 0, negOne: 3, x: 0, negX: 0, xx: 1, negXx: 0 });
    await ask(page, "remove a negative one tile");
    await expect.poll(() => countsOf(page)).toMatchObject({ negOne: 2 });
    // A request that can't be done says why and changes nothing.
    await ask(page, "remove five x tiles");
    await expect.poll(() => lastAnnouncement(page, "assertive")).toContain("no x tiles");
    expect(await countsOf(page)).toMatchObject({ negOne: 2, x: 0 });
    // Undo takes the last change back, one step each.
    await leaveTileMode(page);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => countsOf(page)).toMatchObject({ negOne: 3, x: 0, negX: 0 });
    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => countsOf(page)).toMatchObject({ negOne: 3, x: 0, negX: 2 });
    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => countsOf(page)).toMatchObject({ negOne: 3, x: 2, negX: 2 });
  });

  test("by voice: a mat is made and changed", async ({ page }) => {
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
    await expect.poll(async () => (await countsOf(page)).x).toBe(3);
    await talk("add a negative x squared tile");
    await expect.poll(async () => (await countsOf(page)).negXx).toBe(1);
    await talk("remove an x tile");
    await expect.poll(async () => (await countsOf(page)).x).toBe(2);
    await talk("add two negative x tiles");
    await talk("remove zero pairs");
    await expect.poll(() => lastAnnouncement(page)).toContain("No zero pairs are touching");
    await talk("remove two x tiles");
    await talk("remove two negative x tiles");
    await expect.poll(() => countsOf(page)).toMatchObject({ x: 0, negX: 0, negXx: 1 });
    expect(await sets(page)).toHaveLength(1);
  });

  test("the mat moves and resizes by taps and keys, and is read aloud", async ({ page }) => {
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
    await leaveTileMode(page);
    const before = (await sets(page))[0]!;

    await bar(page).getByRole("button", { name: "Move", exact: true }).click();
    await page.getByRole("menuitem", { name: "Move right", exact: true }).click();
    await expect.poll(async () => (await sets(page))[0]!.position.x).toBe(before.position.x + 10);
    await bar(page).getByRole("button", { name: "Move", exact: true }).click();
    await page.getByRole("menuitem", { name: "Make bigger", exact: true }).click();
    // The mat is a work area: it grows, and its tiles keep their size and places.
    await expect.poll(async () => (await sets(page))[0]!.size.width).toBeGreaterThan(before.size.width);
    expect((await sets(page))[0]!.unit).toBe(before.unit);
    expect((await sets(page))[0]!.pieces).toEqual(before.pieces);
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

  test("with dwell only, resting on Edit tiles opens the tile mode", async ({ page }) => {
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
    await rest(bar(page).getByRole("button", { name: "Edit tiles", exact: true }));
    await expect(tileMode(page)).toBeVisible();
  });

  test("with two switches only, Edit tiles is chosen from the bar", async ({ page }) => {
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
    await expect(label).toHaveText(/^Style of/);
    await scanTo(/^Algebra tiles tools/);
    await page.keyboard.press("Enter");
    await scanTo("Edit tiles");
    await page.keyboard.press("Enter");
    await expect(tileMode(page)).toBeVisible();
  });
});

test.describe("algebra tiles in every theme", () => {
  for (const theme of THEMES) {
    test(`axe passes with a mat on the board, its bar open, and in the tile mode, ${theme} theme`, async ({
      page,
    }, testInfo) => {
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
      await leaveTileMode(page);
      await expect(bar(page)).toBeVisible();
      await expectAccessible(page, testInfo, `tiles-${theme}`);
      await bar(page).getByRole("button", { name: "Edit tiles", exact: true }).click();
      await expect(tileMode(page)).toBeVisible();
      await expectAccessible(page, testInfo, `tiles-mode-${theme}`);
    });
  }
});

type Mat = Tiles;
const mats = async (page: Page) => (await sets(page)).filter((m) => m.matLayout === "equation");
const left = (m: Mat) => countsOn(m, "left");
const right = (m: Mat) => countsOn(m, "right");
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
    expect((await mats(page))[0]).toMatchObject({ equation: eqId });
    expect(left((await mats(page))[0]!)).toMatchObject({ x: 2, one: 3 });
    expect(right((await mats(page))[0]!)).toMatchObject({ one: 7 });

    // Take 1 from both sides, three times, then share into 2 equal groups.
    await ask(page, "remove three one tiles from both sides");
    await expect.poll(async () => right((await mats(page))[0]!).one).toBe(4);
    expect(left((await mats(page))[0]!)).toMatchObject({ x: 2, one: 0 });
    await ask(page, "split into 2 equal groups");
    await expect.poll(async () => right((await mats(page))[0]!).one).toBe(2);
    expect(left((await mats(page))[0]!)).toMatchObject({ x: 1 });

    // A move the solver would not keep is refused, with a reason, and changes nothing.
    await ask(page, "remove an x tile from both sides");
    await expect.poll(() => lastAnnouncement(page, "assertive")).toContain("need");
    expect(left((await mats(page))[0]!)).toMatchObject({ x: 1 });

    // The equation follows the mat on request.
    await ask(page, "write the mat as an equation");
    await expect.poll(async () => (await equations(page))[0]!.latex).toBe("x=2");
    expect(await presses(page)).toBe(0);
  });

  test("the command box sets up and moves a mat; the mat is read aloud with its link", async ({ page }) => {
    await openApp(page);
    await focusBoard(page);
    await ask(page, "make an equation mat");
    await expect.poll(async () => (await mats(page)).length).toBe(1);
    await ask(page, "add three x tiles to the left side");
    await ask(page, "add six one tiles to the right side");
    await ask(page, "add one negative x tile to the left side");
    await expect.poll(async () => left((await mats(page))[0]!)).toMatchObject({ x: 3, negX: 1 });
    await ask(page, "remove zero pairs");
    await expect.poll(() => lastAnnouncement(page)).toContain("No zero pairs are touching");
    await ask(page, "remove one negative x tile from the left side");
    await expect.poll(async () => left((await mats(page))[0]!)).toMatchObject({ x: 3, negX: 0 });
    await ask(page, "remove one x tile from the left side");
    await expect.poll(async () => left((await mats(page))[0]!)).toMatchObject({ x: 2, negX: 0 });
    await ask(page, "split into 2 equal groups");
    await expect.poll(async () => right((await mats(page))[0]!).one).toBe(3);
    await ask(page, "write the mat as an equation");
    await expect.poll(async () => (await equations(page))[0]?.latex).toBe("x=3");
    const text = await page.evaluate(() => document.body.innerText);
    expect(text).toContain("Equation mat");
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
    await expect.poll(async () => right((await mats(page))[0]!).one).toBe(9);
    await talk("split into 3 equal groups");
    await expect.poll(async () => right((await mats(page))[0]!).one).toBe(3);
    await talk("write the mat as an equation");
    await expect.poll(async () => (await equations(page))[0]!.latex).toBe("x=3");
  });

  for (const theme of THEMES) {
    test(`axe passes with an equation mat on the board and in the tile mode, ${theme} theme`, async ({
      page,
    }, testInfo) => {
      await openApp(page);
      await page.evaluate((t) => {
        localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { theme: t }, version: 1 }));
      }, theme);
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await matFromEquation(page, "x^2+2x=3x-4");
      await expect(bar(page)).toBeVisible();
      await expectAccessible(page, testInfo, `mat-${theme}`);
      await bar(page).getByRole("button", { name: "Edit tiles", exact: true }).click();
      await expect(tileMode(page)).toBeVisible();
      await expectAccessible(page, testInfo, `mat-mode-${theme}`);
    });
  }
});
