// Pictures on a board saved online (handoff step F3): they are inside the board, so a large one goes with it: saved
// online, kept through a reload without internet, shown in another browser and in a duplicate.
import { addWithFile, chooseFromMenu } from "../e2e/helpers";
import { button, expect, heading, otherBrowser, signedIn, test } from "./helpers";

test("a large picture is saved online, stays without internet, loads elsewhere and survives a copy", async ({
  page,
  people,
  browser,
}) => {
  test.setTimeout(150_000);
  await signedIn(page, people, "staff");
  await page.goto("/class/boards");
  await button(page, "New board").click();
  const dialog = page.getByRole("dialog", { name: "New board" });
  await dialog.getByRole("textbox", { name: "Board name" }).fill("Pictures");
  await dialog.getByRole("button", { name: "Make it" }).click();
  await expect(page.getByRole("button", { name: "Shapes" })).toBeEnabled({ timeout: 30_000 });
  const at = new URL(page.url()).pathname;
  // Noise, which doesn't compress: several megabytes, more than one row of the server's store holds.
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1200;
    const g = canvas.getContext("2d")!;
    const pixels = g.createImageData(1200, 1200);
    for (let i = 0; i < pixels.data.length; i += 65536) crypto.getRandomValues(pixels.data.subarray(i, i + 65536));
    g.putImageData(pixels, 0, 0);
    return canvas.toDataURL("image/png").split(",")[1]!;
  });
  expect(base64.length).toBeGreaterThan(3 * 1024 * 1024);
  await addWithFile(page, "Picture", {
    name: "noise.png",
    mimeType: "image/png",
    buffer: Buffer.from(base64, "base64"),
  });
  const picture = (on: typeof page) => on.locator(".mc-objects > [data-object-type=image]");
  await expect(picture(page)).toHaveCount(1);
  const saved = async (on: typeof page) => {
    await on.getByRole("button", { name: "Menu", exact: true }).click();
    await expect(on.getByTestId("save-status")).toContainText("Saved online.", { timeout: 60_000 });
    await on.keyboard.press("Escape");
  };
  await saved(page);

  await page.route("**/api/**", (route) => route.abort("internetdisconnected"));
  await page.reload();
  await expect(picture(page)).toHaveCount(1);
  await page.unroute("**/api/**");

  const { other, close } = await otherBrowser(browser, page, people, "staff");
  await other.goto(at);
  await expect(picture(other)).toHaveCount(1, { timeout: 30_000 });
  await other.goto("/class/boards");
  await button(other, "Options for Pictures").click();
  await other.getByRole("dialog").getByRole("button", { name: "Duplicate" }).click();
  await expect(button(other, "Options for Copy of Pictures")).toBeVisible({ timeout: 60_000 });
  await other.getByRole("link", { name: "Copy of Pictures" }).click();
  await expect(picture(other)).toHaveCount(1, { timeout: 30_000 });
  await saved(other);
  await chooseFromMenu(other, "My boards");
  await expect(heading(other, "My boards")).toBeVisible();
  await close();
});
