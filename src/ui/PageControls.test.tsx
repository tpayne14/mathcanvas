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
import { PageBar } from "./PageControls";

beforeEach(() => {
  useSettings.setState({ ...DEFAULT_SETTINGS });
});

/** The page bar wired to a store of its own, as App wires it. */
function Harness({ ws }: { ws: Workspace }) {
  const pages = useWorkspace((s) => pagesOf(s.doc), ws);
  const page = useWorkspace((s) => currentPageId(s.doc, s.page), ws);
  return <PageBar pages={pages} current={page} actions={ws.actions} />;
}

function setup() {
  const store = createWorkspaceStore();
  const ws = { store, actions: createActions(store) };
  const view = render(<Harness ws={ws} />);
  return { ws, view, user: userEvent.setup() };
}

const pageNow = (ws: Workspace) =>
  pageName(ws.store.getState().doc, currentPageId(ws.store.getState().doc, ws.store.getState().page));
const openMenu = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("button", { name: /^Pages, / }));
const menuNames = () =>
  screen
    .getAllByRole("menu")
    .flatMap((m) => [...m.querySelectorAll("[role^=menuitem]")])
    .map((i) => i.textContent);

describe("the page bar", () => {
  it("on a one-page board has only Page 1 of 1 and New page, and New page makes the second", async () => {
    const { ws, user } = setup();
    expect(screen.getByTestId("page-bar")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Previous page" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Next page" })).toBeNull();
    expect(screen.getByRole("button", { name: "Pages, Page 1 of 1" })).toHaveTextContent("Page 1 of 1");
    await openMenu(user);
    // Nothing to go to, move or delete: those are left out, not disabled.
    expect(menuNames()).toEqual(["Rename this page…"]);
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "New page" }));
    expect(pagesOf(ws.store.getState().doc)).toHaveLength(2);
    expect(pageNow(ws)).toBe("Page 2");
    expect(screen.getByRole("button", { name: "Pages, Page 2 of 2" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous page" })).toBeInTheDocument();
  });

  it("goes by Previous, Next and the menu's list of pages, the current one checked", async () => {
    const { ws, user } = setup();
    act(() => {
      ws.actions.addPage("Warm-up");
      ws.actions.addPage();
    });
    expect(pageNow(ws)).toBe("Page 3");
    expect(screen.getByRole("button", { name: "Next page" })).toHaveAttribute("aria-disabled", "true");
    await user.click(screen.getByRole("button", { name: "Previous page" }));
    expect(pageNow(ws)).toBe("Warm-up");
    await user.click(screen.getByRole("button", { name: "Next page" }));
    expect(pageNow(ws)).toBe("Page 3");
    await openMenu(user);
    expect(menuNames().slice(0, 3)).toEqual(["1. Page 1", "2. Warm-up", "3. Page 3"]);
    expect(screen.getByRole("menuitemradio", { name: "3. Page 3" })).toBeChecked();
    expect(document.body.textContent).not.toMatch(/\(page \d+\)/i);
    await user.click(screen.getByRole("menuitemradio", { name: "1. Page 1" }));
    expect(pageNow(ws)).toBe("Page 1");
    screen.getByRole("button", { name: "Next page" }).focus();
    await user.keyboard("{Enter}");
    expect(pageNow(ws)).toBe("Warm-up");
    expect(screen.getByRole("button", { name: "Pages, Warm-up, page 2 of 3" })).toBeInTheDocument();
  });

  it("leaves out Move earlier on page 1 and Move later on the last page", async () => {
    const { ws, user } = setup();
    act(() => void ws.actions.addPage());
    await openMenu(user);
    expect(menuNames()).toEqual([
      "1. Page 1",
      "2. Page 2",
      "Rename this page…",
      "Move this page earlier",
      "Delete this page…",
    ]);
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Previous page" }));
    await openMenu(user);
    expect(menuNames()).toEqual([
      "1. Page 1",
      "2. Page 2",
      "Rename this page…",
      "Move this page later",
      "Delete this page…",
    ]);
  });

  it("renames, moves and deletes the page being looked at", async () => {
    const { ws, user } = setup();
    act(() => void ws.actions.addPage());
    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Rename this page…" }));
    const dialog = await screen.findByRole("dialog", { name: "Name this page" });
    await user.type(within(dialog).getByRole("textbox", { name: "Name of the page" }), "Practice");
    await user.click(within(dialog).getByRole("button", { name: "Save name" }));
    expect(pageNow(ws)).toBe("Practice");

    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Move this page earlier" }));
    expect(pagesOf(ws.store.getState().doc)[0]!.name).toBe("Practice");
    await openMenu(user);
    expect(screen.queryByRole("menuitem", { name: "Move this page earlier" })).toBeNull();
    await user.keyboard("{Escape}");

    // Deleting asks first: Cancel keeps the page, and the confirm button takes it away.
    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Delete this page…" }));
    const ask = await screen.findByRole("dialog", { name: "Delete this page?" });
    expect(within(ask).getByRole("button", { name: "Cancel" })).toHaveFocus();
    await user.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(pagesOf(ws.store.getState().doc)).toHaveLength(2);
    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Delete this page…" }));
    await user.click(
      within(await screen.findByRole("dialog", { name: "Delete this page?" })).getByRole("button", {
        name: "Delete page",
      }),
    );
    expect(pagesOf(ws.store.getState().doc)).toHaveLength(1);
    // With one page left there is nothing to delete, so it isn't offered.
    await openMenu(user);
    expect(screen.queryByRole("menuitem", { name: "Delete this page…" })).toBeNull();
    await user.keyboard("{Escape}");
    // One undo brings the page back.
    act(() => void ws.store.getState().undo());
    expect(pagesOf(ws.store.getState().doc)).toHaveLength(2);
  });

  it("has a New page icon button with a tooltip", async () => {
    const { user } = setup();
    const add = screen.getByRole("button", { name: "New page" });
    expect(add.textContent?.trim()).toBe("");
    await user.hover(add);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("New page");
  });

  it("opens the naming dialog on the page's own name, and Enter saves it", async () => {
    const { ws, user } = setup();
    act(() => void ws.actions.addPage("Warm-up"));
    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Rename this page…" }));
    const field = await screen.findByRole("textbox", { name: "Name of the page" });
    expect(field).toHaveValue("Warm-up");
    await user.clear(field);
    await user.type(field, "Exit ticket{Enter}");
    expect(pageNow(ws)).toBe("Exit ticket");
  });

  it("offers templates and worksheets to a teacher only", async () => {
    const { user } = setup();
    await openMenu(user);
    expect(screen.queryByRole("menuitem", { name: "New page from template…" })).toBeNull();
    await user.keyboard("{Escape}");
    act(() => useSettings.setState({ mode: "teacher" }));
    await openMenu(user);
    expect(menuNames()).toEqual(["New page from template…", "New pages from a worksheet…", "Rename this page…"]);
  });

  it("has no accessibility violations, closed and with its menu open", async () => {
    const { ws, view, user } = setup();
    act(() => void ws.actions.addPage("Warm-up"));
    expect(await axeViolations(view.container)).toEqual([]);
    await openMenu(user);
    expect(await axeViolations(view.container)).toEqual([]);
  });
});
