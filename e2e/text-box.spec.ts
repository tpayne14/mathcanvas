import type { Page } from "@playwright/test";
import { expect, test } from "./test";

/** The owner's report of 4 December 2026: a text box's focus box didn't match it, and it moved when resized from a corner. */

const STYLE = { stroke: "#1e1e1e", fill: null, strokeWidth: 2 };
const base = (id: string, x: number, y: number) => ({ id, position: { x, y }, rotation: 0, label: "", style: STYLE });

async function openSaved(page: Page, objects: readonly ({ id: string } & Record<string, unknown>)[]) {
  await page.goto("/");
  await expect(page.getByRole("group", { name: "Board" })).toBeVisible({ timeout: 30_000 });
  const document = {
    schemaVersion: 1,
    objects: Object.fromEntries(objects.map((o) => [o.id, o])),
    order: objects.map((o) => o.id),
  };
  await page.locator('input[type="file"]').setInputFiles({
    name: "text.mathcanvas.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ format: "mathcanvas", schemaVersion: 1, document })),
  });
  await expect(page.locator(".mc-objects > [data-object-id]")).toHaveCount(objects.length);
}

const object = (page: Page, id: string) =>
  page.evaluate((id) => {
    type State = { doc: { objects: Record<string, Record<string, unknown>> } };
    const hook = (window as unknown as { __mathcanvas: { workspace: { store: { getState(): State } } } }).__mathcanvas;
    return hook.workspace.store.getState().doc.objects[id]!;
  }, id);

const boxOf = async (locator: ReturnType<Page["locator"]>) => (await locator.boundingBox())!;

const MATH_TEXT =
  "In one day, the school cafeteria spends $5 per student\non lunch ingredients plus $600 to pay the employees.\n\nThis is \\(y=5x+600\\)\n\n1) What does \\(y\\) represent?\n\n2) ";

/** The box the text is drawn in, on screen: the SVG's own, or the HTML layer's for text with formulas. */
async function drawnBox(page: Page, id: string) {
  const html = page.locator(`.mc-board-html > [data-object-id="${id}"]`);
  return boxOf((await html.count()) ? html : page.locator(`.mc-objects > [data-object-id="${id}"] > g`));
}

async function cornerDots(page: Page) {
  return page.locator(".mc-handles [data-board-handle] .mc-handle-dot").evaluateAll((els) =>
    els.map((e) => {
      const b = e.getBoundingClientRect();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }),
  );
}

test.describe("a text box's focus box and its resizing", () => {
  const texts = [
    { id: "note", text: "In one day, the school\ncafeteria spends five dollars" },
    { id: "math", text: MATH_TEXT },
  ];
  for (const { id, text } of texts) {
    test(`typing in ${id} shows no handles, outline or focus ring, only the editor's own box`, async ({ page }) => {
      await openSaved(page, [{ ...base(id, 150, 150), type: "text", text, fontSize: 28 }]);
      const node = page.locator(`.mc-objects > [data-object-id="${id}"]`);
      await node.focus();
      await node.press("Enter");
      await expect(page.locator(".mc-text-editor")).toBeVisible();
      await expect(page.locator(".mc-handles > *")).toHaveCount(0);
      await expect(page.locator(".mc-selection-outline")).toHaveCount(0);
      await expect(page.locator(".mc-focus-ring")).toBeHidden();
    });

    test(`the focus box and handles of ${id} match the drawn text`, async ({ page }) => {
      await openSaved(page, [{ ...base(id, 150, 150), type: "text", text, fontSize: 28 }]);
      const node = page.locator(`.mc-objects > [data-object-id="${id}"]`);
      await node.focus();
      await node.press("Tab");
      await page.keyboard.press("Shift+Tab");
      const drawn = await drawnBox(page, id);
      const ring = await boxOf(page.locator(".mc-focus-ring"));
      const outline = await boxOf(page.locator(".mc-selection-outline"));
      for (const box of [ring, outline]) {
        // The ring sits a few pixels outside the text, evenly all round.
        for (const [outer, inner] of [
          [drawn.x - box.x, box.x + box.width - drawn.x - drawn.width],
          [drawn.y - box.y, box.y + box.height - drawn.y - drawn.height],
        ] as const) {
          expect(outer).toBeGreaterThan(-3);
          expect(outer).toBeLessThan(14);
          expect(inner).toBeGreaterThan(-3);
          expect(inner).toBeLessThan(14);
        }
      }
      const dots = await cornerDots(page);
      const xs = dots.map((d) => d.x);
      // The turning handle is above the box: not one of its corners.
      const ys = dots
        .map((d) => d.y)
        .sort((a, b) => a - b)
        .slice(1);
      expect(Math.min(...xs)).toBeCloseTo(drawn.x, -1);
      expect(Math.max(...xs)).toBeCloseTo(drawn.x + drawn.width, -1);
      expect(Math.min(...ys)).toBeCloseTo(drawn.y, -1);
      expect(Math.max(...ys)).toBeCloseTo(drawn.y + drawn.height, -1);
    });

    test(`dragging a corner of ${id} smaller never moves the opposite corner`, async ({ page }) => {
      await openSaved(page, [{ ...base(id, 150, 150), type: "text", text, fontSize: 28 }]);
      const node = page.locator(`.mc-objects > [data-object-id="${id}"]`);
      await node.focus();
      await node.press("Tab");
      await page.keyboard.press("Shift+Tab");
      const before = await drawnBox(page, id);
      const dots = await cornerDots(page);
      const bottomRight = dots.reduce((a, d) => (d.x + d.y > a.x + a.y ? d : a));
      await page.mouse.move(bottomRight.x, bottomRight.y);
      await page.mouse.down();
      // Well past the opposite corner, so the writing is as small as it goes.
      await page.mouse.move(before.x - 100, before.y - 100, { steps: 10 });
      await page.mouse.up();
      expect((await object(page, id)).fontSize).toBe(8);
      const after = await drawnBox(page, id);
      expect(after.x).toBeCloseTo(before.x, 0);
      expect(after.y).toBeCloseTo(before.y, 0);
    });
  }
});
