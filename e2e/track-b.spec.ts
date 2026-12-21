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
} from "./helpers";
import { chooseKeyByName } from "./bigKeyboardKeys";

/**
 * Track B, the whole track (roadmap 2.10, Step B4): one problem taken from start to finish with one way of working
 * at a time. Make algebra tiles, turn 2x + 3 = 7 into a mat and solve it, then factor x² + 5x + 6 in an X-box and
 * write the factored form. The pieces are in algebra-tiles.spec.ts and x-box.spec.ts; these do the whole flow.
 */

type Counts = { one: number; negOne: number; x: number; negX: number; xx: number; negXx: number };
type Piece = { kind: "one" | "x" | "xx"; sign: "positive" | "negative"; x: number; turned: boolean };
type Tiles = {
  id: string;
  type: "tiles";
  pieces: Record<string, Piece>;
  matLayout: "plain" | "equation" | "area";
  equalsX?: number;
  unit: number;
  size: { width: number; height: number };
  equation?: string;
};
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
const left = (m: Tiles) => countsOn(m, "left");
const right = (m: Tiles) => countsOn(m, "right");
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
type Box = { id: string; type: "xbox"; a: number; b: number; c: number; entries: Record<string, number> };
type Eq = { id: string; type: "equation"; latex: string };

const THEMES = ["light", "dark", "high-contrast"] as const;
const of = async <T extends { type: string }>(page: Page, type: string) =>
  ((await boardObjects(page)) as unknown as T[]).filter((o) => o.type === type);
const sets = async (page: Page) => (await of<Tiles>(page, "tiles")).filter((o) => o.matLayout !== "equation");
const mats = async (page: Page) => (await of<Tiles>(page, "tiles")).filter((o) => o.matLayout === "equation");
const boxes = (page: Page) => of<Box>(page, "xbox");
const equations = (page: Page) => of<Eq>(page, "equation");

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

test.describe("Track B, one input method at a time", () => {
  test("by voice only: tiles, 2x + 3 = 7 solved on a mat, and x² + 5x + 6 factored in an X-box", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await focusBoard(page);

    // Make tiles.
    await talk(page, "add two x tiles");
    await talk(page, "add three one tiles");
    await expect.poll(async () => countsOn((await sets(page))[0]!)).toMatchObject({ x: 2, one: 3 });
    await talk(page, "add a negative x tile");
    await talk(page, "remove zero pairs");
    await expect.poll(() => lastAnnouncement(page)).toContain("No zero pairs are touching");
    await talk(page, "remove a negative x tile");
    await talk(page, "remove an x tile");
    await expect.poll(async () => countsOn((await sets(page))[0]!)).toMatchObject({ x: 1, negX: 0 });

    // The equation, said and checked, then its mat.
    await talk(page, "add equation 2x plus 3 equals 7");
    await expect(page.getByTestId("inline-math")).toHaveJSProperty("value", "2x+3=7");
    await talk(page, "done");
    await expect.poll(async () => (await equations(page)).length).toBe(1);
    await talk(page, "make an equation mat");
    await expect.poll(async () => (await mats(page)).length).toBe(1);
    expect(left((await mats(page))[0]!)).toMatchObject({ x: 2, one: 3 });
    expect(right((await mats(page))[0]!)).toMatchObject({ one: 7 });

    // Solve: take 3 from both sides, share into 2 equal groups, write the equation.
    await talk(page, "remove three one tiles from both sides");
    await expect.poll(async () => right((await mats(page))[0]!).one).toBe(4);
    await talk(page, "split into 2 equal groups");
    await expect.poll(async () => right((await mats(page))[0]!).one).toBe(2);
    await talk(page, "write the mat as an equation");
    await expect.poll(async () => (await equations(page))[0]!.latex).toBe("x=2");

    // Factor x² + 5x + 6.
    await talk(page, "add equation x squared plus 5x plus 6");
    await expect(page.getByTestId("inline-math")).toHaveJSProperty("value", "x^2+5x+6");
    await talk(page, "done");
    await expect.poll(async () => (await equations(page)).length).toBe(2);
    await talk(page, "make an x box");
    await expect.poll(async () => (await boxes(page)).length).toBe(1);
    expect((await boxes(page))[0]).toMatchObject({ a: 1, b: 5, c: 6, entries: {} });
    await talk(page, "x box product 6");
    await talk(page, "x box sum 5");
    await talk(page, "x box hint");
    await talk(page, "x box factors 2 and 3");
    await expect.poll(async () => (await boxes(page))[0]!.entries).toEqual({ top: 6, bottom: 5, left: 2, right: 3 });
    await talk(page, "write the factored form");
    await expect.poll(async () => (await equations(page)).map((e) => e.latex)).toContain("(x+2)(x+3)=0");
  });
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
/** Moves the ring to each name in turn and chooses it: a path down through the groups to one item. */
async function choose(page: Page, ...names: (RegExp | string)[]) {
  for (const name of names) {
    await scanTo(page, name);
    await page.keyboard.press("Enter");
  }
}
/**
 * Moves the ring over this level until it is on a match, and says whether it got there: false once it has been all
 * the way round, or onto Back (the end of a group). Leaves the ring on the match.
 */
async function scanWithin(page: Page, name: RegExp | string) {
  const first = await labelText(page);
  for (let i = 0; i < 80; i++) {
    const text = await labelText(page);
    if (typeof name === "string" ? text === name : name.test(text)) return true;
    if (text === "Back" || (i > 0 && text === first)) return false;
    await page.keyboard.press("Space");
    await expect.poll(() => labelText(page)).not.toBe(text);
  }
  return false;
}
/**
 * Chooses one item of a group whose items are split into parts ("Add object, part 2"): the ring is on the group's
 * first part. Each part is entered in turn, and left again by its Back, until the item is found and chosen.
 */
async function chooseInParts(page: Page, item: RegExp | string) {
  for (let part = 1; part <= 8; part++) {
    if (!(await scanWithin(page, new RegExp(`, part ${part}$`)))) break;
    await page.keyboard.press("Enter");
    if (await scanWithin(page, item)) {
      await page.keyboard.press("Enter");
      return;
    }
    await scanTo(page, "Back");
    await page.keyboard.press("Enter");
  }
  throw new Error(`No part held ${String(item)}; the ring is on ${await labelText(page)}`);
}
/** Takes the ring back to the top of the screen: out of whatever group it is in, until it reaches the Dock. */
async function toTop(page: Page) {
  for (let i = 0; i < 8; i++) {
    if (await scanWithin(page, "Dock")) return;
    await scanTo(page, "Back");
    await page.keyboard.press("Enter");
  }
  throw new Error(`The ring never got back to the top; it is on ${await labelText(page)}`);
}
/**
 * Chooses a button of the selected object's bar. The ring may be on the bar as a whole or already inside it (on its
 * first part), so it is taken in if it is not in yet. `then` is an item of the menu the button opens.
 */
async function chooseFromBar(page: Page, bar: string, button: string, then?: string) {
  if (!/, part \d+$/.test(await labelText(page))) await choose(page, bar);
  await chooseInParts(page, button);
  // The object menu is scanned as its parts: the tile row, then each labeled group; Algebra tiles and An X-box are in Show as.
  if (then) await choose(page, "Menu", ...(then === "Algebra tiles" || then === "An X-box" ? [/^Show as/] : []), then);
}
/** Chooses a key of the big keyboard by name: its tab first when it is not open, then the keyboard, the row, the key. */
async function chooseKey(page: Page, name: string) {
  await chooseKeyByName(page, (group, key) => choose(page, "On-screen keyboard", group, key), name);
}
const keyboardOpen = (page: Page) => page.getByTestId("big-keyboard");

test.describe("Track B with two switches only", () => {
  test("tiles, 2x + 3 = 7 solved on a mat, and x² + 5x + 6 factored in an X-box", async ({ page }) => {
    // About fifty choices, each a walk of the ring; the X-box's boxes are filled by +1 presses.
    test.setTimeout(240_000);
    await seed(page, {
      scanning: "two",
      mathKeyboard: "big",
      typingKeys: "scan",
      boardPanel: { open: true, tab: "details" },
    });
    await countPointerPresses(page);
    await openApp(page);
    await focusBoard(page);
    // The first Enter starts the ring; from here on only Space and Enter are pressed.
    await page.keyboard.press("Enter");

    // Make a mat: Add object, Algebra tiles, Add. Its bar has Edit tiles, which opens the tile mode; Done goes back.
    await choose(page, "Dock", "Tools, part 5", "Add object", "Add object", "Add object, part 2", "Algebra tiles");
    await choose(page, "Add object", "Add object, part 3", "Add the algebra tiles");
    await expect.poll(async () => (await sets(page)).length).toBe(1);
    const tilesBar = "Algebra tiles tools";
    await chooseFromBar(page, tilesBar, "Edit tiles");
    await expect(tileMode(page)).toBeVisible();
    // In the mode, the tray's +x tile is chosen to add a tile, then Done.
    await choose(page, /^Tile mode/);
    await chooseInParts(page, "Add a tile: x");
    await expect.poll(async () => Object.keys((await sets(page))[0]!.pieces).length).toBe(1);
    await choose(page, /^Tile mode/);
    await chooseInParts(page, "Done");
    await expect(tileMode(page)).toBeHidden();

    // The equation, typed on the big keyboard: Add object, Formula, its keyboard, six keys, Add the formula.
    await toTop(page);
    await choose(page, "Dock", "Tools, part 5", "Add object", "Add object", "Add object, part 2", "Formula");
    await choose(page, "Add object", "Add object, part 3", "Math keyboard for Formula");
    await expect(keyboardOpen(page)).toBeVisible();
    await chooseKey(page, "2");
    await chooseKey(page, "x");
    await chooseKey(page, "Plus");
    await chooseKey(page, "3");
    await chooseKey(page, "Equals");
    await chooseKey(page, "7");
    await expect(page.getByRole("dialog", { name: "Add object" }).locator("math-field")).toHaveJSProperty(
      "value",
      "2x+3=7",
    );
    await choose(page, "Done typing");
    await choose(page, "Add object", "Add object, part 3", "Add the formula");
    await expect.poll(async () => (await equations(page)).length).toBe(1);

    // The mat: Show with tiles on the equation's bar; the tiles' moves are made in the tile mode (O2 and O3).
    await chooseFromBar(page, "Equation tools", "More", "Algebra tiles");
    await expect.poll(async () => (await mats(page)).length).toBe(1);
    expect(left((await mats(page))[0]!)).toMatchObject({ x: 2, one: 3 });
    expect(right((await mats(page))[0]!)).toMatchObject({ one: 7 });

    // The quadratic, typed the same way: x, its exponent 2, out of the exponent, + 5 x + 6.
    await toTop(page);
    await choose(page, "Dock", "Tools, part 5", "Add object", "Add object", "Add object, part 2", "Formula");
    await choose(page, "Add object", "Add object, part 3", "Math keyboard for Formula");
    await chooseKey(page, "x");
    await chooseKey(page, "xⁿ exponent");
    await chooseKey(page, "2");
    await chooseKey(page, "Right");
    await chooseKey(page, "Plus");
    await chooseKey(page, "5");
    await chooseKey(page, "x");
    await chooseKey(page, "Plus");
    await chooseKey(page, "6");
    await expect(page.getByRole("dialog", { name: "Add object" }).locator("math-field")).toHaveJSProperty(
      "value",
      "x^2+5x+6",
    );
    await choose(page, "Done typing");
    await choose(page, "Add object", "Add object, part 3", "Add the formula");
    await expect.poll(async () => (await equations(page)).length).toBe(2);

    // The X-box, made from it; its boxes are filled with the bar's Change a box menu, a choice each.
    await chooseFromBar(page, "Equation tools", "More", "An X-box");
    await expect.poll(async () => (await boxes(page)).length).toBe(1);
    expect((await boxes(page))[0]).toMatchObject({ a: 1, b: 5, c: 6, entries: {} });
    const xboxBar = "X-box tools";
    const addToBox = async (box: string) => {
      await toTop(page);
      await chooseFromBar(page, xboxBar, "Change a box", `Add 1 to the ${box} box`);
    };
    for (const [box, times] of [
      ["top", 6],
      ["bottom", 5],
      ["left", 2],
    ] as const)
      for (let i = 0; i < times; i++) await addToBox(box);
    // The right box by the +1 buttons of the details, which the ring reaches too.
    await chooseFromBar(page, xboxBar, "Fill in the boxes");
    await expect(page.getByTestId("xbox-details")).toBeVisible();
    for (let i = 0; i < 3; i++) {
      await toTop(page);
      await choose(page, "Board panel");
      await chooseInParts(page, "+1 to the right box");
    }
    await expect.poll(async () => (await boxes(page))[0]!.entries).toEqual({ top: 6, bottom: 5, left: 2, right: 3 });
    await expect(page.getByTestId("xbox-note-right")).toContainText("✓ Right");

    // Write the factored form from the bar.
    await toTop(page);
    await chooseFromBar(page, "X-box tools", "Write factored form");
    await expect.poll(async () => (await equations(page)).map((e) => e.latex)).toContain("(x+2)(x+3)=0");
    expect(await presses(page)).toBe(0);
  });
});

test.describe("Track B with dwell only", () => {
  test("tiles, 2x + 3 = 7 solved on a mat, and x² + 5x + 6 factored in an X-box", async ({ page }) => {
    test.setTimeout(240_000);
    await seed(page, {
      dwell: true,
      dwellMs: 500,
      mathKeyboard: "big",
      scanning: "off",
      boardPanel: { open: true, tab: "details" },
    });
    await countPointerPresses(page);
    await openApp(page);
    const slow = { timeout: 15_000 };

    /** Rests the pointer on something until dwell presses it: it is first taken to a quiet corner, so nothing is "spent". */
    const rest = async (el: Locator) => {
      await expect(el).toBeVisible();
      await page.mouse.move(2, 898);
      const box = (await el.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    };
    const bar = (name: string) => page.getByRole("toolbar", { name });
    const fromBar = async (toolbar: string, button: string, item?: string) => {
      await rest(bar(toolbar).getByRole("button", { name: button, exact: true }));
      if (item) await rest(page.getByRole("menuitem", { name: item, exact: true }));
    };
    const key = (name: string) => page.getByTestId("big-keyboard").locator(`[data-big-key="${name}"]`);
    const typeKeys = async (field: Locator, ...keys: string[]) => {
      for (const k of keys) {
        const before = await field.evaluate((f) => (f as unknown as { value: string }).value);
        await rest(key(k));
        if (k === "Right") {
          // Moving the caret changes no value: the ring fills, and is gone once the key has been pressed.
          await expect(page.locator(".mc-dwell-ring")).toBeVisible();
          await expect(page.locator(".mc-dwell-ring")).toHaveCount(0, slow);
        } else
          await expect
            .poll(() => field.evaluate((f) => (f as unknown as { value: string }).value), slow)
            .not.toBe(before);
      }
    };
    const dialog = page.getByRole("dialog", { name: "Add object" });
    const addObject = async (kind: string) => {
      await rest(page.getByRole("button", { name: "Add object", exact: true }));
      await expect(dialog).toBeVisible();
      await rest(dialog.getByRole("radio", { name: kind, exact: true }));
      await expect(dialog.getByRole("radio", { name: kind, exact: true })).toBeChecked(slow);
    };

    // Make a mat, and rest on Edit tiles to open the tile mode and on Done to leave it.
    await addObject("Algebra tiles");
    await rest(dialog.getByRole("button", { name: /^Add the/ }));
    await expect.poll(async () => (await sets(page)).length, slow).toBe(1);
    await rest(bar("Algebra tiles tools").getByRole("button", { name: "Edit tiles", exact: true }));
    await expect(tileMode(page)).toBeVisible(slow);
    // Resting on the tray's +x tile adds one; resting on Done leaves.
    await rest(tileMode(page).getByRole("button", { name: "Add a tile: x", exact: true }));
    await expect.poll(async () => Object.keys((await sets(page))[0]!.pieces).length, slow).toBe(1);
    await rest(tileMode(page).getByRole("button", { name: "Done", exact: true }));
    await expect(tileMode(page)).toBeHidden(slow);

    // 2x + 3 = 7, typed on the big keyboard by resting on its keys.
    await addObject("Formula");
    await rest(dialog.getByRole("button", { name: "Math keyboard for Formula" }));
    await expect(page.getByTestId("big-keyboard")).toBeVisible();
    await typeKeys(dialog.locator("math-field"), "2", "x", "Plus", "3", "Equals", "7");
    await expect(dialog.locator("math-field")).toHaveJSProperty("value", "2x+3=7");
    await rest(dialog.getByRole("button", { name: /^Add the/ }));
    await expect.poll(async () => (await equations(page)).length, slow).toBe(1);

    // The mat from the equation.
    await fromBar("Equation tools", "More", "Algebra tiles");
    await expect.poll(async () => (await mats(page)).length, slow).toBe(1);
    expect(right((await mats(page))[0]!)).toMatchObject({ one: 7 });

    // x² + 5x + 6, and its X-box.
    await addObject("Formula");
    await rest(dialog.getByRole("button", { name: "Math keyboard for Formula" }));
    await expect(page.getByTestId("big-keyboard")).toBeVisible();
    await typeKeys(dialog.locator("math-field"), "x", "Exponent", "2", "Right", "Plus", "5", "x", "Plus", "6");
    await expect(dialog.locator("math-field")).toHaveJSProperty("value", "x^2+5x+6");
    await rest(dialog.getByRole("button", { name: /^Add the/ }));
    await expect.poll(async () => (await equations(page)).length, slow).toBe(2);
    await fromBar("Equation tools", "More", "An X-box");
    await expect.poll(async () => (await boxes(page)).length, slow).toBe(1);
    // The bar's Change a box menu: a rest to open it, a rest on an item, with nothing to type and nothing to scroll to.
    let soFar = 0;
    for (const [name, times] of [
      ["top", 6],
      ["bottom", 5],
      ["left", 2],
      ["right", 3],
    ] as const) {
      for (let i = 1; i <= times; i++) {
        await fromBar("X-box tools", "Change a box", `Add 1 to the ${name} box`);
        await expect.poll(async () => (await boxes(page))[0]!.entries[name], slow).toBe(i);
        soFar++;
      }
    }
    expect(soFar).toBe(16);
    await rest(bar("X-box tools").getByRole("button", { name: "Fill in the boxes", exact: true }));
    await expect(page.getByTestId("xbox-note-right")).toContainText("✓ Right", slow);
    await fromBar("X-box tools", "Write factored form");
    await expect.poll(async () => (await equations(page)).map((e) => e.latex), slow).toContain("(x+2)(x+3)=0");
    // Resting never pressed anything: no mouse, pen or touch press was made.
    expect(await presses(page)).toBe(0);
  });
});

test.describe("Track B read aloud", () => {
  test("a set of tiles, a mat and an X-box are each read aloud, with what they add up to and their checks", async ({
    page,
  }) => {
    await fakeSpeech(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "x^2+5x+6=0", x: 40, y: 40 });
    const spokenText = async () => {
      await leaveTileMode(page);
      await page.getByRole("button", { name: "Read selected" }).click();
      const strip = page.getByTestId("reading-strip");
      await expect(strip).toBeVisible();
      const text = (await strip.textContent()) ?? "";
      await strip.getByRole("button", { name: "Stop reading" }).click();
      return text;
    };
    const ask = async (text: string) => {
      await leaveTileMode(page);
      await page.getByRole("combobox", { name: "What would you like to do?" }).fill(text);
      await page.keyboard.press("Enter");
      await expect(page.getByRole("listbox", { name: "Things to do" })).toHaveCount(0);
    };
    await focusBoard(page);
    await ask("add two x tiles");
    await ask("add three negative ones");
    await expect.poll(async () => (await sets(page)).length).toBe(1);
    const tiles = await spokenText();
    expect(tiles).toContain("Algebra tiles");
    expect(tiles).toContain("2 x tiles");
    expect(tiles).toContain("3 negative 1 tiles");
    expect(tiles).toContain("Equals 2 x minus 3");

    await ask("select equation 1");
    await ask("make an equation mat");
    await expect.poll(async () => (await mats(page)).length).toBe(1);
    const mat = await spokenText();
    expect(mat).toContain("Equation mat");
    expect(mat).toContain("Left side:");
    expect(mat).toContain("Right side:");
    expect(mat).toContain("Linked to");

    await ask("select equation 1");
    await ask("make an x box");
    await expect.poll(async () => (await boxes(page)).length).toBe(1);
    await ask("x box product 6");
    await ask("x box sum 4");
    const box = await spokenText();
    expect(box).toContain("X-box for x squared plus 5 x plus 6");
    expect(box).toContain("Top box (the product): 6, right");
    expect(box).toContain("Bottom box (the sum): 4, not yet");
    expect(box).toContain("Left box");
  });
});

/** Axe at the Largest button size in a theme: the bar, a menu of it and the details open. */
const largest = (theme: string) => ({ theme, buttonSize: "largest" });

test.describe("Track B at the largest buttons, in every theme", () => {
  for (const theme of THEMES) {
    test(`axe passes on a mat and on an X-box, ${theme} theme`, async ({ page }, testInfo) => {
      await seed(page, largest(theme));
      await openApp(page);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.locator("html")).toHaveAttribute("data-targets", "largest");
      const ask = async (text: string) => {
        await leaveTileMode(page);
        await page.getByRole("combobox", { name: "What would you like to do?" }).fill(text);
        await page.keyboard.press("Enter");
        await expect(page.getByRole("listbox", { name: "Things to do" })).toHaveCount(0);
      };
      await focusBoard(page);
      await ask("make an equation mat");
      await ask("add two x tiles to the left side");
      await ask("add three negative one tiles to the left side");
      await ask("add four one tiles to the right side");
      await ask("add a negative x tile to the right side");
      await expect.poll(async () => (await mats(page)).length).toBe(1);
      await leaveTileMode(page);
      const matBar = page.getByRole("toolbar", { name: "Algebra tiles tools" });
      await expect(matBar).toBeVisible();
      await expectAccessible(page, testInfo, `track-b-mat-${theme}`);
      await matBar.getByRole("button", { name: "Edit tiles", exact: true }).click();
      await expect(tileMode(page)).toBeVisible();
      await expectAccessible(page, testInfo, `track-b-mat-mode-${theme}`);
      await page.keyboard.press("Escape");
      await expect(tileMode(page)).toBeHidden();

      await ask("make an x box for x squared minus x minus 12");
      await expect.poll(async () => (await boxes(page)).length).toBe(1);
      await ask("x box product 12");
      await ask("x box sum negative 1");
      await ask("x box factors negative 4 and 3");
      const boxBar = page.getByRole("toolbar", { name: "X-box tools" });
      await expect(boxBar).toBeVisible();
      await boxBar.getByRole("button", { name: "Fill in the boxes", exact: true }).click();
      await expect(page.getByTestId("xbox-details")).toBeVisible();
      await page.getByTestId("xbox-details").getByRole("button", { name: "Hint", exact: true }).click();
      await expectAccessible(page, testInfo, `track-b-xbox-${theme}`);
      // By the keyboard: at the Largest size a tall object's bar is pushed to the top edge, under the top corners, where
      // a pointer can't reach its first row (see "Open" in the Track B Progress line).
      await boxBar.getByRole("button", { name: "Change a box", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("menuitem", { name: "Add 1 to the top box", exact: true })).toBeVisible();
      await expectAccessible(page, testInfo, `track-b-xbox-menu-${theme}`);
    });
  }
});
