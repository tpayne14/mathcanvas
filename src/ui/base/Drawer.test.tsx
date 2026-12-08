import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, useRef, useState, type RefObject } from "react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../test/axe";
import { Drawer, type DrawerProps } from "./Drawer";

type Extra = Partial<Omit<DrawerProps, "open" | "onClose" | "title">> & {
  onClose?: () => void;
  initialRef?: boolean;
  returnRef?: boolean;
};

/** The prototype's Board as a list: opened from the List button, beside a board that stays usable. */
function BoardList({ initialRef, returnRef, onClose, ...extra }: Extra) {
  const [open, setOpen] = useState(false);
  const second = useRef<HTMLButtonElement>(null);
  const board = useRef<HTMLButtonElement>(null);
  return (
    <div className="relative">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        List
      </button>
      <button type="button" ref={board}>
        Graph on the board
      </button>
      <Drawer
        open={open}
        onClose={() => {
          onClose?.();
          setOpen(false);
        }}
        title="Board as a list"
        initialFocus={initialRef ? (second as RefObject<HTMLElement | null>) : undefined}
        returnFocus={returnRef ? (board as RefObject<HTMLElement | null>) : undefined}
        {...extra}
      >
        <p>The same board, as a list.</p>
        <ul>
          <li>
            <button type="button">Equation 2x + 5 = 13</button>
          </li>
          <li>
            <button type="button" ref={second}>
              Graph y = 3x − 2
            </button>
          </li>
        </ul>
      </Drawer>
    </div>
  );
}

const listButton = () => screen.getByRole("button", { name: "List" });
const theDrawer = () => screen.queryByRole("complementary");
const closeButton = () => screen.getByRole("button", { name: "Close" });
const boardButton = () => screen.getByRole("button", { name: "Graph on the board" });

async function openIt(user: ReturnType<typeof userEvent.setup>) {
  await user.click(listButton());
  return screen.getByRole("complementary", { name: "Board as a list" });
}

describe("Drawer", () => {
  it("is a complementary landmark named by its visible title, shown only while open", async () => {
    const user = userEvent.setup();
    render(<BoardList />);
    expect(theDrawer()).toBeNull();
    const drawer = await openIt(user);
    expect(drawer.tagName).toBe("ASIDE");
    expect(screen.getByRole("heading", { name: "Board as a list", level: 2 })).toBeVisible();
    expect(drawer).not.toHaveAttribute("aria-modal");
  });

  it("includes titleExtra (a tag) in the name", () => {
    render(
      <Drawer open onClose={() => {}} title="Period 3 · Algebra 1" titleExtra={<span>Example class</span>}>
        Students
      </Drawer>,
    );
    expect(screen.getByRole("complementary", { name: "Period 3 · Algebra 1 Example class" })).toBeInTheDocument();
  });

  it("moves focus to its title on opening, or to initialFocus", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<BoardList />);
    await openIt(user);
    expect(screen.getByRole("heading", { name: "Board as a list" })).toHaveFocus();
    unmount();
    render(<BoardList initialRef />);
    await openIt(user);
    expect(screen.getByRole("button", { name: "Graph y = 3x − 2" })).toHaveFocus();
  });

  it("doesn't trap focus or lock scrolling: the board stays usable beside it", async () => {
    const user = userEvent.setup();
    render(<BoardList initialRef />);
    await openIt(user);
    expect(document.body.style.overflow).toBe("");
    await user.tab();
    expect(theDrawer()).not.toContainElement(document.activeElement as HTMLElement);
    expect(theDrawer()).toBeInTheDocument();
    await user.click(boardButton());
    expect(boardButton()).toHaveFocus();
    expect(theDrawer()).toBeInTheDocument();
  });

  it("closes with Escape while focus is inside, returning focus to the opener", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onOuterKeyDown = vi.fn();
    render(
      // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- a stand-in for the app listening for Escape
      <div onKeyDown={(e) => onOuterKeyDown(e.key)}>
        <BoardList onClose={onClose} />
      </div>,
    );
    await openIt(user);
    await user.tab();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onOuterKeyDown).not.toHaveBeenCalledWith("Escape");
    expect(theDrawer()).toBeNull();
    expect(listButton()).toHaveFocus();
    expect(listButton()).toHaveAttribute("aria-expanded", "false");
  });

  it("ignores Escape when focus is outside it", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<BoardList onClose={onClose} />);
    await openIt(user);
    boardButton().focus();
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    expect(theDrawer()).toBeInTheDocument();
  });

  it("closes with Close, returning focus to the opener, or to returnFocus", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<BoardList />);
    await openIt(user);
    await user.click(closeButton());
    expect(theDrawer()).toBeNull();
    expect(listButton()).toHaveFocus();
    unmount();
    render(<BoardList returnRef />);
    await openIt(user);
    await user.click(closeButton());
    expect(boardButton()).toHaveFocus();
  });

  it("closed again from its opener, leaves focus on the opener", async () => {
    const user = userEvent.setup();
    render(<BoardList />);
    await openIt(user);
    await user.click(boardButton());
    // The List button toggles it closed; then the student goes back to the board.
    await user.click(listButton());
    expect(theDrawer()).toBeNull();
    expect(listButton()).toHaveFocus();
    await openIt(user);
    act(() => boardButton().focus());
    await user.keyboard("{Escape}");
    expect(theDrawer()).toBeInTheDocument();
  });

  it("closed by its owner while focus is on the board leaves focus there", () => {
    const { rerender } = render(
      <>
        <button type="button">Graph on the board</button>
        <Drawer open onClose={() => {}} title="Board as a list">
          Items
        </Drawer>
      </>,
    );
    act(() => boardButton().focus());
    rerender(
      <>
        <button type="button">Graph on the board</button>
        <Drawer open={false} onClose={() => {}} title="Board as a list">
          Items
        </Drawer>
      </>,
    );
    expect(boardButton()).toHaveFocus();
  });

  it("opens on the end by default (RTL-aware), or the start, with its divider on the inner edge", () => {
    const { rerender } = render(
      <Drawer open onClose={() => {}} title="Board as a list">
        Items
      </Drawer>,
    );
    let classes = screen.getByRole("complementary").className;
    expect(classes).toContain("end-0");
    expect(classes).toContain("border-s");
    expect(classes).toContain("starting:translate-x-full");
    expect(classes).toContain("starting:rtl:-translate-x-full");
    rerender(
      <Drawer open onClose={() => {}} title="Board as a list" side="start">
        Items
      </Drawer>,
    );
    classes = screen.getByRole("complementary").className;
    expect(classes).toContain("start-0");
    expect(classes).toContain("border-e");
    expect(classes).not.toContain("end-0");
  });

  it("is full height with a scrolling body, on the drawer layer, using tokens, never literal values", async () => {
    const user = userEvent.setup();
    render(<BoardList />);
    const drawer = await openIt(user);
    expect(drawer.className).toContain("inset-y-0");
    expect(drawer.className).toContain("z-(--mc-z-drawer)");
    expect(drawer.className).toContain("duration-(--mc-duration)");
    expect(screen.getByText("The same board, as a list.").parentElement?.className).toContain("overflow-y-auto");
    expect(closeButton()).toHaveAccessibleName("Close");
    expect(closeButton().className).toContain("border-transparent");
    expect(closeButton().className).toContain("min-h-(--mc-size-target)");
    expect(closeButton().className).toContain("min-w-(--mc-size-target)");
    expect(screen.getByRole("heading").className).toContain("text-(length:--mc-text-lg)");
    const all = [drawer, ...drawer.querySelectorAll("*")].map((el) => el.getAttribute("class") ?? "").join(" ");
    expect(all).not.toMatch(/#[0-9a-f]{3,8}\b|\[\d+px\]/i);
    expect(all).not.toMatch(/\btext-(xs|\[)/);
  });

  it("needs a title, and refuses another name (types)", () => {
    // @ts-expect-error A drawer needs its visible title.
    render(<Drawer open={false} onClose={() => {}} />);
    // @ts-expect-error The title is the name: no aria-label.
    render(<Drawer open={false} onClose={() => {}} title="Board as a list" aria-label="List" />);
    // @ts-expect-error The drawer is controlled: it needs onClose.
    render(<Drawer open={false} title="Board as a list" />);
    expect(theDrawer()).toBeNull();
  });

  it("forwards its ref to the <aside> and passes other props through", () => {
    const ref = createRef<HTMLElement>();
    render(
      <Drawer open onClose={() => {}} title="Board as a list" ref={ref} id="list" data-kind="x" className="extra">
        Items
      </Drawer>,
    );
    const drawer = screen.getByRole("complementary");
    expect(ref.current).toBe(drawer);
    expect(drawer).toHaveAttribute("id", "list");
    expect(drawer).toHaveAttribute("aria-labelledby", "list-title");
    expect(drawer).toHaveAttribute("data-kind", "x");
    expect(drawer.className).toContain("extra");
  });

  it("has no axe violations when open", async () => {
    const user = userEvent.setup();
    const { container } = render(<BoardList />);
    await openIt(user);
    expect(await axeViolations(container)).toEqual([]);
  });
});
