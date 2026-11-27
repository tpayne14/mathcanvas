import { expect, test } from "./test";
import {
  addWithKeyboard,
  boardObjects,
  boardSelection,
  boardToPage,
  dragOnCanvas,
  drawnObjects,
  focusBoard,
  lastAnnouncement,
  openApp,
  outlineItems,
  outlineName,
  sceneElements,
} from "./helpers";

test.describe("canvas and outline stay in sync", () => {
  // Draws with the Rectangle tool: step 11.
  test(
    "a shape drawn with the mouse appears in the outline, selected",
    { tag: ["@excalidraw", "@needs-step-11"] },
    async ({ page }) => {
      await openApp(page);
      await page.getByRole("button", { name: "Rectangle" }).click();
      await expect(page.getByRole("button", { name: "Rectangle" })).toHaveAttribute("aria-pressed", "true");
      await dragOnCanvas(page, [100, 100], [300, 220]);

      await expect(outlineItems(page)).toHaveCount(1);
      await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("Rectangle 1, Rectangle"));
      await expect(outlineItems(page).first()).toHaveAttribute("aria-selected", "true");
      expect(await lastAnnouncement(page)).toBe("Drew Rectangle 1");
      // Excalidraw drops back to the select tool after drawing; the toolbar follows.
      await expect(page.getByRole("button", { name: "Select", exact: true })).toHaveAttribute("aria-pressed", "true");
    },
  );

  // Draws with the pen: step 12.
  test("freehand drawing becomes an object", { tag: ["@excalidraw", "@needs-step-12"] }, async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Pen" }).click();
    await dragOnCanvas(page, [120, 120], [260, 200]);
    await expect(outlineItems(page)).toHaveCount(1);
    await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("Freehand drawing 1, Freehand drawing"));
  });

  test("selecting in the outline selects on the canvas, and the other way round", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 0, y: 0 });
    await addWithKeyboard(page, { kind: "Oval", x: 300, y: 0 });
    const [rect, ellipse] = await boardObjects(page);

    await outlineItems(page).first().click();
    await expect.poll(() => boardSelection(page)).toEqual([rect!.id]);

    await outlineItems(page).nth(1).click();
    await expect.poll(() => boardSelection(page)).toEqual([ellipse!.id]);

    // Click empty canvas: selection clears everywhere.
    await dragOnCanvas(page, [5, 5], [6, 6]);
    await expect(outlineItems(page).nth(1)).toHaveAttribute("aria-selected", "false");
    await expect.poll(() => boardSelection(page)).toEqual([]);

    // Click a shape's edge on the canvas: the outline selects it too.
    const r = rect as { position: { x: number; y: number }; size: { height: number } };
    const edge = await boardToPage(page, r.position.x, r.position.y + r.size.height / 2);
    await page.mouse.click(edge.x, edge.y);
    await expect(outlineItems(page).first()).toHaveAttribute("aria-selected", "true");
    await expect.poll(() => boardSelection(page)).toEqual([rect!.id]);
  });

  // Draws the rectangle with the Rectangle tool first: step 11. (Moving itself is in board.spec.ts.)
  test(
    "dragging on the canvas is one undoable step, and undo moves it back",
    { tag: ["@excalidraw", "@needs-step-11"] },
    async ({ page }) => {
      await openApp(page);
      await page.getByRole("button", { name: "Rectangle" }).click();
      await dragOnCanvas(page, [100, 100], [300, 220]);
      await expect(outlineItems(page)).toHaveCount(1);
      const before = (await sceneElements(page))[0]!;

      // Grab the rectangle by its edge and move it.
      await dragOnCanvas(page, [200, 100], [400, 300]);
      await expect.poll(async () => (await sceneElements(page))[0]!.x).not.toBe(before.x);
      expect(await lastAnnouncement(page)).toBe("Moved Rectangle 1");
      await expect(page.getByTestId("details-description")).not.toContainText(`at (${Math.round(before.x)},`);

      await focusBoard(page);
      await page.keyboard.press("ControlOrMeta+Z");
      await expect.poll(async () => (await sceneElements(page))[0]!.x).toBe(before.x);
      expect(await lastAnnouncement(page)).toBe("Undid: Moved Rectangle 1");
    },
  );

  test("changing size in the details panel resizes the shape on the canvas", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle" });
    const width = page.getByRole("spinbutton", { name: "Width" });
    await width.fill("320");
    await width.press("Enter");
    await expect.poll(async () => (await drawnObjects(page))[0]!.width).toBe(320);
  });

  test("deleting on the canvas removes the object from the outline", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Diamond" });
    await outlineItems(page).first().click();
    await focusBoard(page);
    await page.keyboard.press("Delete");
    await expect(outlineItems(page)).toHaveCount(0);
    await expect(page.getByText("Nothing on the board yet.")).toBeVisible();
  });

  // Types into a shape on the board: step 13.
  test(
    "text typed into a shape on the canvas is read out in the outline",
    { tag: ["@excalidraw", "@needs-step-13"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Rectangle", x: 100, y: 100 });
      const rect = (await sceneElements(page))[0]!;
      const box = await page.locator(".excalidraw__canvas.interactive").boundingBox();
      const zoomAndScroll = await page.evaluate(() => {
        const s = (
          window as unknown as {
            __excalidrawAPI: { getAppState(): { scrollX: number; scrollY: number; zoom: { value: number } } };
          }
        ).__excalidrawAPI.getAppState();
        return { scrollX: s.scrollX, scrollY: s.scrollY, zoom: s.zoom.value };
      });
      const cx = (rect.x + rect.width / 2 + zoomAndScroll.scrollX) * zoomAndScroll.zoom;
      const cy = (rect.y + rect.height / 2 + zoomAndScroll.scrollY) * zoomAndScroll.zoom;
      await page.mouse.dblclick(box!.x + cx, box!.y + cy);
      await page.keyboard.type("Area");
      await page.keyboard.press("Escape");
      await expect(outlineItems(page).first()).toHaveAccessibleDescription(/with text “Area”/);
    },
  );
});
