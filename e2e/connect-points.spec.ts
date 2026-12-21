import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, boardObjects, expectAccessible, focusBoard, openApp, openSettings } from "./helpers";

/** Attachment points and tap to connect (Track N, step N2). */

// Placed clear of the top-left, where the command box floats (it is as wide as its placeholder since S2).
async function tableAndGraph(page: Page) {
  await openApp(page);
  await page.getByRole("button", { name: "Table", exact: true }).click();
  await page.mouse.click(760, 400);
  const editor = page.locator(".mc-table-editor");
  await expect(editor.getByRole("textbox", { name: "x, row 1" })).toBeFocused();
  await page.keyboard.type("2");
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
  await addWithKeyboard(page, { kind: "Graph", latex: "y=2x", x: 100, y: 120 });
  const objects = await boardObjects(page);
  return {
    graph: objects.find((o) => o.type === "graph")!.id,
    table: objects.find((o) => o.type === "table")!.id,
  };
}

async function showEquations(page: Page) {
  await page.getByRole("toolbar", { name: "Graph tools" }).getByRole("button", { name: "More", exact: true }).click();
  // Pressed by key: at the largest buttons the floating bar can sit over the menu.
  await page.getByRole("menuitem", { name: "Show equations" }).focus();
  await page.keyboard.press("Enter");
}

/** What the table shows in its cells, filled ones included. */
const shown = (page: Page, table: string) => page.locator(`[data-object-id="${table}"] text`);

test.describe("attachment points", () => {
  test("tap a function's point, then a table column's point, and the column is filled from it", async ({ page }) => {
    const { table } = await tableAndGraph(page);
    // Only the selected object shows its points; the function rows come with Show equations.
    await expect(page.getByRole("button", { name: /output: y=2x/ })).toHaveCount(0);
    await showEquations(page);
    const row = page.getByRole("button", { name: /Graph.*function 1, output/ });
    await expect(row).toBeVisible();
    await row.click();
    // While a connection is made, every end is shown and the ones that fit say so.
    await expect(page.getByTestId("key-hint")).toContainText("Tap the other end");
    const column = page.getByRole("button", { name: /Table.*column y, connect here/ });
    await expect(column).toBeVisible();
    await column.click();
    await expect(shown(page, table).filter({ hasText: /^4$/ })).toHaveCount(1);
  });

  test("Escape cancels a connection that was started", async ({ page }) => {
    const { table } = await tableAndGraph(page);
    await showEquations(page);
    await page.getByRole("button", { name: /Graph.*function 1, output/ }).click();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("key-hint")).not.toContainText("Tap the other end");
    await expect(shown(page, table).filter({ hasText: /^4$/ })).toHaveCount(0);
  });

  test("by keyboard: Tab to a point, Enter, Tab to the other, Enter", async ({ page }) => {
    const { table } = await tableAndGraph(page);
    await showEquations(page);
    const row = page.getByRole("button", { name: /Graph.*function 1, output/ });
    await row.focus();
    await page.keyboard.press("Enter");
    const column = page.getByRole("button", { name: /Table.*column y, connect here/ });
    await column.focus();
    await page.keyboard.press("Enter");
    await expect(shown(page, table).filter({ hasText: /^4$/ })).toHaveCount(1);
  });
});

// Placed clear of the top-left, where the command box floats (it is as wide as its placeholder since S2).
async function tableAndGraphDwell(page: Page) {
  await page.addInitScript(() => {
    const k = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":18}');
    saved.state = { ...saved.state, dwell: true, dwellMs: 500, scanning: "off" };
    localStorage.setItem(k, JSON.stringify(saved));
  });
  const { table } = await tableAndGraph(page);
  await showEquations(page);
  const rest = async (el: Locator) => {
    await expect(el).toBeVisible();
    await page.mouse.move(2, 698);
    const box = (await el.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  };
  await rest(page.getByRole("button", { name: /Graph.*function 1, output/ }));
  await expect(page.getByTestId("key-hint")).toContainText("Tap the other end", { timeout: 15_000 });
  await rest(page.getByRole("button", { name: /Table.*column y, connect here/ }));
  await expect(shown(page, table).filter({ hasText: /^4$/ })).toHaveCount(1, { timeout: 15_000 });
}

test.describe("attachment points with dwell only", () => {
  test("a point is chosen by resting on it, then the other, with no pointer press", async ({ page }) => {
    test.setTimeout(120_000);
    await tableAndGraphDwell(page);
  });
});

test.describe("attachment points accessibility", () => {
  for (const theme of ["light", "dark", "high-contrast"] as const) {
    test(`axe passes with points shown and a connection started, ${theme} theme`, async ({ page }, testInfo) => {
      await page.addInitScript(
        (values) => {
          const k = "mathcanvas-settings";
          const saved = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":18}');
          saved.state = { ...saved.state, ...values };
          localStorage.setItem(k, JSON.stringify(saved));
        },
        { theme, motion: "reduce" },
      );
      await tableAndGraph(page);
      await showEquations(page);
      await page.getByRole("button", { name: /Graph.*function 1, output/ }).click();
      await expect(page.getByRole("button", { name: /Table.*column y, connect here/ })).toBeVisible();
      await expectAccessible(page, testInfo, `connection-points-${theme}`);
    });
  }
});

test.describe("wires, Connect to… and drag", () => {
  const wires = (page: Page) => page.locator("path.mc-wire");

  test("a connection is a lettered wire, and Show wires hides and shows it, and Show wire letters adds the letters", async ({
    page,
  }) => {
    await tableAndGraph(page);
    await showEquations(page);
    await page.getByRole("button", { name: /Graph.*function 1, output/ }).click();
    await page.getByRole("button", { name: /Table.*column y, connect here/ }).click();
    await expect(wires(page)).toHaveCount(1);
    // Letters are off by default.
    await expect(page.locator(".mc-wire-tag")).toHaveCount(0);
    const settings = await openSettings(page, "Look and text");
    await settings.getByRole("switch", { name: "Show wire letters" }).click();
    await expect(page.locator(".mc-wire-tag").first()).toHaveText("A");
    await expect(page.locator(".mc-wire-tag")).toHaveCount(2);
    await settings.getByRole("switch", { name: "Show wires" }).click();
    await expect(wires(page)).toHaveCount(0);
    await expect(page.locator(".mc-wire-tag")).toHaveCount(0);
    await settings.getByRole("switch", { name: "Show wires" }).click();
    await expect(wires(page)).toHaveCount(1);
  });

  test("dragging from one point to another connects them", async ({ page }) => {
    const { table } = await tableAndGraph(page);
    await showEquations(page);
    const from = (await page.getByRole("button", { name: /Graph.*function 1, output/ }).boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + 60, from.y + 60, { steps: 4 });
    const to = (await page.getByRole("button", { name: /Table.*column y/ }).boundingBox())!;
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(shown(page, table).filter({ hasText: /^4$/ })).toHaveCount(1);
    await expect(wires(page)).toHaveCount(1);
  });

  test("wires are drawn behind every object on the board", async ({ page }) => {
    const { table } = await tableAndGraph(page);
    await showEquations(page);
    await page.getByRole("button", { name: /Graph.*function 1, output/ }).click();
    await page.getByRole("button", { name: /Table.*column y, connect here/ }).click();
    await expect(wires(page)).toHaveCount(1);
    expect(table).toBeTruthy();
    // The layer with the wires comes before the layer with the objects, so everything is drawn over it.
    const order = await page.evaluate(() => {
      const kids = [...document.querySelector(".mc-board")!.children];
      const wire = kids.findIndex((el) => el.querySelector("path.mc-wire"));
      const objects = kids.findIndex((el) => el.matches("svg.mc-board-svg"));
      return { wire, objects };
    });
    expect(order.wire).toBeGreaterThanOrEqual(0);
    expect(order.wire).toBeLessThan(order.objects);
  });

  test("dropping a wire's end on empty board, or clicking a connected point then empty board, removes the link", async ({
    page,
  }) => {
    const { table } = await tableAndGraph(page);
    await showEquations(page);
    const output = () => page.getByRole("button", { name: /Graph.*function 1, output/ });
    const connect = async () => {
      await output().click();
      await page.getByRole("button", { name: /Table.*column y, connect here/ }).click();
      await expect(wires(page)).toHaveCount(1);
      await expect(shown(page, table).filter({ hasText: /^4$/ })).toHaveCount(1);
    };
    await connect();
    // Dragged away and dropped on empty board.
    const box = (await output().boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 40, box.y + 300, { steps: 6 });
    await page.mouse.move(box.x + 60, box.y + 330, { steps: 4 });
    await page.mouse.up();
    await expect(wires(page)).toHaveCount(0);
    await expect(shown(page, table).filter({ hasText: /^4$/ })).toHaveCount(0);
    // One undo step brings it back.
    await page.keyboard.press("Control+z");
    await expect(wires(page)).toHaveCount(1);
    await page.keyboard.press("Control+z");
    await expect(wires(page)).toHaveCount(0);
    await connect();
    // Clicked, then empty board.
    await output().click();
    await page.mouse.click(box.x + 60, box.y + 330);
    await expect(wires(page)).toHaveCount(0);
    await expect(shown(page, table).filter({ hasText: /^4$/ })).toHaveCount(0);
  });

  test("Connect to… makes the three kinds of link by keyboard, and Disconnect… takes one away", async ({ page }) => {
    const { graph, table } = await tableAndGraph(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "y=3x", x: 0, y: 450 });
    const pick = async (tools: string, item: string) => {
      await page.getByRole("toolbar", { name: tools }).getByRole("button", { name: "More", exact: true }).click();
      await page.getByRole("menuitem", { name: item }).focus();
      await page.keyboard.press("Enter");
    };
    const choose = async (name: string | RegExp, from?: RegExp) => {
      const dialog = page.getByRole("dialog");
      const scope = from ? dialog.getByRole("region", { name: from }) : dialog;
      await scope.getByRole("button", { name }).first().focus();
      await page.keyboard.press("Enter");
      await expect(dialog).toHaveCount(0);
    };
    // An equation to a graph: the graph draws it.
    await pick("Equation tools", "Connect to…");
    await choose(/^Graph/);
    await expect(wires(page)).toHaveCount(1);
    // A graph's function to a table column: the column is filled.
    await page.locator(`g[data-object-id="${graph}"]`).focus();
    await pick("Graph tools", "Connect to…");
    await choose(/Table.*column y/, /function 1/);
    await expect(wires(page)).toHaveCount(2);
    await expect(shown(page, table).filter({ hasText: /^4$/ })).toHaveCount(1);
    // A table column to a graph: the rows are plotted.
    await page.locator(`g[data-object-id="${table}"]`).focus();
    await pick("Table tools", "Connect to…");
    await choose(/^Graph( 1)?$/, /column y/);
    await expect(wires(page)).toHaveCount(3);
    // Disconnect… lists the links of the table and takes one away.
    await pick("Table tools", "Disconnect…");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /plotted on/ })
      .first()
      .focus();
    await page.keyboard.press("Enter");
    await expect(wires(page)).toHaveCount(2);
  });
});

test.describe("connecting by the command box", () => {
  test("“connect graph 1 function 1 to table 1 column y” fills the column, and “disconnect” takes it away", async ({
    page,
  }) => {
    const { table } = await tableAndGraph(page);
    const box = page.getByRole("combobox", { name: "What would you like to do?" });
    await box.fill("connect graph 1 function 1 to table 1 column y");
    await page.keyboard.press("Enter");
    await expect(shown(page, table).filter({ hasText: /^4$/ })).toHaveCount(1);
    await expect(page.locator("path.mc-wire")).toHaveCount(1);
    await box.fill("disconnect table 1 column y");
    await page.keyboard.press("Enter");
    await expect(page.locator("path.mc-wire")).toHaveCount(0);
    await expect(shown(page, table).filter({ hasText: /^4$/ })).toHaveCount(0);
  });
});

/** Two switches: Space moves the ring on, Enter chooses. Nothing else is pressed in a switch test. */
const ring = (page: Page) => page.getByTestId("scan-label");
const ringText = async (page: Page) => (await ring(page).textContent())?.trim() ?? "";
async function scanTo(page: Page, name: RegExp | string, max = 200) {
  const seen: string[] = [];
  for (let i = 0; i < max; i++) {
    const text = await ringText(page);
    if (typeof name === "string" ? text === name : name.test(text)) return;
    seen.push(text);
    await expect
      .poll(async () => {
        if ((await ringText(page)) === text) await page.keyboard.press("Space");
        return ringText(page);
      })
      .not.toBe(text);
  }
  throw new Error(`The ring never reached ${String(name)}; it went over ${seen.slice(0, 60).join(" | ")}`);
}
async function choose(page: Page, ...names: (RegExp | string)[]) {
  for (const name of names) {
    await scanTo(page, name);
    await page.keyboard.press("Enter");
  }
}

test.describe("Connect to… with two switches only", () => {
  test("a table column is connected to a graph with only Space and Enter, and no pointer press", async ({ page }) => {
    test.setTimeout(180_000);
    await page.addInitScript(() => {
      const w = window as unknown as { __presses: number };
      w.__presses = 0;
      for (const type of ["pointerdown", "mousedown", "touchstart", "click"])
        window.addEventListener(
          type,
          (e) => {
            if (type === "click" && (e as MouseEvent).detail === 0) return;
            w.__presses++;
          },
          true,
        );
    });
    await tableAndGraph(page);
    const settings = await openSettings(page, "Switch scanning");
    await settings.getByRole("radio", { name: "Two switches" }).click();
    await settings.getByRole("button", { name: "Close settings" }).click();
    await expect(settings).toBeHidden();
    await focusBoard(page);
    await page.evaluate(() => ((window as unknown as { __presses: number }).__presses = 0));
    await page.keyboard.press("Escape");
    await page.keyboard.press("Enter");
    await choose(page, "Board", "Graph 1");
    // Choosing the graph puts the ring in its bar: Edit, Listen … More.
    await expect(ring(page)).toHaveText("Edit");
    await choose(page, "More");
    // The menu is the only thing scanned while it is open: the tile row first, then each group.
    await expect(ring(page)).toHaveText("Menu");
    await choose(page, "Menu", /^Links/, "Connect to…");
    await expect(page.getByRole("dialog", { name: "Connect to…" })).toBeVisible();
    await expect(ring(page)).toHaveText(/Connect to…/);
    await choose(page, /Connect to…/, /^Table/);
    await expect(page.locator("path.mc-wire")).toHaveCount(1);
    expect(await page.evaluate(() => (window as unknown as { __presses: number }).__presses)).toBe(0);
  });
});
