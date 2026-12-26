/**
 * The page for a school administrator (Phase 3, S1a): reached by keyboard from the page without a license, printed
 * with its button, nothing asked of the server.
 */
import { button, checkScreen, heading, link, press, tabTo } from "../e2e-class/helpers";
import { openShell } from "./helpers";
import { expect, test } from "./test";

const TITLE = "MathCanvas: information for school review";

test("the page for schools: by keyboard, printable, and nothing asked of the server", async ({ page }, testInfo) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/")) asked.push(request.url());
  });
  await page.addInitScript(() => {
    if (!localStorage.getItem("mathcanvas-settings"))
      localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { mode: "teacher" }, version: 16 }));
    window.print = () => ((window as unknown as { printed: number }).printed = 1);
  });
  await openShell(page);
  await press(page, button(page, "Class"));
  await press(page, link(page, /^For school administrators/));

  await expect(heading(page, TITLE)).toBeFocused();
  await expect(page).toHaveTitle(`${TITLE} · MathCanvas`);
  await expect(page).toHaveURL(/\/class\/about-for-schools$/);
  await expect(page.getByRole("heading", { level: 2, name: "Who can read it" })).toBeVisible();
  await expect(page.getByText("Contact for questions about this document: to be filled in.")).toBeVisible();
  await checkScreen(page, testInfo, "about-for-schools");

  await tabTo(page, button(page, "Print or save as PDF"));
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => (window as unknown as { printed?: number }).printed)).toBe(1);

  // On paper: the words, without the header, the hint and the button.
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("heading", { level: 2, name: "Contact" })).toBeVisible();
  await expect(button(page, "Print or save as PDF")).toBeHidden();
  await expect(link(page, "Back to the board")).toBeHidden();
  // All of it goes on paper, over several pages.
  const pdf = (await page.pdf()).toString("latin1");
  expect(pdf.match(/\/Type\s*\/Page\b/g)!.length).toBeGreaterThan(1);
  expect(asked).toEqual([]);
});
