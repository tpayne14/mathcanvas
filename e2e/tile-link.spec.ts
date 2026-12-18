import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, boardObjects, lastAnnouncement, openApp, typeMath } from "./helpers";

/**
 * Track O steps O4 and O5 (roadmap 2.26): a mat of tiles linked to an equation, live both ways; the equation mat's
 * quiet ≠; the area frame.
 */

type Piece = { kind: "one" | "x" | "xx"; sign: "positive" | "negative"; x: number; y: number; turned: boolean };
type Mat = {
  id: string;
  type: "tiles";
  pieces: Record<string, Piece>;
  matLayout: "plain" | "equation" | "area";
  variable?: string;
  equalsX?: number;
  balancedFrom?: string;
  unit: number;
  size: { width: number; height: number };
};
type Eq = { id: string; type: "equation"; latex: string };
const SHOTS = "/tmp/claude-0/s/618840262453/scratchpad/track-o";

const objects = async <T>(page: Page, type: string) =>
  ((await boardObjects(page)) as unknown as { type: string }[]).filter((o) => o.type === type) as unknown as T[];
const mats = (page: Page) => objects<Mat>(page, "tiles");
const equations = (page: Page) => objects<Eq>(page, "equation");
const mode = (page: Page) => page.getByTestId("tile-mode");
const bank = (page: Page, kind: string, sign: "positive" | "negative" = "positive") =>
  page.getByTestId(`bank-${kind}-${sign}`);
const pieceCount = async (page: Page) => Object.keys((await mats(page))[0]!.pieces).length;
const sideCount = async (page: Page, kind: string, sign: "positive" | "negative", side: "left" | "right") => {
  const m = (await mats(page))[0]!;
  const e = m.equalsX ?? m.size.width / m.unit / 2;
  return Object.values(m.pieces).filter(
    (p) => p.kind === kind && p.sign === sign && (p.x < e ? "left" : "right") === side,
  ).length;
};

async function centre(el: Locator) {
  const b = (await el.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
}
async function onMat(page: Page, tx: number, ty: number) {
  const card = (await page.getByTestId("tile-card").boundingBox())!;
  const mat = (await mats(page))[0]!;
  const u = card.width / (mat.size.width / mat.unit);
  return { x: card.x + tx * u, y: card.y + ty * u };
}
async function dropFromTray(
  page: Page,
  kind: string,
  tx: number,
  ty: number,
  sign: "positive" | "negative" = "positive",
) {
  await drag(page, await centre(bank(page, kind, sign)), await onMat(page, tx, ty));
}
async function ask(page: Page, text: string) {
  await page.getByRole("combobox", { name: "What would you like to do?" }).fill(text);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox", { name: "Things to do" })).toHaveCount(0);
}
async function leaveMode(page: Page) {
  await mode(page)
    .waitFor({ state: "visible", timeout: 500 })
    .catch(() => {});
  if (await mode(page).isVisible()) {
    await page.keyboard.press("Escape");
    await expect(mode(page)).toBeHidden();
  }
}
async function openMode(page: Page) {
  await page.getByRole("toolbar", { name: "Algebra tiles tools" }).getByRole("button", { name: "Edit tiles" }).click();
  await expect(mode(page)).toBeVisible();
  await expect(page.getByTestId("tile-card").locator("..")).toHaveCSS("opacity", "1");
  await page.waitForTimeout(600);
}
/** An equation on the board, and a mat made from it, linked. */
async function equationAndMat(page: Page, latex: string) {
  await openApp(page);
  await addWithKeyboard(page, { kind: "Formula", latex, x: 170, y: 300 });
  await expect.poll(async () => (await equations(page)).length).toBe(1);
  await ask(page, "make a mat from the equation");
  await expect.poll(async () => (await mats(page)).length).toBe(1);
  await leaveMode(page);
}
/** Types a new equation into the one on the board and saves it. */
async function retype(page: Page, latex: string) {
  const [eq] = await equations(page);
  await page.mouse.click(5, 5);
  await page.locator(`[data-object-id="${eq!.id}"]`).first().click();
  await page.getByTestId("context-bar").getByRole("button", { name: "Edit", exact: true }).click();
  await typeMath(page, page.locator("math-field").first(), latex);
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await equations(page))[0]!.latex).toBe(latex);
}

test.describe("a mat linked to an equation (O4)", () => {
  test("the tiles show the equation, follow it as it is edited, keeping the tiles that stay, and a wire joins them", async ({
    page,
  }) => {
    await equationAndMat(page, "2x+3=7");
    const [m] = await mats(page);
    expect(m!.matLayout).toBe("equation");
    expect(Object.keys(m!.pieces)).toHaveLength(12);
    // The link has its wire, with a letter at each end.
    await expect(page.locator("[data-wire]")).toHaveCount(1);
    await page.screenshot({ path: `${SHOTS}/o4-linked-equation-and-mat.png` });
    const before = m!.pieces;
    await retype(page, "2x+5=7");
    await expect.poll(pieceCount.bind(null, page)).toBe(14);
    const after = (await mats(page))[0]!.pieces;
    for (const [id, p] of Object.entries(before)) expect(after[id]).toEqual(p);
    // Fewer: the surplus goes.
    await retype(page, "x+5=7");
    await expect.poll(pieceCount.bind(null, page)).toBe(13);
  });

  test("moving the tiles rewrites the equation at once, and one undo takes both back", async ({ page }) => {
    await equationAndMat(page, "2x+3=7");
    const [m] = await mats(page);
    await page.getByRole("toolbar", { name: "Algebra tiles tools" }).waitFor();
    await page.locator(`[data-object-id="${m!.id}"]`).first().click();
    await openMode(page);
    await expect(page.getByTestId("tile-status")).toContainText("Following");
    await bank(page, "one").click();
    await expect.poll(async () => (await equations(page))[0]!.latex).toBe("2x+4=7");
    await expect(page.getByTestId("tile-sum")).toHaveText("2x + 4 = 7");
    await page.getByRole("button", { name: /^Undo/ }).click();
    await expect.poll(async () => (await equations(page))[0]!.latex).toBe("2x+3=7");
    await expect.poll(pieceCount.bind(null, page)).toBe(12);
  });

  test("an equation tiles can't show pauses the link: the tiles stay and say so, until it can be shown", async ({
    page,
  }) => {
    await equationAndMat(page, "2x+3=7");
    const before = (await mats(page))[0]!.pieces;
    await retype(page, "x^3=8");
    expect((await mats(page))[0]!.pieces).toEqual(before);
    // Said on the board under the mat, and in the mode.
    await expect(page.locator('[data-part="mat-note"]')).toHaveText("Not linked: this can't be shown with tiles");
    await page.screenshot({ path: `${SHOTS}/o4-paused-link.png` });
    const [m] = await mats(page);
    await page.locator(`[data-object-id="${m!.id}"]`).first().click();
    await openMode(page);
    await expect(page.getByTestId("tile-status")).toHaveText("Not linked: this can't be shown with tiles");
    // A tile change while paused leaves the equation alone.
    await bank(page, "one").click();
    await expect.poll(pieceCount.bind(null, page)).toBe(13);
    expect((await equations(page))[0]!.latex).toBe("x^3=8");
    await page.keyboard.press("Escape");
    await retype(page, "x^2=4");
    await expect.poll(pieceCount.bind(null, page)).toBe(5);
    await expect(page.locator('[data-part="mat-note"]')).toHaveCount(0);
  });

  test("the letter comes from the equation: n tiles for 3n + 1 = 7", async ({ page }) => {
    await equationAndMat(page, "3n+1=7");
    expect((await mats(page))[0]!.variable).toBe("n");
    const [m] = await mats(page);
    await page.locator(`[data-object-id="${m!.id}"]`).first().click();
    await openMode(page);
    await expect(bank(page, "x")).toHaveAccessibleName("Add a tile: n");
    await expect(bank(page, "xx")).toHaveAccessibleName("Add a tile: n²");
    await expect(page.getByTestId("tile-sum")).toHaveText("3n + 1 = 7");
  });
});

test.describe("the equation mat (O5)", () => {
  test("solving 2x + 3 = 7 by hand: a quiet ≠ while the sides don't match, = again when they do", async ({ page }) => {
    await equationAndMat(page, "2x+3=7");
    const [m] = await mats(page);
    await page.locator(`[data-object-id="${m!.id}"]`).first().click();
    await openMode(page);
    const equals = page.locator('[data-testid="tile-card"] [data-part="equals"]');
    await expect(equals).toHaveText("=");
    const takeOne = async (side: "left" | "right") => {
      const mat = (await mats(page))[0]!;
      const e = mat.equalsX ?? mat.size.width / mat.unit / 2;
      const id = Object.entries(mat.pieces).find(
        ([, p]) => p.kind === "one" && p.sign === "positive" && (p.x < e ? "left" : "right") === side,
      )![0];
      await mode(page).locator(`[data-tile-button="${id}"]`).click();
      await page.keyboard.press("Delete");
    };
    // Three ones off the left alone: not balanced, said once and politely, with no explanation.
    await takeOne("left");
    await expect(equals).toHaveText("≠");
    expect(await lastAnnouncement(page)).toBe("Not balanced");
    await takeOne("left");
    await takeOne("left");
    await expect(equals).toHaveText("≠");
    await expect.poll(async () => (await equations(page))[0]!.latex).toBe("2x=7");
    await page.screenshot({ path: `${SHOTS}/o5-unbalanced-equation-mat.png` });
    // Three off the right as well: balanced again, 2x = 4.
    await takeOne("right");
    await takeOne("right");
    await expect(equals).toHaveText("≠");
    await takeOne("right");
    await expect(equals).toHaveText("=");
    await expect.poll(async () => (await equations(page))[0]!.latex).toBe("2x=4");
    expect(await sideCount(page, "one", "positive", "right")).toBe(4);
  });
});

test.describe("the area frame (O5)", () => {
  test("(x + 2)(x + 3): factors along the edges, the inside filled; a wrong fill says 'Fill the rectangle'", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Algebra tiles", x: 100, y: 100 });
    await openMode(page);
    await page.getByTestId("mat-area").click();
    await expect(page.getByTestId("tile-status")).toHaveText(
      "Put a factor along the top edge and along the left edge, like x and 2.",
    );
    // The top factor x + 2, the left factor x + 3.
    await dropFromTray(page, "x", 8, 2.5);
    await dropFromTray(page, "one", 12, 2.5);
    await dropFromTray(page, "one", 13.6, 2.5);
    await dropFromTray(page, "x", 2.7, 8);
    await dropFromTray(page, "one", 2.5, 11.6);
    await dropFromTray(page, "one", 2.5, 13);
    await dropFromTray(page, "one", 2.5, 14.4);
    await expect.poll(pieceCount.bind(null, page)).toBe(7);
    // Only x² inside so far.
    await bank(page, "xx").click();
    await expect(page.getByTestId("tile-status")).toHaveText("Fill the rectangle");
    await page.screenshot({ path: `${SHOTS}/o5-area-frame-fill.png` });
    for (let i = 0; i < 5; i += 1) await bank(page, "x").click();
    await expect(page.getByTestId("tile-status")).toHaveText("Fill the rectangle");
    for (let i = 0; i < 6; i += 1) await bank(page, "one").click();
    await expect(page.getByTestId("tile-status")).toHaveText("(x + 2)(x + 3) = x² + 5x + 6");
    // No board handle, rotation handle or connection port dot on the mat while the mode is open.
    // (Counted by what is rendered: a port is a zero-size box that Playwright's own "visible" skips.)
    const shown = () =>
      page.evaluate(
        () =>
          [...document.querySelectorAll(".mc-handle-dot, .mc-connect-point, .mc-connect-mark")].filter((e) =>
            e.checkVisibility({ visibilityProperty: true }),
          ).length,
      );
    expect(await shown()).toBe(0);
    await page.screenshot({ path: `${SHOTS}/o5-area-frame-filled.png` });
    await page.keyboard.press("Escape");
    await expect(page.locator('[data-part="mat-note"]')).toHaveText("(x + 2)(x + 3) = x² + 5x + 6");
  });
});
