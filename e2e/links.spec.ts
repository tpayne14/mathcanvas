import { expect, test } from "./test";
import {
  addWithKeyboard,
  expectAccessible,
  focusBoard,
  lastAnnouncement,
  openApp,
  outlineItems,
  sceneElements,
} from "./helpers";

test.describe("links", () => {
  test.beforeEach(async ({ context }) => {
    // Links open in a new tab: a stand-in page instead of the real site.
    await context.route(/^https:\/\/(www\.)?(example\.com|desmos\.com)\//, (route) =>
      route.fulfill({ contentType: "text/html", body: "<title>Linked page</title>" }),
    );
  });

  // Places text with the Text tool: step 13.
  test(
    "a web address typed in text makes it a link, shown beside it and said in its description",
    { tag: ["@excalidraw", "@needs-step-13"] },
    async ({ page }) => {
      await openApp(page);
      await page.getByRole("button", { name: "Text", exact: true }).click();
      const canvas = (await page.locator(".excalidraw__canvas.interactive").boundingBox())!;
      await page.mouse.click(canvas.x + 200, canvas.y + 300);
      await page.keyboard.type("Graphs at www.desmos.com.");
      await page.keyboard.press("Escape");
      await expect.poll(async () => (await sceneElements(page)).map((e) => e.type)).toEqual(["text"]);
      await expect.poll(async () => (await sceneElements(page))[0]!.link).toBe("https://www.desmos.com/");
      await expect(page.getByTestId("details-description")).toContainText("Links to desmos.com");
      // Selected, it shows where it goes; that opens it in a new tab.
      const beside = page.getByTestId("board-link");
      await expect(beside).toHaveText("desmos.com");
      const [tab] = await Promise.all([page.context().waitForEvent("page"), beside.click()]);
      await expect(tab).toHaveURL("https://www.desmos.com/");
    },
  );

  // Ctrl + click on an object, and link icons on the board: steps 8 and 14.
  test(
    "Ctrl + K links what's selected; Ctrl + click opens it; it's saved",
    { tag: ["@excalidraw", "@needs-step-14"] },
    async ({ page }, testInfo) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Rectangle", x: 300, y: 200 });
      await focusBoard(page);
      await page.keyboard.press("ControlOrMeta+K");
      const field = page.locator("#details-region").getByRole("textbox", { name: "Link" });
      await expect(field).toBeFocused();

      // Only web and email addresses.
      await page.keyboard.type("javascript:alert(1)");
      await page.keyboard.press("Enter");
      await expect(page.locator("#details-region").getByRole("alert")).toContainText("isn't a web address");
      await field.fill("example.com/math");
      await field.press("Enter");
      await expect.poll(() => lastAnnouncement(page)).toBe("Linked Rectangle 1 to example.com/math");
      await expect(page.locator("#details-region").getByRole("alert")).toHaveCount(0);
      const open = page.getByTestId("open-link");
      await expect(open).toHaveAttribute("href", "https://example.com/math");
      await expect(open).toHaveAttribute("target", "_blank");
      await expect(open).toHaveAttribute("rel", "noopener noreferrer");
      await expect(outlineItems(page).first()).toContainText("Links to example.com/math");
      await expectAccessible(page, testInfo, "details of a linked rectangle");

      // Ctrl + click on it opens the link.
      const rect = (await page.locator(".excalidraw__canvas.interactive").boundingBox())!;
      const [shape] = await sceneElements(page);
      const view = await page.evaluate(() => {
        const api = (
          window as unknown as {
            __excalidrawAPI: { getAppState(): { scrollX: number; scrollY: number; zoom: { value: number } } };
          }
        ).__excalidrawAPI;
        const s = api.getAppState();
        return { scrollX: s.scrollX, scrollY: s.scrollY, zoom: s.zoom.value };
      });
      // The middle of the rectangle, on screen.
      const box = {
        x: (shape!.x + shape!.width / 2 + view.scrollX) * view.zoom,
        y: (shape!.y + shape!.height / 2 + view.scrollY) * view.zoom,
      };
      await page.keyboard.down("Control");
      const [tab] = await Promise.all([
        page.context().waitForEvent("page"),
        page.mouse.click(rect.x + box.x, rect.y + box.y),
      ]);
      await page.keyboard.up("Control");
      await expect(tab).toHaveURL("https://example.com/math");

      // Kept after a reload, and Remove link takes it away.
      await page.reload();
      await outlineItems(page).first().click();
      await expect(page.getByTestId("open-link")).toHaveAttribute("href", "https://example.com/math");
      await page.locator("#details-region").getByRole("button", { name: "Remove link" }).click();
      await expect.poll(() => lastAnnouncement(page)).toBe("Removed the link from Rectangle 1");
      await expect(page.getByTestId("open-link")).toHaveCount(0);
      await expect.poll(async () => (await sceneElements(page))[0]!.link).toBeNull();
    },
  );
});
