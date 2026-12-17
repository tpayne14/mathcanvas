import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { boardObjects, focusBoard, selectedIds } from "./helpers";

/** Resizing a multi-selection together (owner list P4, item 33). */

const STYLE = { stroke: "#1e1e1e", fill: null, strokeWidth: 2 };
const rect = (id: string, x: number, y: number, w: number, h: number, extra = {}) => ({
  id,
  type: "shape",
  kind: "rectangle",
  position: { x, y },
  rotation: 0,
  label: "",
  style: STYLE,
  size: { width: w, height: h },
  points: [],
  text: "",
  ...extra,
});

async function openWith(page: Page, objects: readonly { id: string }[]) {
  await page.goto("/");
  await expect(page.getByRole("group", { name: "Board" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Shapes" })).toBeEnabled();
  const document = {
    schemaVersion: 1,
    objects: Object.fromEntries(objects.map((o) => [o.id, o])),
    order: objects.map((o) => o.id),
  };
  await page.locator('input[type="file"]').setInputFiles({
    name: "three.mathcanvas.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ format: "mathcanvas", schemaVersion: 1, document })),
  });
  await expect(page.locator(".mc-objects > [data-object-id]")).toHaveCount(objects.length);
}

const sizes = async (page: Page) =>
  Object.fromEntries(
    (await boardObjects(page)).map((o) => {
      const s = o as unknown as {
        id: string;
        position: { x: number; y: number };
        size: { width: number; height: number };
      };
      return [s.id, { ...s.position, ...s.size }];
    }),
  );

test.describe("resizing a selection together", () => {
  test("a corner drag on three objects scales them all in proportion, in one undo step (item 33)", async ({ page }) => {
    await openWith(page, [rect("a", 200, 200, 100, 80), rect("b", 400, 250, 120, 100), rect("c", 300, 400, 80, 80)]);
    await focusBoard(page);
    await page.keyboard.press("ControlOrMeta+A");
    await expect.poll(async () => (await selectedIds(page)).length).toBe(3);
    // One box, four corner handles (no sides, no turning), named for what they do.
    const handles = page.locator(".mc-handles [data-board-handle]");
    await expect(handles).toHaveCount(4);
    await expect(handles.first().locator("title")).toHaveText("Drag to resize all together");
    const before = await sizes(page);
    const corner = page.locator('.mc-handles [data-board-handle="2"] .mc-handle-target');
    const box = (await corner.boundingBox())!;
    const c = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    // The group box is 320 wide (200..520); drag the bottom right corner 160 px right and 120 down.
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + 160, c.y + 120, { steps: 6 });
    await page.mouse.up();
    // The box was 320 by 280: now 480 by 400 (about 1.5 and 1.43).
    await expect.poll(async () => (await sizes(page)).a!.width).toBeGreaterThan(before.a!.width * 1.3);
    const after = await sizes(page);
    for (const id of ["a", "b", "c"]) {
      expect(after[id]!.width).toBeGreaterThan(before[id]!.width * 1.3);
      expect(after[id]!.height).toBeGreaterThan(before[id]!.height * 1.3);
    }
    // The top left of the box stays put.
    expect(after.a!.x).toBe(before.a!.x);
    expect(after.a!.y).toBe(before.a!.y);
    // Distances grow too: b was 200 right of a, now about 1.5 times that.
    expect(after.b!.x - after.a!.x).toBeGreaterThan(280);
    await page.keyboard.press("ControlOrMeta+Z");
    await expect.poll(() => sizes(page)).toEqual(before);
  });
});
