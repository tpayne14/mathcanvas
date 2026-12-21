import { expect, test } from "./test";
import { boardPanelButton, openShell } from "./helpers";

/** The floating Board panel stops a gap above the bottom-right island (page bar, undo, redo), and its List scrolls. */
for (const [name, state] of [
  ["Compact", { buttonSize: "compact" }],
  ["Largest with 200% text", { buttonSize: "largest", textScale: 2 }],
] as const) {
  test(`the Board panel never meets the page bar and undo island, ${name}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1366, height: 820 });
    await page.addInitScript((values) => {
      localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: values, version: 16 }));
    }, state);
    await openShell(page);
    for (let i = 0; i < 12; i++) await page.getByTestId("page-bar").getByRole("button", { name: "New page" }).click();
    await boardPanelButton(page).click();
    const panel = page.getByRole("complementary", { name: "Board" });
    await expect(panel).toBeVisible();
    const p = (await panel.boundingBox())!;
    const i = (await page.getByTestId("history-island").boundingBox())!;
    const gap = await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.style.height = "var(--mc-size-gap)";
      document.body.append(probe);
      const h = probe.getBoundingClientRect().height;
      probe.remove();
      return h;
    });
    expect(p.y + p.height).toBeLessThanOrEqual(i.y - gap + 1);
    // A long List scrolls inside the panel to its last row, which then sits within the panel's box.
    await page.evaluate(() => {
      const list = document.querySelector("#outline-region")!;
      const tall = document.createElement("div");
      tall.id = "zz-tall";
      for (let n = 0; n < 40; n++) {
        const row = document.createElement("div");
        row.textContent = `row ${n}`;
        row.id = `zz-row-${n}`;
        tall.append(row);
      }
      list.append(tall);
      document.getElementById("zz-row-39")!.scrollIntoView();
    });
    const last = (await page.locator("#zz-row-39").boundingBox())!;
    const now = (await panel.boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(now.y + now.height + 1);
    expect(last.y).toBeGreaterThanOrEqual(now.y);
    // The header and tabs stay put.
    await expect(panel.getByRole("tab", { name: /^List/ })).toBeInViewport();
  });
}
