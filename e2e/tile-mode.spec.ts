import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, boardObjects, fakeRecognition, lastAnnouncement, openApp, say } from "./helpers";

/** The tile mode (roadmap 2.26, Track O step O2): tiles dragged from the tray, moved, snapped, turned, flipped and taken away. */

type Piece = { kind: "one" | "x" | "xx"; sign: "positive" | "negative"; x: number; y: number; turned: boolean };
type Mat = {
  id: string;
  type: "tiles";
  pieces: Record<string, Piece>;
  unit: number;
  size: { width: number; height: number };
};
const SHOTS = "/tmp/claude-0/s/618840262453/scratchpad/track-o";
const X = 3.6;

const mats = async (page: Page) => ((await boardObjects(page)) as unknown as Mat[]).filter((o) => o.type === "tiles");
const pieces = async (page: Page) => Object.entries((await mats(page))[0]!.pieces).map(([id, p]) => ({ id, ...p }));
const mode = (page: Page) => page.getByTestId("tile-mode");
const bank = (page: Page, kind: string, sign: "positive" | "negative" = "positive") =>
  page.getByTestId(`bank-${kind}-${sign}`);
const tileEl = (page: Page, id: string) => mode(page).locator(`[data-tile-button="${id}"]`);

async function centre(el: Locator) {
  const b = (await el.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}
/** Pixels in a tile unit, and the mat card's corner. */
async function frame(page: Page) {
  const card = (await page.getByTestId("tile-card").boundingBox())!;
  const mat = (await mats(page))[0]!;
  return { card, u: card.width / (mat.size.width / mat.unit) };
}
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, release = true) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 6 });
  if (release) await page.mouse.up();
}
/** Where a tile of `kind` lies when its middle is at (tx, ty) tile units on the mat. */
async function onMat(page: Page, tx: number, ty: number) {
  const { card, u } = await frame(page);
  return { x: card.x + tx * u, y: card.y + ty * u };
}
async function openMode(page: Page) {
  await openApp(page);
  await addWithKeyboard(page, { kind: "Algebra tiles", x: 100, y: 100 });
  await page.getByRole("toolbar", { name: "Algebra tiles tools" }).getByRole("button", { name: "Edit tiles" }).click();
  await expect(mode(page)).toBeVisible();
  await expect(page.getByTestId("tile-tray")).toBeVisible();
  // The mat fades in as the board zooms to it.
  await expect(page.getByTestId("tile-card").locator("..")).toHaveCSS("opacity", "1");
  // ...and the board behind it finishes zooming.
  await page.waitForTimeout(600);
}
/** Drops a new tile from the tray with its middle at (tx, ty) tile units. */
async function dropFromTray(
  page: Page,
  kind: string,
  tx: number,
  ty: number,
  sign: "positive" | "negative" = "positive",
) {
  await drag(page, await centre(bank(page, kind, sign)), await onMat(page, tx, ty));
}
const undoStep = async (page: Page) => {
  await page.getByRole("button", { name: /^Undo/ }).click();
};

test.describe("the tile mode: tray, moving and snapping", () => {
  test("a tap on a tray tile adds it at the next free spot, said aloud, and one undo takes it back", async ({
    page,
  }) => {
    await openMode(page);
    await expect(page.getByTestId("tile-tray").getByRole("button")).toHaveCount(6);
    await bank(page, "x").click();
    await expect.poll(async () => (await pieces(page)).length).toBe(1);
    expect(await lastAnnouncement(page)).toBe("Added 1 x tile");
    await bank(page, "one", "negative").click();
    await expect.poll(async () => (await pieces(page)).length).toBe(2);
    const [a, b] = await pieces(page);
    // The two did not land on each other.
    expect(a!.x === b!.x && a!.y === b!.y).toBe(false);
    await expect(page.getByTestId("tile-sum")).toHaveText("x − 1");
    await undoStep(page);
    await expect.poll(async () => (await pieces(page)).length).toBe(1);
  });

  test("dragging a tile from the tray puts it where it is let go, as one undo step", async ({ page }) => {
    await openMode(page);
    await dropFromTray(page, "xx", 6, 4);
    await expect.poll(async () => (await pieces(page)).length).toBe(1);
    const [p] = await pieces(page);
    expect(p).toMatchObject({ kind: "xx", sign: "positive", turned: false });
    // Its middle is where it was let go (to within a tile unit).
    expect(Math.abs(p!.x + X / 2 - 6)).toBeLessThan(1);
    expect(Math.abs(p!.y + X / 2 - 4)).toBeLessThan(1);
    await undoStep(page);
    await expect.poll(async () => (await pieces(page)).length).toBe(0);
  });

  test("a tile snaps flush to the end of an x tile, with a highlight mid-drag", async ({ page }) => {
    await openMode(page);
    await dropFromTray(page, "x", 5, 3);
    await expect.poll(async () => (await pieces(page)).length).toBe(1);
    const [x] = await pieces(page);
    // Bring a 1 tile close to the x tile's right end but not touching, and look before letting go.
    const target = await onMat(page, x!.x + X + 0.9, x!.y + 0.8);
    await drag(page, await centre(bank(page, "one")), target, false);
    await expect(page.getByTestId("snap-edge")).toBeAttached();
    await expect(page.getByTestId("tile-preview")).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/3-drag-mid-snap.png` });
    await page.mouse.up();
    await expect.poll(async () => (await pieces(page)).length).toBe(2);
    const one = (await pieces(page)).find((p) => p.kind === "one")!;
    expect(one.x).toBeCloseTo(x!.x + X, 2);
    expect(one.y).toBeCloseTo(x!.y, 2);
  });

  test("a 1 tile does not snap to the long side of an x tile", async ({ page }) => {
    await openMode(page);
    await dropFromTray(page, "x", 5, 3);
    await expect.poll(async () => (await pieces(page)).length).toBe(1);
    const [x] = await pieces(page);
    await drag(page, await centre(bank(page, "one")), await onMat(page, x!.x + 1.8, x!.y + 1.9), false);
    // Nothing but the x tile's ends match a 1 tile, and those are far away.
    await expect(page.getByTestId("snap-edge")).toHaveCount(0);
    await page.mouse.up();
  });

  test("a lone x tile turns by itself to meet a side that runs the other way", async ({ page }) => {
    await openMode(page);
    await dropFromTray(page, "xx", 5, 5);
    await expect.poll(async () => (await pieces(page)).length).toBe(1);
    const [xx] = await pieces(page);
    // Lying across, brought up to the big tile's right side: it stands up to fit along it.
    await drag(page, await centre(bank(page, "x")), await onMat(page, xx!.x + X + 0.4 + X / 2, xx!.y + 0.9), true);
    await expect.poll(async () => (await pieces(page)).length).toBe(2);
    const x = (await pieces(page)).find((p) => p.kind === "x")!;
    expect(x.turned).toBe(true);
    expect(x.x).toBeCloseTo(xx!.x + X, 1);
  });

  test("moving a tile is one undo step, and a group moves together", async ({ page }) => {
    await openMode(page);
    await dropFromTray(page, "one", 3, 3);
    await dropFromTray(page, "one", 3, 6);
    await expect.poll(async () => (await pieces(page)).length).toBe(2);
    const before = await pieces(page);
    // Box-select both, then drag one of them.
    const { card, u } = await frame(page);
    await drag(page, { x: card.x + 1 * u, y: card.y + 1.5 * u }, { x: card.x + 6 * u, y: card.y + 9 * u });
    await expect(mode(page).locator("[data-selected]")).toHaveCount(2);
    const first = await centre(tileEl(page, before[0]!.id));
    await drag(page, first, { x: first.x + 6 * u, y: first.y + 1 * u });
    await expect.poll(async () => (await pieces(page))[0]!.x).toBeGreaterThan(before[0]!.x + 4);
    const after = await pieces(page);
    // Same shift for both.
    expect(after[0]!.x - before[0]!.x).toBeCloseTo(after[1]!.x - before[1]!.x, 1);
    expect(after[0]!.y - before[0]!.y).toBeCloseTo(after[1]!.y - before[1]!.y, 1);
    expect(await lastAnnouncement(page)).toMatch(/^Moved 2 tiles/);
    await undoStep(page);
    await expect.poll(async () => (await pieces(page))[0]!.x).toBeCloseTo(before[0]!.x, 1);
    expect((await pieces(page))[1]!.x).toBeCloseTo(before[1]!.x, 1);
  });

  test("Shift-click adds a tile to the picked ones and takes it off again", async ({ page }) => {
    await openMode(page);
    await bank(page, "x").click();
    await bank(page, "one").click();
    await expect.poll(async () => (await pieces(page)).length).toBe(2);
    const [a, b] = await pieces(page);
    await tileEl(page, a!.id).click();
    await page.keyboard.down("Shift");
    await tileEl(page, b!.id).click();
    await page.keyboard.up("Shift");
    await expect(mode(page).locator("[data-selected]")).toHaveCount(2);
    await page.keyboard.down("Shift");
    await tileEl(page, a!.id).click();
    await page.keyboard.up("Shift");
    await expect(mode(page).locator("[data-selected]")).toHaveCount(1);
  });
});

test.describe("the tile mode: the small bar, turning and flipping", () => {
  test("the bar sits in clear space and Flip, Rotate and Delete work on the picked tile", async ({ page }) => {
    await openMode(page);
    await bank(page, "x").click();
    await bank(page, "one").click();
    await expect.poll(async () => (await pieces(page)).length).toBe(2);
    const [x, one] = await pieces(page);
    // No bar until a tile is picked.
    await expect(page.getByTestId("tile-bar")).toHaveCount(0);
    await tileEl(page, x!.id).click();
    const toolbar = page.getByRole("toolbar", { name: "Tile actions" });
    await expect(toolbar).toBeVisible();
    // It hides no tile, the tray or the top line.
    const bb = (await toolbar.boundingBox())!;
    const hits = (b: { x: number; y: number; width: number; height: number }) =>
      bb.x < b.x + b.width && b.x < bb.x + bb.width && bb.y < b.y + b.height && b.y < bb.y + bb.height;
    for (const el of [tileEl(page, x!.id), tileEl(page, one!.id), page.getByTestId("tile-tray")])
      expect(hits((await el.boundingBox())!), "the bar covers something").toBe(false);
    const top = (await page.getByRole("heading", { name: /Tile mode/ }).boundingBox())!;
    expect(bb.y).toBeGreaterThan(top.y);
    for (const name of ["Flip", "Rotate", "Delete"]) {
      const b = (await toolbar.getByRole("button", { name }).boundingBox())!;
      expect(b.height).toBeGreaterThanOrEqual(40);
    }
    await page.screenshot({ path: `${SHOTS}/4-small-bar.png` });

    await toolbar.getByRole("button", { name: "Flip" }).click();
    await expect.poll(async () => (await pieces(page)).find((p) => p.id === x!.id)!.sign).toBe("negative");
    expect(await lastAnnouncement(page)).toBe("Flipped to a negative x tile");
    await toolbar.getByRole("button", { name: "Rotate" }).click();
    await expect.poll(async () => (await pieces(page)).find((p) => p.id === x!.id)!.turned).toBe(true);
    // A 1 tile has nothing to rotate.
    await tileEl(page, one!.id).click();
    await expect(toolbar.getByRole("button", { name: "Rotate" })).toHaveCount(0);
    await toolbar.getByRole("button", { name: "Delete" }).click();
    await expect.poll(async () => (await pieces(page)).length).toBe(1);
    expect(await lastAnnouncement(page)).toBe("1 1 tile taken away");
  });

  test("the keys R, F and Delete do the same, and Ctrl+A picks every tile", async ({ page }) => {
    await openMode(page);
    await bank(page, "x").click();
    await bank(page, "x", "negative").click();
    await expect.poll(async () => (await pieces(page)).length).toBe(2);
    await page.keyboard.press("Control+a");
    await expect(mode(page).locator("[data-selected]")).toHaveCount(2);
    await page.keyboard.press("f");
    await expect.poll(async () => (await pieces(page)).map((p) => p.sign).sort()).toEqual(["negative", "positive"]);
    await page.keyboard.press("r");
    await expect.poll(async () => (await pieces(page)).every((p) => p.turned)).toBe(true);
    await page.keyboard.press("Delete");
    await expect.poll(async () => (await pieces(page)).length).toBe(0);
    await page.keyboard.press("Delete");
    expect(await lastAnnouncement(page, "assertive")).toMatch(/^Pick a tile first/);
  });
});

test.describe("the tile mode: four ways to take tiles away", () => {
  const two = async (page: Page) => {
    await openMode(page);
    await bank(page, "x").click();
    await bank(page, "one").click();
    await expect.poll(async () => (await pieces(page)).length).toBe(2);
    return (await pieces(page))[1]!;
  };

  test("drag it back to the tray", async ({ page }) => {
    const one = await two(page);
    await drag(page, await centre(tileEl(page, one.id)), await centre(page.getByTestId("tile-tray")));
    await expect.poll(async () => (await pieces(page)).length).toBe(1);
    expect(await lastAnnouncement(page)).toBe("1 1 tile taken away");
  });

  test("drag it off the mat", async ({ page }) => {
    const one = await two(page);
    const { card } = await frame(page);
    await drag(page, await centre(tileEl(page, one.id)), { x: card.x + card.width / 2, y: card.y - 24 });
    await expect.poll(async () => (await pieces(page)).length).toBe(1);
    await undoStep(page);
    await expect.poll(async () => (await pieces(page)).length).toBe(2);
  });

  test("let go on the trash spot that shows in a corner while dragging", async ({ page }) => {
    const one = await two(page);
    await expect(page.getByTestId("tile-trash")).toHaveCount(0);
    await drag(page, await centre(tileEl(page, one.id)), await onMat(page, 3, 3), false);
    const trash = page.getByTestId("tile-trash");
    await expect(trash).toBeVisible();
    const tb = (await trash.boundingBox())!;
    const card = (await page.getByTestId("tile-card").boundingBox())!;
    // In a corner of the mat, and a big enough target.
    expect(tb.x + tb.width).toBeGreaterThan(card.x + card.width - 24);
    expect(tb.y + tb.height).toBeGreaterThan(card.y + card.height - 24);
    expect(tb.height).toBeGreaterThanOrEqual(40);
    await page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await pieces(page)).length).toBe(1);
    await expect(page.getByTestId("tile-trash")).toHaveCount(0);
  });

  test("pick it and press Delete", async ({ page }) => {
    const one = await two(page);
    await tileEl(page, one.id).click();
    await page.keyboard.press("Delete");
    await expect.poll(async () => (await pieces(page)).length).toBe(1);
  });
});

test.describe("the tile mode: by voice", () => {
  test("select, flip, rotate and delete are said, with no extra confirmation", async ({ page }) => {
    await fakeRecognition(page);
    await openMode(page);
    await bank(page, "x").click();
    await bank(page, "xx", "negative").click();
    await bank(page, "xx", "negative").click();
    await expect.poll(async () => (await pieces(page)).length).toBe(3);
    const talk = async (words: string) => {
      await page.keyboard.down("Shift");
      await page.keyboard.down("Space");
      await say(page, words);
      await page.keyboard.up("Space");
      await page.keyboard.up("Shift");
      await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
    };
    await talk("select the x tile");
    await expect(mode(page).locator("[data-selected]")).toHaveCount(1);
    await talk("rotate it");
    await expect.poll(async () => (await pieces(page)).find((p) => p.kind === "x")!.turned).toBe(true);
    await talk("flip it");
    await expect.poll(async () => (await pieces(page)).find((p) => p.kind === "x")!.sign).toBe("negative");
    await talk("select all negative x squared tiles");
    await expect(mode(page).locator("[data-selected]")).toHaveCount(2);
    await talk("delete them");
    await expect.poll(async () => (await pieces(page)).length).toBe(1);
    // The board's own tile commands still work in the mode.
    await talk("add two x tiles");
    await expect.poll(async () => (await pieces(page)).length).toBe(3);
  });
});

test("screenshots: the bank, a mat on the board", async ({ page }) => {
  await openMode(page);
  await bank(page, "xx").click();
  await bank(page, "x").click();
  await bank(page, "one", "negative").click();
  await bank(page, "one").click();
  await expect.poll(async () => (await pieces(page)).length).toBe(4);
  // The board's own handles for the mat (resize corners, the rotation circle) are hidden in the mode, and the mode's
  // mat lies on the board's mat (the zoom and the card use the same room).
  await expect(page.locator(".mc-handles").first()).toBeHidden();
  // No board handle, rotation handle or connection port dot shows on the mat in the mode.
  await expect(page.locator(".mc-handle-dot:visible")).toHaveCount(0);
  expect(
    await page.evaluate(
      () =>
        [...document.querySelectorAll(".mc-connect-point, .mc-connect-mark")].filter((e) =>
          e.checkVisibility({ visibilityProperty: true }),
        ).length,
    ),
  ).toBe(0);
  // The first tile brings the sum's line above the mat, so the card moves, and the board follows it a frame or so
  // later: both boxes are read again until they agree.
  await expect(async () => {
    const outline = (await page.locator(".mc-selection-outline").first().boundingBox())!;
    const card = (await page.getByTestId("tile-card").boundingBox())!;
    expect(Math.abs(outline.x - card.x)).toBeLessThan(3);
    expect(Math.abs(outline.y - card.y)).toBeLessThan(3);
    expect(Math.abs(outline.width - card.width)).toBeLessThan(4);
    expect(Math.abs(outline.height - card.height)).toBeLessThan(4);
  }).toPass();
  // Zero pairs are a labelled button, unavailable until a pair touches.
  await expect(page.getByRole("button", { name: "Remove zero pairs" })).toHaveAttribute("aria-disabled", "true");
  await page.screenshot({ path: `${SHOTS}/2-tile-mode-bank.png` });
  await page.screenshot({ path: `${SHOTS}/fix-corner-handle.png` });
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(mode(page)).toBeHidden();
  // Outside the mode the mat's handles and ports are back.
  await expect(page.locator(".mc-handle-dot").first()).toBeVisible();
  await expect(page.locator(".mc-connect-point").first()).toBeAttached();
  await page.screenshot({ path: `${SHOTS}/1-board-mat.png` });
});
