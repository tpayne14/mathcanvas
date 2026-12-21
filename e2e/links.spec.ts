import { expect, test } from "./test";
import {
  addWithKeyboard,
  boardElement,
  boardKind,
  boardObjects,
  boardToPage,
  drawnObjects,
  expectAccessible,
  focusBoard,
  lastAnnouncement,
  openApp,
  openDetails,
  openList,
  outlineItems,
  sceneElements,
  openDetailsSection,
} from "./helpers";

test.describe("links", () => {
  test.beforeEach(async ({ context }) => {
    // Links open in a new tab: a stand-in page instead of the real site.
    await context.route(/^https:\/\/(www\.)?(example\.com|desmos\.com)\//, (route) =>
      route.fulfill({ contentType: "text/html", body: "<title>Linked page</title>" }),
    );
  });

  test("a web address typed in text makes it a link, shown beside it and said in its description", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Text", exact: true }).click();
    const canvas = (await boardElement(page).boundingBox())!;
    await page.mouse.click(canvas.x + 200, canvas.y + 300);
    await page.keyboard.type("Graphs at www.desmos.com.");
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await boardObjects(page)).map((o) => o.type)).toEqual(["text"]);
    if ((await boardKind(page)) === "excalidraw") {
      await expect.poll(async () => (await sceneElements(page))[0]!.link).toBe("https://www.desmos.com/");
    }
    await expect(page.getByTestId("details-description")).toContainText("Links to desmos.com");
    // Selected, it shows where it goes; that opens it in a new tab.
    const beside = page.getByTestId("board-link");
    await expect(beside).toHaveText("desmos.com");
    const [tab] = await Promise.all([page.context().waitForEvent("page"), beside.click()]);
    await expect(tab).toHaveURL("https://www.desmos.com/");
  });

  test("Ctrl + K links what's selected; Ctrl + click opens it; it's saved", async ({ page }, testInfo) => {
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
    await openList(page);
    await expect(outlineItems(page).first()).toContainText("Links to example.com/math");
    await expectAccessible(page, testInfo, "details of a linked rectangle");

    // Ctrl + click on it opens the link.
    // The middle of the rectangle, on screen.
    const [shape] = await drawnObjects(page);
    const middle = await boardToPage(page, shape!.x + shape!.width / 2, shape!.y + shape!.height / 2);
    await page.keyboard.down("Control");
    const [tab] = await Promise.all([page.context().waitForEvent("page"), page.mouse.click(middle.x, middle.y)]);
    await page.keyboard.up("Control");
    await expect(tab).toHaveURL("https://example.com/math");

    // Kept after a reload, and Remove link takes it away.
    await page.reload();
    await outlineItems(page).first().click();
    await openDetails(page);
    await openDetailsSection(page, "Links");
    await expect(page.getByTestId("open-link")).toHaveAttribute("href", "https://example.com/math");
    await page.locator("#details-region").getByRole("button", { name: "Remove link" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Removed the link from Rectangle 1");
    await expect(page.getByTestId("open-link")).toHaveCount(0);
    await expect.poll(async () => "link" in (await boardObjects(page))[0]!).toBe(false);
    if ((await boardKind(page)) === "excalidraw") {
      await expect.poll(async () => (await sceneElements(page))[0]!.link).toBeNull();
    }
  });
});
