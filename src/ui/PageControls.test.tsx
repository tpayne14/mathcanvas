import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { createActions } from "../doc/actions";
import { currentPageId } from "../doc/pages";
import { createWorkspaceStore } from "../doc/store";
import { pageName, pagesOf } from "../doc/types";
import { useWorkspace, type Workspace } from "../doc/workspace";
import { DEFAULT_SETTINGS, useSettings } from "../settings/settings";
import { axeViolations } from "../test/axe";
import { PageBar, PagesPanel } from "./PageControls";

beforeEach(() => {
  useSettings.setState({ ...DEFAULT_SETTINGS });
});

/** The controls wired to a store of their own, as App wires them. */
function Harness({ ws, bar }: { ws: Workspace; bar?: boolean }) {
  const pages = useWorkspace((s) => pagesOf(s.doc), ws);
  const page = useWorkspace((s) => currentPageId(s.doc, s.page), ws);
  const Controls = bar ? PageBar : PagesPanel;
  return <Controls pages={pages} current={page} actions={ws.actions} />;
}

function setup(bar = false) {
  const store = createWorkspaceStore();
  const ws = { store, actions: createActions(store) };
  const view = render(<Harness ws={ws} bar={bar} />);
  return { ws, view, user: userEvent.setup() };
}

const pageNow = (ws: Workspace) =>
  pageName(ws.store.getState().doc, currentPageId(ws.store.getState().doc, ws.store.getState().page));
const listed = () =>
  within(screen.getByRole("list", { name: "Pages of this board", hidden: true }))
    .getAllByRole("button", { hidden: true })
    .map((b) => b.querySelector(".sr-only")?.textContent);

describe("the pages panel (List drawer)", () => {
  it("on a one-page board has nothing to go to, and Add a page makes the second", async () => {
    const { ws, user } = setup();
    expect(screen.getByRole("button", { name: "Previous page" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "Next page" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "Pages, Page 1 of 1" })).toHaveAttribute("aria-expanded", "false");
    await user.click(screen.getByRole("button", { name: "Add a page" }));
    expect(pagesOf(ws.store.getState().doc)).toHaveLength(2);
    expect(pageNow(ws)).toBe("Page 2");
    expect(screen.getByRole("button", { name: "Pages, Page 2 of 2" })).toBeInTheDocument();
  });

  it("goes by Previous, Next and the list, says which page it is on in words, and by Enter", async () => {
    const { ws, user } = setup();
    ws.actions.addPage("Warm-up");
    ws.actions.addPage();
    expect(pageNow(ws)).toBe("Page 3");
    await user.click(screen.getByRole("button", { name: "Previous page" }));
    expect(pageNow(ws)).toBe("Warm-up");
    await user.click(screen.getByRole("button", { name: "Next page" }));
    expect(pageNow(ws)).toBe("Page 3");
    expect(screen.getByRole("button", { name: "Next page" })).toHaveAttribute("aria-disabled", "true");
    // The list is shut until asked for, then shows every page with the current one marked.
    const toggle = screen.getByRole("button", { name: "Pages, Page 3 of 3" });
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(listed()).toEqual(["Page 1", "Page 2, Warm-up", "Page 3, this page"]);
    expect(screen.getByRole("button", { name: "Page 3, this page" })).toHaveAttribute("aria-current", "page");
    // Shown as an ordered list, "1. Page name", with no "(page 2)" after the name (T35).
    expect(screen.getByRole("list", { name: "Pages of this board" }).tagName).toBe("OL");
    expect(document.body.textContent).toContain("1. Page 1");
    expect(document.body.textContent).toContain("2. Warm-up");
    expect(document.body.textContent).not.toMatch(/\(page \d+\)/i);
    await user.click(screen.getByRole("button", { name: "Page 1" }));
    expect(pageNow(ws)).toBe("Page 1");
    // Enter on Next page, as a switch or a keyboard does.
    screen.getByRole("button", { name: "Next page" }).focus();
    await user.keyboard("{Enter}");
    expect(pageNow(ws)).toBe("Warm-up");
    expect(screen.getByRole("button", { name: "Pages, Warm-up, page 2 of 3" })).toBeInTheDocument();
  });

  it("names, moves and deletes the page being looked at", async () => {
    const { ws, user } = setup();
    ws.actions.addPage();
    await user.click(screen.getByRole("button", { name: /^Pages, / }));
    await user.click(screen.getByRole("button", { name: "Name this page" }));
    const dialog = await screen.findByRole("dialog", { name: "Name this page" });
    await user.type(within(dialog).getByRole("textbox", { name: "Name of the page" }), "Practice");
    await user.click(within(dialog).getByRole("button", { name: "Save name" }));
    expect(pageNow(ws)).toBe("Practice");

    await user.click(screen.getByRole("button", { name: "Move this page earlier" }));
    expect(pagesOf(ws.store.getState().doc)[0]!.name).toBe("Practice");
    expect(screen.getByRole("button", { name: "Move this page earlier" })).toHaveAttribute("aria-disabled", "true");
    expect(listed()[0]).toBe("Page 1, Practice, this page");

    // Deleting asks first: Cancel keeps the page, and the confirm button takes it away.
    await user.click(screen.getByRole("button", { name: "Delete this page" }));
    const ask = await screen.findByRole("dialog", { name: "Delete this page?" });
    expect(within(ask).getByRole("button", { name: "Cancel" })).toHaveFocus();
    await user.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(pagesOf(ws.store.getState().doc)).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Delete this page" }));
    await user.click(
      within(await screen.findByRole("dialog", { name: "Delete this page?" })).getByRole("button", {
        name: "Delete page",
      }),
    );
    expect(pagesOf(ws.store.getState().doc)).toHaveLength(1);
    // With one page left there is nothing to delete, so the button isn't offered.
    expect(screen.queryByRole("button", { name: "Delete this page" })).toBeNull();
    // One undo brings the page back.
    act(() => void ws.store.getState().undo());
    expect(pagesOf(ws.store.getState().doc)).toHaveLength(2);
  });

  it("has an Add a page icon button with a tooltip, and a danger Delete button", async () => {
    const { ws, user } = setup();
    const add = screen.getByRole("button", { name: "Add a page" });
    expect(add.textContent?.trim()).toBe("");
    await user.hover(add);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Add a page");
    act(() => void ws.actions.addPage());
    await user.click(screen.getByRole("button", { name: /^Pages, / }));
    expect(screen.getByRole("button", { name: "Delete this page" }).className).toMatch(/danger/);
  });

  it("opens the naming dialog on the page's own name, and Enter saves it", async () => {
    const { ws, user } = setup();
    ws.actions.addPage("Warm-up");
    await user.click(screen.getByRole("button", { name: /^Pages, / }));
    await user.click(screen.getByRole("button", { name: "Name this page" }));
    const field = await screen.findByRole("textbox", { name: "Name of the page" });
    expect(field).toHaveValue("Warm-up");
    await user.clear(field);
    await user.type(field, "Exit ticket{Enter}");
    expect(pageNow(ws)).toBe("Exit ticket");
  });

  it("has no accessibility violations, closed and open", async () => {
    const { ws, view, user } = setup();
    act(() => void ws.actions.addPage("Warm-up"));
    expect(await axeViolations(view.container)).toEqual([]);
    await user.click(screen.getByRole("button", { name: /^Pages, / }));
    expect(await axeViolations(view.container)).toEqual([]);
  });
});

describe("the page bar", () => {
  it("is there on a one-page board too, offering Add a page and Name this page, with nowhere to go", async () => {
    const { ws, user } = setup(true);
    expect(screen.getByTestId("page-bar")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous page" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "Next page" })).toHaveAttribute("aria-disabled", "true");
    await user.click(screen.getByRole("button", { name: "Pages, Page 1 of 1" }));
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Add a page", "Name this page"]);
    await user.click(screen.getByRole("menuitem", { name: "Add a page" }));
    expect(pagesOf(ws.store.getState().doc)).toHaveLength(2);
  });

  it("goes between pages and has a menu to add, name, move and delete", async () => {
    const { ws, user } = setup(true);
    act(() => {
      ws.actions.addPage();
      ws.actions.addPage();
    });
    await user.click(screen.getByRole("button", { name: "Previous page" }));
    expect(pageNow(ws)).toBe("Page 2");
    await user.click(screen.getByRole("button", { name: "Pages, Page 2 of 3" }));
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual([
      "Add a page",
      "Name this page",
      "Move this page earlier",
      "Move this page later",
      "Delete this page",
    ]);
    await user.click(screen.getByRole("menuitem", { name: "Delete this page" }));
    expect(pagesOf(ws.store.getState().doc)).toHaveLength(3);
    await user.click(
      within(await screen.findByRole("dialog", { name: "Delete this page?" })).getByRole("button", {
        name: "Delete page",
      }),
    );
    expect(pagesOf(ws.store.getState().doc)).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: /^Pages, / }));
    await user.click(screen.getByRole("menuitem", { name: "Add a page" }));
    expect(pagesOf(ws.store.getState().doc)).toHaveLength(3);
  });

  it("has no accessibility violations, closed and with its menu open", async () => {
    const { ws, view, user } = setup(true);
    act(() => void ws.actions.addPage("Warm-up"));
    expect(await axeViolations(view.container)).toEqual([]);
    await user.click(screen.getByRole("button", { name: /^Pages, / }));
    expect(await axeViolations(view.container)).toEqual([]);
  });
});
