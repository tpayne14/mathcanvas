import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { describe, expect, it, vi, type Mock } from "vitest";
import { axeViolations } from "../../test/axe";
import { Menu, type MenuItem } from "./Menu";

const Icon = () => <svg data-testid="icon" />;

/** The contextual bar's More menu for a graph, as in the prototype. */
function moreItems(overrides: Partial<Record<string, Partial<MenuItem>>> = {}) {
  const labels = ["Make square", "Exact values", "Duplicate", "Delete the graph"];
  const calls: Record<string, Mock<() => void>> = {};
  const items: MenuItem[] = labels.map((label) => {
    calls[label] = vi.fn();
    return { label, onSelect: calls[label]!, ...overrides[label] };
  });
  return { items, calls };
}

function More(props: { items: MenuItem[]; disabled?: boolean }) {
  return (
    <>
      <Menu items={props.items} disabled={props.disabled}>
        More
      </Menu>
      <button type="button">Outside</button>
    </>
  );
}

const trigger = () => screen.getByRole("button", { name: "More" });
const item = (name: string) => screen.getByRole("menuitem", { name });
const theMenu = () => screen.queryByRole("menu");

describe("Menu", () => {
  it("is a menu button: aria-haspopup, aria-expanded, and a named menu of menuitems when open", async () => {
    const user = userEvent.setup();
    render(<More items={moreItems().items} />);
    expect(trigger()).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger()).toHaveAttribute("aria-expanded", "false");
    expect(trigger()).not.toHaveAttribute("aria-controls");
    expect(theMenu()).toBeNull();
    await user.click(trigger());
    const menu = screen.getByRole("menu", { name: "More" });
    expect(trigger()).toHaveAttribute("aria-expanded", "true");
    expect(trigger()).toHaveAttribute("aria-controls", menu.id);
    expect(screen.getAllByRole("menuitem").map((el) => el.textContent)).toEqual([
      "Make square",
      "Exact values",
      "Duplicate",
      "Delete the graph",
    ]);
    for (const el of screen.getAllByRole("menuitem")) {
      expect(el.tagName).toBe("BUTTON");
      expect(el).toHaveAttribute("type", "button");
      expect(el).toHaveAttribute("tabindex", "-1");
    }
  });

  it("opens on the first item by click, Enter, Space and ArrowDown, and on the last by ArrowUp", async () => {
    const user = userEvent.setup();
    render(<More items={moreItems().items} />);
    await user.click(trigger());
    expect(item("Make square")).toHaveFocus();
    await user.click(trigger());
    expect(theMenu()).toBeNull();
    expect(trigger()).toHaveFocus();
    for (const key of ["{Enter}", " ", "{ArrowDown}"]) {
      trigger().focus();
      await user.keyboard(key);
      expect(item("Make square")).toHaveFocus();
      await user.keyboard("{Escape}");
    }
    await user.keyboard("{ArrowUp}");
    expect(item("Delete the graph")).toHaveFocus();
  });

  it("moves with the arrow keys, wrapping, and Home and End", async () => {
    const user = userEvent.setup();
    render(<More items={moreItems().items} />);
    trigger().focus();
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(item("Exact values")).toHaveFocus();
    await user.keyboard("{ArrowUp}{ArrowUp}");
    expect(item("Delete the graph")).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(item("Make square")).toHaveFocus();
    await user.keyboard("{End}");
    expect(item("Delete the graph")).toHaveFocus();
    await user.keyboard("{Home}");
    expect(item("Make square")).toHaveFocus();
  });

  it("moves to the next item starting with a typed letter, one key at a time", async () => {
    const user = userEvent.setup();
    const { items } = moreItems();
    render(<More items={[...items, { label: "Download", onSelect: () => {} }]} />);
    trigger().focus();
    await user.keyboard("{ArrowDown}d");
    expect(item("Duplicate")).toHaveFocus();
    await user.keyboard("D");
    expect(item("Delete the graph")).toHaveFocus();
    await user.keyboard("d");
    expect(item("Download")).toHaveFocus();
    await user.keyboard("d");
    expect(item("Duplicate")).toHaveFocus();
    // No item starts with q: focus stays.
    await user.keyboard("q");
    expect(item("Duplicate")).toHaveFocus();
  });

  it("chooses with Enter, Space or a click: closes, returns focus to the trigger, then acts", async () => {
    const user = userEvent.setup();
    const { items, calls } = moreItems();
    render(<More items={items} />);
    trigger().focus();
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    expect(calls["Exact values"]).toHaveBeenCalledTimes(1);
    expect(theMenu()).toBeNull();
    expect(trigger()).toHaveFocus();
    expect(trigger()).toHaveAttribute("aria-expanded", "false");
    await user.keyboard("{ArrowUp} ");
    expect(calls["Delete the graph"]).toHaveBeenCalledTimes(1);
    expect(trigger()).toHaveFocus();
    await user.click(trigger());
    await user.click(item("Duplicate"));
    expect(calls["Duplicate"]).toHaveBeenCalledTimes(1);
    expect(theMenu()).toBeNull();
    expect(trigger()).toHaveFocus();
  });

  it("closes with Escape and Tab, returning focus to the trigger, and keeps Escape to itself", async () => {
    const user = userEvent.setup();
    const onParentKeyDown = vi.fn();
    render(
      // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- a stand-in for a dialog listening for Escape
      <div onKeyDown={(e) => onParentKeyDown(e.key)}>
        <More items={moreItems().items} />
      </div>,
    );
    trigger().focus();
    await user.keyboard("{ArrowDown}{Escape}");
    expect(theMenu()).toBeNull();
    expect(trigger()).toHaveFocus();
    expect(onParentKeyDown).not.toHaveBeenCalledWith("Escape");
    await user.keyboard("{ArrowDown}{Tab}");
    expect(theMenu()).toBeNull();
    expect(trigger()).toHaveFocus();
    await user.keyboard("{ArrowDown}{Shift>}{Tab}{/Shift}");
    expect(theMenu()).toBeNull();
    expect(trigger()).toHaveFocus();
  });

  it("closes on a click outside, leaving focus where the click put it", async () => {
    const user = userEvent.setup();
    const { items, calls } = moreItems();
    render(<More items={items} />);
    await user.click(trigger());
    await user.click(screen.getByRole("button", { name: "Outside" }));
    expect(theMenu()).toBeNull();
    expect(screen.getByRole("button", { name: "Outside" })).toHaveFocus();
    expect(trigger()).toHaveAttribute("aria-expanded", "false");
    expect(Object.values(calls).every((c) => c.mock.calls.length === 0)).toBe(true);
  });

  it("closes when focus leaves it some other way", async () => {
    const user = userEvent.setup();
    render(<More items={moreItems().items} />);
    await user.click(trigger());
    act(() => screen.getByRole("button", { name: "Outside" }).focus());
    expect(theMenu()).toBeNull();
  });

  it("passes over unavailable items, which say so and do nothing when clicked", async () => {
    const user = userEvent.setup();
    const { items, calls } = moreItems({ "Make square": { disabled: true }, Duplicate: { disabled: true } });
    render(<More items={items} />);
    trigger().focus();
    await user.keyboard("{ArrowDown}");
    expect(item("Exact values")).toHaveFocus();
    expect(item("Make square")).toHaveAttribute("aria-disabled", "true");
    expect(item("Make square").className).toContain("aria-disabled:opacity-50");
    await user.keyboard("{ArrowDown}");
    expect(item("Delete the graph")).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(item("Exact values")).toHaveFocus();
    await user.keyboard("{Home}");
    expect(item("Exact values")).toHaveFocus();
    await user.keyboard("d");
    expect(item("Delete the graph")).toHaveFocus();
    await user.click(item("Make square"));
    expect(calls["Make square"]).not.toHaveBeenCalled();
    expect(theMenu()).not.toBeNull();
  });

  it("focuses the menu itself when no item can be chosen", async () => {
    const user = userEvent.setup();
    const { items } = moreItems(
      Object.fromEntries(
        ["Make square", "Exact values", "Duplicate", "Delete the graph"].map((l) => [l, { disabled: true }]),
      ),
    );
    render(<More items={items} />);
    trigger().focus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menu")).toHaveFocus();
    await user.keyboard("{ArrowDown}{End}{Escape}");
    expect(trigger()).toHaveFocus();
  });

  it("when the trigger is disabled, stays focusable and doesn't open", async () => {
    const user = userEvent.setup();
    render(<More items={moreItems().items} disabled />);
    expect(trigger()).toHaveAttribute("aria-disabled", "true");
    await user.click(trigger());
    trigger().focus();
    await user.keyboard("{Enter} {ArrowDown}{ArrowUp}");
    expect(theMenu()).toBeNull();
    expect(trigger()).toHaveAttribute("aria-expanded", "false");
  });

  it("keeps item icons out of the names, and can have an icon-only trigger with a label", async () => {
    const user = userEvent.setup();
    render(
      <Menu
        iconOnly
        icon={<Icon />}
        aria-label="More"
        items={[{ label: "Duplicate", icon: <Icon />, onSelect: () => {} }]}
      />,
    );
    expect(trigger()).not.toHaveAttribute("title");
    await user.click(trigger());
    expect(screen.getByRole("menu", { name: "More" })).toBeInTheDocument();
    const icon = item("Duplicate").querySelector("[data-testid=icon]");
    expect(icon?.parentElement).toHaveAttribute("aria-hidden", "true");
  });

  it("floats on the drawer layer, fixed to the screen", async () => {
    const user = userEvent.setup();
    render(
      <Menu items={moreItems().items} align="end">
        More
      </Menu>,
    );
    await user.click(trigger());
    const classes = screen.getByRole("menu").className;
    // Fixed to the screen, so a row that scrolls can't cut it off; placed from the trigger's edge.
    expect(classes).toContain("fixed");
    expect(classes).toContain("z-(--mc-z-drawer)");
    expect(classes).toContain("shadow-(--mc-shadow)");
  });

  it("stays on screen: moves sideways, and opens above when there's no room below", async () => {
    const user = userEvent.setup();
    const rect = (left: number, top: number, width: number, height: number) =>
      ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top }) as DOMRect;
    const spy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.getAttribute("role") === "menu") return rect(window.innerWidth - 100, window.innerHeight - 40, 200, 160);
      return rect(window.innerWidth - 100, window.innerHeight - 90, 80, 44);
    });
    document.documentElement.style.setProperty("--mc-size-gap", "0.5rem");
    document.documentElement.style.fontSize = "16px";
    render(<More items={moreItems().items} />);
    await user.click(trigger());
    const menu = screen.getByRole("menu");
    // 200px wide, so its left edge is 208px (its width plus the 8px --mc-size-gap) from the right edge;
    // above the trigger (160px tall, 4px clear of it) as there's no room below.
    expect(menu.style.left).toBe(`${window.innerWidth - 208}px`);
    expect(menu.style.top).toBe(`${window.innerHeight - 90 - 160 - 4}px`);
    spy.mockRestore();
    document.documentElement.removeAttribute("style");
  });

  it("is at least --mc-size-target per item, --mc-size-gap apart, using tokens, never literal values", async () => {
    const user = userEvent.setup();
    const { container } = render(<More items={moreItems().items} />);
    await user.click(trigger());
    expect(screen.getByRole("menu").className).toContain("gap-(--mc-size-gap)");
    for (const el of screen.getAllByRole("menuitem")) {
      expect(el.className).toContain("min-h-(--mc-size-target)");
      expect(el.className).toContain("text-(length:--mc-text-base)");
      expect(el.className).toContain("focus-visible:outline-(length:--mc-focus-width)");
    }
    expect(trigger().className).toContain("min-h-(--mc-size-target)");
    const all = [...container.querySelectorAll("*")].map((el) => el.getAttribute("class") ?? "").join(" ");
    expect(all).not.toMatch(/#[0-9a-f]{3,8}\b|\[\d+px\]/i);
    expect(all).not.toMatch(/\btext-(xs|\[)/);
  });

  it("has words on every item, and a named trigger (types)", () => {
    // @ts-expect-error A menu item needs its words.
    render(<Menu items={[{ onSelect: () => {} }]}>More</Menu>);
    // @ts-expect-error An icon-only trigger needs an aria-label.
    render(<Menu iconOnly icon={<Icon />} items={[]} />);
    render(
      // @ts-expect-error aria-expanded is the menu's own.
      <Menu aria-expanded items={[]}>
        More
      </Menu>,
    );
    expect(screen.getAllByRole("button")).toHaveLength(3);
  });

  it("forwards its ref to the trigger and passes other props through", async () => {
    const user = userEvent.setup();
    const ref = createRef<HTMLButtonElement>();
    const onClick = vi.fn();
    const onKeyDown = vi.fn();
    render(
      <Menu ref={ref} id="more" data-kind="x" onClick={onClick} onKeyDown={onKeyDown} items={moreItems().items}>
        More
      </Menu>,
    );
    expect(ref.current).toBe(trigger());
    expect(trigger()).toHaveAttribute("id", "more");
    expect(trigger()).toHaveAttribute("data-kind", "x");
    await user.click(trigger());
    expect(onClick).toHaveBeenCalled();
    expect(screen.getByRole("menu")).toHaveAttribute("id", "more-menu");
    await user.keyboard("{Escape}{ArrowDown}");
    expect(onKeyDown).toHaveBeenCalled();
  });

  it("lets onClick or onKeyDown on the trigger cancel opening", () => {
    render(
      <Menu onClick={(e) => e.preventDefault()} onKeyDown={(e) => e.preventDefault()} items={moreItems().items}>
        More
      </Menu>,
    );
    fireEvent.click(trigger());
    fireEvent.keyDown(trigger(), { key: "ArrowDown" });
    expect(theMenu()).toBeNull();
  });

  it("has checkable and one-of items that stay open when asked, with a group label", async () => {
    const user = userEvent.setup();
    const a = vi.fn();
    const b = vi.fn();
    render(
      <More
        items={[
          { label: "Letters", heading: "On the shape", check: { on: true }, keepOpen: true, onSelect: a },
          { label: "Solid", check: { on: false, kind: "radio" }, onSelect: b },
        ]}
      />,
    );
    await user.click(trigger());
    expect(screen.getByText("On the shape")).toBeInTheDocument();
    const letters = screen.getByRole("menuitemcheckbox", { name: "Letters" });
    expect(letters).toHaveAttribute("aria-checked", "true");
    const solid = screen.getByRole("menuitemradio", { name: "Solid" });
    expect(solid).toHaveAttribute("aria-checked", "false");
    await user.click(letters);
    expect(a).toHaveBeenCalledTimes(1);
    // It kept the menu open, so another can be chosen; a plain item closes it.
    expect(theMenu()).toBeInTheDocument();
    await user.click(solid);
    expect(b).toHaveBeenCalledTimes(1);
    expect(theMenu()).not.toBeInTheDocument();
  });

  it("has no axe violations, closed or open", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <>
        <More items={moreItems({ Duplicate: { disabled: true, icon: <Icon /> } }).items} />
        <Menu iconOnly icon={<Icon />} aria-label="Text size and contrast" items={[]} />
      </>,
    );
    expect(await axeViolations(container)).toEqual([]);
    await user.click(trigger());
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("Menu: one choice of several", () => {
  it("makes items with `checked` menuitemradio, with the chosen one checked", async () => {
    const user = userEvent.setup();
    render(
      <Menu
        iconOnly
        icon={<span />}
        aria-label="Sort"
        items={[
          { label: "Board order", check: { on: true, kind: "radio" }, onSelect: () => {} },
          { label: "A to Z", check: { on: false, kind: "radio" }, onSelect: () => {} },
        ]}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Sort" }));
    expect(screen.getByRole("menuitemradio", { name: "Board order" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("menuitemradio", { name: "A to Z" })).toHaveAttribute("aria-checked", "false");
  });
});
