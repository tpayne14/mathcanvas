import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, useRef, useState, type ReactNode, type RefObject } from "react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../test/axe";
import { Dialog, type DialogProps } from "./Dialog";
import { Field } from "./Field";
import { Menu } from "./Menu";

// jsdom's <dialog> has no showModal(); src/test/setup.ts adds a minimal one (it sets `open`, and close()
// fires `close`). It doesn't make the page inert or handle Escape and Tab: the component does those itself,
// which is what these tests check.

type Extra = Partial<Omit<DialogProps, "open" | "onClose" | "title">> & {
  children?: ReactNode;
  onClose?: () => void;
  initialRef?: boolean;
  returnRef?: boolean;
};

/** "Name the graph", opened from a button, as a settings-style dialog would be. */
function NameGraph({ initialRef, returnRef, onClose, children, ...extra }: Extra) {
  const [open, setOpen] = useState(false);
  const initial = useRef<HTMLInputElement>(null);
  const elsewhere = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Rename
      </button>
      <button type="button" ref={elsewhere}>
        Elsewhere
      </button>
      <Dialog
        open={open}
        onClose={() => {
          onClose?.();
          setOpen(false);
        }}
        title="Name the graph"
        initialFocus={initialRef ? (initial as RefObject<HTMLElement | null>) : undefined}
        returnFocus={returnRef ? (elsewhere as RefObject<HTMLElement | null>) : undefined}
        footer={
          <>
            <button type="button">Cancel</button>
            <button type="button">Save</button>
          </>
        }
        {...extra}
      >
        {children ?? (
          <>
            <Field label="Name" />
            <Field label="Note" ref={initial} />
          </>
        )}
      </Dialog>
    </>
  );
}

const opener = () => screen.getByRole("button", { name: "Rename" });
const theDialog = () => screen.queryByRole("dialog");
const closeButton = () => screen.getByRole("button", { name: "Close" });

async function openIt(user: ReturnType<typeof userEvent.setup>) {
  await user.click(opener());
  return screen.getByRole("dialog", { name: "Name the graph" });
}

describe("Dialog", () => {
  it("is a native modal <dialog>, named by its visible title and described by its description", async () => {
    const user = userEvent.setup();
    render(<NameGraph description="The name shows on the board and in the list." />);
    expect(theDialog()).toBeNull();
    const dialog = await openIt(user);
    expect(dialog.tagName).toBe("DIALOG");
    expect(dialog).toHaveAttribute("open");
    expect(screen.getByRole("heading", { name: "Name the graph", level: 2 })).toBeVisible();
    expect(dialog).toHaveAccessibleDescription("The name shows on the board and in the list.");
  });

  it("has no description unless given one, and adds any aria-describedby after it", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<NameGraph />);
    expect(await openIt(user)).not.toHaveAttribute("aria-describedby");
    unmount();
    render(
      <>
        <p id="extra">Names can be changed later.</p>
        <NameGraph description="Shown on the board." aria-describedby="extra" />
      </>,
    );
    expect(await openIt(user)).toHaveAccessibleDescription("Shown on the board. Names can be changed later.");
  });

  it("moves focus in: to the first thing in the content, not Close", async () => {
    const user = userEvent.setup();
    render(<NameGraph />);
    await openIt(user);
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveFocus();
  });

  it("moves focus to initialFocus if given, else to the dialog itself when the content has nothing to focus", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<NameGraph initialRef />);
    await openIt(user);
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveFocus();
    unmount();
    render(<NameGraph footer={null}>Just words.</NameGraph>);
    const dialog = await openIt(user);
    expect(dialog).toHaveFocus();
  });

  it("keeps focus inside: Tab and Shift+Tab wrap", async () => {
    const user = userEvent.setup();
    render(<NameGraph />);
    await openIt(user);
    const name = screen.getByRole("textbox", { name: "Name" });
    await user.tab();
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Save" })).toHaveFocus();
    await user.tab();
    expect(closeButton()).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Save" })).toHaveFocus();
    await user.tab();
    await user.tab();
    expect(name).toHaveFocus();
    await user.tab({ shift: true });
    expect(closeButton()).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Save" })).toHaveFocus();
  });

  it("wraps from the dialog itself too", async () => {
    const user = userEvent.setup();
    render(<NameGraph footer={null}>Just words.</NameGraph>);
    const dialog = await openIt(user);
    expect(dialog).toHaveFocus();
    await user.tab();
    expect(closeButton()).toHaveFocus();
    dialog.focus();
    await user.tab({ shift: true });
    expect(closeButton()).toHaveFocus();
  });

  it("closes with Escape and with Close, returning focus to the opener", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<NameGraph onClose={onClose} />);
    await openIt(user);
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(theDialog()).toBeNull();
    expect(opener()).toHaveFocus();
    await openIt(user);
    await user.click(closeButton());
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(theDialog()).toBeNull();
    expect(opener()).toHaveFocus();
  });

  it("returns focus to returnFocus if given", async () => {
    const user = userEvent.setup();
    render(<NameGraph returnRef />);
    await openIt(user);
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Elsewhere" })).toHaveFocus();
  });

  it("asks to close on the browser's cancel event, without closing itself", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="Name the graph">
        Words
      </Dialog>,
    );
    const dialog = screen.getByRole("dialog");
    const cancel = new Event("cancel", { cancelable: true });
    fireEvent(dialog, cancel);
    expect(cancel.defaultPrevented).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(dialog).toHaveAttribute("open");
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("lets a menu inside keep Escape to itself", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <NameGraph onClose={onClose}>
        <Menu items={[{ label: "Duplicate", onSelect: () => {} }]}>More</Menu>
      </NameGraph>,
    );
    await openIt(user);
    await user.keyboard("{Enter}");
    expect(screen.getByRole("menu")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("while it can't close, says why instead, and stays open with focus inside", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<NameGraph onClose={onClose} cannotClose="Save or discard your changes first." closeOnBackdrop />);
    const dialog = await openIt(user);
    const status = screen.getByRole("status");
    expect(status).toBeEmptyDOMElement();
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    expect(dialog).toHaveAttribute("open");
    expect(status).toHaveTextContent("Save or discard your changes first.");
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveFocus();
    await user.click(closeButton());
    expect(onClose).not.toHaveBeenCalled();
    expect(closeButton()).toHaveAccessibleDescription(expect.stringContaining("Save or discard your changes first."));
    fireEvent.pointerDown(dialog, { clientX: -10, clientY: -10 });
    fireEvent.click(dialog, { clientX: -10, clientY: -10 });
    expect(onClose).not.toHaveBeenCalled();
    expect(theDialog()).not.toBeNull();
  });

  it("closes on a press on the dimmed page only when closeOnBackdrop allows", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { unmount } = render(<NameGraph onClose={onClose} />);
    let dialog = await openIt(user);
    // jsdom has no layout: the dialog's box is 0×0 at the origin, so (-10, -10) is outside it.
    fireEvent.pointerDown(dialog, { clientX: -10, clientY: -10 });
    fireEvent.click(dialog, { clientX: -10, clientY: -10 });
    expect(onClose).not.toHaveBeenCalled();
    unmount();
    render(<NameGraph onClose={onClose} closeOnBackdrop />);
    dialog = await openIt(user);
    // A press that starts inside and ends outside (selecting text) doesn't count.
    fireEvent.pointerDown(screen.getByRole("textbox", { name: "Name" }));
    fireEvent.click(dialog, { clientX: -10, clientY: -10 });
    expect(onClose).not.toHaveBeenCalled();
    // Nor does a click on the content.
    fireEvent.pointerDown(screen.getByText("Name"));
    fireEvent.click(screen.getByText("Name"));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(dialog, { clientX: -10, clientY: -10 });
    fireEvent.click(dialog, { clientX: -10, clientY: -10 });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(theDialog()).toBeNull();
    expect(opener()).toHaveFocus();
  });

  it("locks the page's scroll while open, and puts it back after", async () => {
    const user = userEvent.setup();
    document.body.style.overflow = "auto";
    render(<NameGraph />);
    await openIt(user);
    expect(document.body.style.overflow).toBe("hidden");
    await user.keyboard("{Escape}");
    expect(document.body.style.overflow).toBe("auto");
    document.body.removeAttribute("style");
  });

  it("keeps the lock until the last of two dialogs closes", () => {
    const { rerender } = render(
      <>
        <Dialog open onClose={() => {}} title="One" />
        <Dialog open onClose={() => {}} title="Two" />
      </>,
    );
    expect(document.body.style.overflow).toBe("hidden");
    rerender(
      <>
        <Dialog open onClose={() => {}} title="One" />
        <Dialog open={false} onClose={() => {}} title="Two" />
      </>,
    );
    expect(document.body.style.overflow).toBe("hidden");
    rerender(
      <>
        <Dialog open={false} onClose={() => {}} title="One" />
        <Dialog open={false} onClose={() => {}} title="Two" />
      </>,
    );
    expect(document.body.style.overflow).toBe("");
  });

  it("puts focus back and unlocks when removed while open", async () => {
    const user = userEvent.setup();
    function Removable() {
      const [shown, setShown] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setShown(true)}>
            Rename
          </button>
          {shown ? (
            <Dialog open onClose={() => {}} title="Name the graph">
              <button type="button" onClick={() => setShown(false)}>
                Done
              </button>
            </Dialog>
          ) : null}
        </>
      );
    }
    render(<Removable />);
    await user.click(opener());
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(theDialog()).toBeNull();
    expect(opener()).toHaveFocus();
    expect(document.body.style.overflow).toBe("");
  });

  it("has a quiet X named Close (in a tooltip too), at least --mc-size-target, and uses tokens, never literal values", async () => {
    const user = userEvent.setup();
    render(<NameGraph description="Shown on the board." />);
    const dialog = await openIt(user);
    expect(closeButton()).toHaveAccessibleName("Close");
    expect(closeButton().className).toContain("border-transparent");
    expect(closeButton().className).toContain("min-h-(--mc-size-target)");
    expect(closeButton().className).toContain("min-w-(--mc-size-target)");
    expect(dialog.className).toContain("z-(--mc-z-dialog)");
    expect(dialog.className).toContain("rounded-(--mc-radius-lg)");
    expect(dialog.className).toContain("duration-(--mc-duration)");
    expect(screen.getByRole("heading").className).toContain("text-(length:--mc-text-lg)");
    const all = [dialog, ...dialog.querySelectorAll("*")].map((el) => el.getAttribute("class") ?? "").join(" ");
    expect(all).not.toMatch(/#[0-9a-f]{3,8}\b|\[\d+px\]/i);
    expect(all).not.toMatch(/\btext-(xs|\[)/);
  });

  it("needs a title, and refuses another name (types)", () => {
    // @ts-expect-error A dialog needs its visible title.
    render(<Dialog open={false} onClose={() => {}} />);
    // @ts-expect-error The title is the name: no aria-label.
    render(<Dialog open={false} onClose={() => {}} title="Name the graph" aria-label="Rename" />);
    // @ts-expect-error The dialog is controlled: it needs onClose.
    render(<Dialog open={false} title="Name the graph" />);
    expect(theDialog()).toBeNull();
  });

  it("forwards its ref to the <dialog> and passes other props through", () => {
    const ref = createRef<HTMLDialogElement>();
    render(
      <Dialog open onClose={() => {}} title="Name the graph" ref={ref} id="rename" data-kind="x" className="extra">
        Words
      </Dialog>,
    );
    const dialog = screen.getByRole("dialog");
    expect(ref.current).toBe(dialog);
    expect(dialog).toHaveAttribute("id", "rename");
    expect(dialog).toHaveAttribute("aria-labelledby", "rename-title");
    expect(dialog).toHaveAttribute("data-kind", "x");
    expect(dialog.className).toContain("extra");
  });

  it("has no axe violations when open", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <NameGraph description="Shown on the board." cannotClose="Save or discard your changes first." />,
    );
    await openIt(user);
    await user.keyboard("{Escape}");
    expect(await axeViolations(container)).toEqual([]);
  });
});
