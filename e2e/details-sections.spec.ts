import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  expectAccessible,
  lastAnnouncement,
  openApp,
  openDetails,
  openDetailsSection,
  openList,
  outlineItems,
  focusBoard,
} from "./helpers";

/**
 * Details: the same sections in the same order for every object (Track Q, Q6). The name is the editable heading,
 * every section but the object's own content and Look starts closed, and what a student opens is remembered.
 */

const details = (page: Page) => page.locator("#details-region");
const sectionNames = async (page: Page) => details(page).locator("section > h3").allInnerTexts();

test.describe("Details sections", () => {
  test("a rectangle, an equation, a graph and a table show their sections in the one order", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 300, y: 250 });
    await openDetails(page);
    expect(await sectionNames(page)).toEqual(["Rectangle", "Look", "Links", "Position"]);

    await addWithKeyboard(page, { kind: "Formula", latex: "3x+2x=10", x: 100, y: 100 });
    expect(await sectionNames(page)).toEqual(["Equation", "Look", "Words", "Listen and read", "Position"]);

    await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 100, y: 400 });
    expect(await sectionNames(page)).toEqual(["Graph", "Look", "Listen and read", "Position"]);

    await addWithKeyboard(page, { kind: "Table", x: 500, y: 400 });
    expect(await sectionNames(page)).toEqual(["Table", "Look", "Position"]);
  });

  test("only the object's own content and Look start open", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "3x+2x=10" });
    await openDetails(page);
    const open = await details(page)
      .locator("section > h3 > button")
      .evaluateAll((buttons) => buttons.map((b) => b.getAttribute("aria-expanded")));
    expect(open).toEqual(["true", "true", "false", "false", "false"]);
  });

  test("open and closed is remembered, section by section, and kept after a reload", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 300, y: 250 });
    await openDetails(page);
    const position = await openDetailsSection(page, "Position");
    await expect(position).toHaveAttribute("aria-expanded", "true");
    await expect(details(page).getByRole("spinbutton", { name: "X", exact: true })).toBeVisible();
    const look = details(page).getByRole("button", { name: "Look", exact: true });
    await look.focus();
    await page.keyboard.press("Enter");
    await expect(look).toHaveAttribute("aria-expanded", "false");

    // Another object has the same sections as the student left them.
    await addWithKeyboard(page, { kind: "Text", text: "hello", x: 500, y: 350 });
    await expect(details(page).getByRole("button", { name: "Position", exact: true })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await expect(details(page).getByRole("button", { name: "Look", exact: true })).toHaveAttribute(
      "aria-expanded",
      "false",
    );

    await page.reload();
    await openList(page);
    await outlineItems(page).first().click();
    await openDetails(page);
    await expect(details(page).getByRole("button", { name: "Position", exact: true })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  test("the name is the heading, edited in place, and no other field is called Name", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 300, y: 250 });
    await openDetails(page);
    const name = page.getByRole("textbox", { name: "Name", exact: true });
    await expect(name).toHaveCount(1);
    await expect(name).toHaveValue("Rectangle 1");
    await name.fill("The big box");
    await name.press("Enter");
    await expect.poll(() => lastAnnouncement(page)).toMatch(/The big box/);
    await openList(page);
    await expect(outlineItems(page).first()).toContainText("The big box");
    await openDetails(page);
    // Escape puts back what was there.
    await name.fill("Something else");
    await name.press("Escape");
    await expect(name).toHaveValue("The big box");
  });

  test("a table has Edit table, Rows and Columns and no copy of its cells", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Table", x: 300, y: 250 });
    await openDetails(page);
    const table = page.getByTestId("table-details");
    await expect(table.getByRole("button", { name: "Edit table" })).toBeVisible();
    await expect(table.getByRole("spinbutton", { name: "Rows" })).toBeVisible();
    await expect(table.getByRole("spinbutton", { name: "Columns" })).toBeVisible();
    await expect(table.getByRole("textbox")).toHaveCount(0);
    await expect(
      details(page)
        .getByRole("button", { name: /Text size|smaller text size/i })
        .first(),
    ).toBeVisible();
  });

  test("text size steps with A− and A+, and note colors are swatches", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "hello", x: 300, y: 250 });
    await openDetails(page);
    const value = page.getByTestId("text-size-value");
    const before = Number(await value.innerText());
    await page.getByRole("button", { name: "Larger text size" }).click();
    await expect.poll(async () => Number(await value.innerText())).toBeGreaterThan(before);

    await addWithKeyboard(page, { kind: "Note", text: "note", x: 600, y: 250 });
    const colors = page.getByRole("radiogroup", { name: "Note color" });
    await expect(colors.getByRole("radio", { name: "Yellow" })).toHaveAttribute("aria-checked", "true");
    await colors.getByRole("radio", { name: "Pink" }).click();
    await expect(colors.getByRole("radio", { name: "Pink" })).toHaveAttribute("aria-checked", "true");
    await expect(details(page).locator("select, input[type=checkbox]")).toHaveCount(0);
  });

  test("several things selected: their names and the same three actions", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 300, y: 250 });
    await addWithKeyboard(page, { kind: "Text", text: "hello", x: 500, y: 350 });
    await focusBoard(page);
    await page.keyboard.press("ControlOrMeta+A");
    await openDetails(page);
    await expect(page.getByTestId("details-title")).toHaveText("2 things");
    await expect(details(page).getByRole("button", { name: "Show on board" })).toBeVisible();
    await expect(details(page).getByRole("button", { name: "Put in a new frame" })).toBeVisible();
    await expect(details(page).getByRole("button", { name: "Delete 2 things" })).toBeVisible();
    await expect(details(page).getByRole("listitem")).toHaveCount(2);
  });
});

for (const theme of ["light", "dark", "high-contrast"] as const) {
  for (const buttonSize of ["compact", "largest"] as const) {
    test(`axe passes with every section open, ${theme} theme, ${buttonSize} buttons`, async ({ page }, testInfo) => {
      await page.addInitScript(
        (values) => {
          const k = "mathcanvas-settings";
          const saved = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":16}');
          saved.state = { ...saved.state, ...values };
          localStorage.setItem(k, JSON.stringify(saved));
        },
        {
          theme,
          buttonSize,
          motion: "reduce",
          detailsSections: { look: true, words: true, listen: true, links: true, position: true },
        },
      );
      await openApp(page);
      await addWithKeyboard(page, { kind: "Formula", latex: "3x+2x=10", x: 100, y: 100 });
      await openDetails(page);
      await expectAccessible(page, testInfo, `details-equation-${theme}-${buttonSize}`);
      await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 100, y: 400 });
      await expectAccessible(page, testInfo, `details-graph-${theme}-${buttonSize}`);
      await addWithKeyboard(page, { kind: "Rectangle", x: 500, y: 250 });
      await expectAccessible(page, testInfo, `details-rectangle-${theme}-${buttonSize}`);
    });
  }
}
