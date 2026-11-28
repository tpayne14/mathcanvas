import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../test/axe";
import { SegmentedControl, type SegmentedOption } from "./SegmentedControl";

const Icon = () => <svg data-testid="icon" />;

type Size = "standard" | "large" | "largest";
const SIZES: SegmentedOption<Size>[] = [
  { value: "standard", label: "Standard" },
  { value: "large", label: "Large" },
  { value: "largest", label: "Largest" },
];

/** A controlled control, like Settings → Button size. */
function Sizes({ options = SIZES, disabled }: { options?: SegmentedOption<Size>[]; disabled?: boolean }) {
  const [size, setSize] = useState<Size>("standard");
  return (
    <SegmentedControl label="Button size" options={options} value={size} onValueChange={setSize} disabled={disabled} />
  );
}

const radio = (name: string) => screen.getByRole("radio", { name });
const checkedName = () => screen.getByRole("radio", { checked: true }).textContent;

describe("SegmentedControl", () => {
  it("is a named radio group of native buttons, the chosen one checked", () => {
    render(<Sizes />);
    expect(screen.getByRole("radiogroup", { name: "Button size" })).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(radio("Standard")).toHaveAttribute("aria-checked", "true");
    expect(radio("Large")).toHaveAttribute("aria-checked", "false");
    expect(radio("Standard").tagName).toBe("BUTTON");
    expect(radio("Standard")).toHaveAttribute("type", "button");
  });

  it("has one tab stop, on the chosen segment", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Sizes />
        <button type="button">After</button>
      </>,
    );
    expect(radio("Standard")).toHaveAttribute("tabindex", "0");
    expect(radio("Large")).toHaveAttribute("tabindex", "-1");
    await user.tab();
    expect(radio("Standard")).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
  });

  it("chooses by click", async () => {
    const user = userEvent.setup();
    render(<Sizes />);
    await user.click(radio("Largest"));
    expect(checkedName()).toBe("Largest");
    expect(radio("Largest")).toHaveAttribute("tabindex", "0");
  });

  it("moves and chooses with the arrow keys, wrapping, and Home and End", async () => {
    const user = userEvent.setup();
    render(<Sizes />);
    radio("Standard").focus();
    await user.keyboard("{ArrowRight}");
    expect(radio("Large")).toHaveFocus();
    expect(checkedName()).toBe("Large");
    await user.keyboard("{ArrowDown}");
    expect(checkedName()).toBe("Largest");
    await user.keyboard("{ArrowRight}");
    expect(radio("Standard")).toHaveFocus();
    expect(checkedName()).toBe("Standard");
    await user.keyboard("{ArrowLeft}");
    expect(checkedName()).toBe("Largest");
    await user.keyboard("{ArrowUp}");
    expect(checkedName()).toBe("Large");
    await user.keyboard("{Home}");
    expect(radio("Standard")).toHaveFocus();
    expect(checkedName()).toBe("Standard");
    await user.keyboard("{End}");
    expect(radio("Largest")).toHaveFocus();
    expect(checkedName()).toBe("Largest");
  });

  it("chooses the focused segment with Space", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<SegmentedControl label="Button size" options={SIZES} value="standard" onValueChange={onValueChange} />);
    radio("Large").focus();
    await user.keyboard(" ");
    expect(onValueChange).toHaveBeenCalledWith("large");
  });

  it("is controlled: it asks for the new value and shows the one it's given", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const { rerender } = render(
      <SegmentedControl label="Mode" options={SIZES} value="standard" onValueChange={onValueChange} />,
    );
    await user.click(radio("Large"));
    expect(onValueChange).toHaveBeenCalledWith("large");
    expect(checkedName()).toBe("Standard");
    // Choosing the chosen one again asks for nothing.
    await user.click(radio("Standard"));
    expect(onValueChange).toHaveBeenCalledTimes(1);
    rerender(<SegmentedControl label="Mode" options={SIZES} value="large" onValueChange={onValueChange} />);
    expect(checkedName()).toBe("Large");
  });

  it("shows the chosen part by more than color: an accent fill, bold words and a check mark", () => {
    render(<Sizes />);
    const classes = radio("Standard").className;
    expect(classes).toContain("aria-checked:bg-accent");
    expect(classes).toContain("aria-checked:text-accent-fg");
    expect(classes).toContain("aria-checked:font-bold");
    expect(screen.getAllByTestId("segment-check")).toHaveLength(1);
    expect(radio("Standard")).toContainElement(screen.getByTestId("segment-check"));
    expect(screen.getByTestId("segment-check").parentElement).toHaveAttribute("aria-hidden", "true");
  });

  it("uses the target-size, focus and color tokens, never literal values", () => {
    render(<Sizes />);
    const group = screen.getByRole("radiogroup");
    const part = radio("Large");
    expect(part.className).toContain("min-h-(--mc-size-target)");
    expect(part.className).toContain("min-w-(--mc-size-target)");
    expect(part.className).toContain("text-(length:--mc-text-base)");
    expect(part.className).toContain("focus-visible:outline-(length:--mc-focus-width)");
    expect(group.className).toContain("border-border");
    const all = [group, ...screen.getAllByRole("radio")].map((el) => el.className).join(" ");
    expect(all).not.toMatch(/#[0-9a-f]{3,8}\b|\[\d+px\]/i);
  });

  it("keeps the option's icon out of the name", () => {
    render(
      <SegmentedControl
        label="Mode"
        options={[
          { value: "student", label: "Student", icon: <Icon /> },
          { value: "teacher", label: "Teacher" },
        ]}
        value="teacher"
        onValueChange={() => {}}
      />,
    );
    expect(radio("Student")).toContainElement(screen.getByTestId("icon"));
    expect(screen.getByTestId("icon").parentElement).toHaveAttribute("aria-hidden", "true");
  });

  it("passes over an unavailable choice, which stays focusable by click but isn't chosen", async () => {
    const user = userEvent.setup();
    render(<Sizes options={[SIZES[0]!, { ...SIZES[1]!, disabled: true }, SIZES[2]!]} />);
    expect(radio("Large")).toHaveAttribute("aria-disabled", "true");
    expect(radio("Large")).not.toBeDisabled();
    expect(radio("Large").className).toContain("opacity-50");
    await user.click(radio("Large"));
    expect(checkedName()).toBe("Standard");
    radio("Standard").focus();
    await user.keyboard("{ArrowRight}");
    expect(radio("Largest")).toHaveFocus();
    expect(checkedName()).toBe("Largest");
    await user.keyboard("{ArrowLeft}");
    expect(checkedName()).toBe("Standard");
  });

  it("when the whole control is disabled, stays focusable and nothing changes", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<SegmentedControl label="Mode" options={SIZES} value="standard" onValueChange={onValueChange} disabled />);
    const group = screen.getByRole("radiogroup", { name: "Mode" });
    expect(group).toHaveAttribute("aria-disabled", "true");
    expect(group.className).toContain("aria-disabled:opacity-50");
    for (const r of screen.getAllByRole("radio")) expect(r).toHaveAttribute("aria-disabled", "true");
    await user.click(radio("Large"));
    radio("Large").blur();
    await user.tab();
    expect(radio("Standard")).toHaveFocus();
    await user.keyboard("{ArrowRight}{End} ");
    expect(radio("Standard")).toHaveFocus();
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("puts the tab stop on the first usable choice when none is chosen", () => {
    render(
      <SegmentedControl
        label="Mode"
        options={[{ ...SIZES[0]!, disabled: true }, SIZES[1]!, SIZES[2]!]}
        value={"other" as Size}
        onValueChange={() => {}}
      />,
    );
    expect(screen.queryByRole("radio", { checked: true })).toBeNull();
    expect(radio("Large")).toHaveAttribute("tabindex", "0");
    expect(radio("Standard")).toHaveAttribute("tabindex", "-1");
  });

  it("can be named by a visible label instead", () => {
    render(
      <>
        <span id="size-label">Button size</span>
        <SegmentedControl aria-labelledby="size-label" options={SIZES} value="large" onValueChange={() => {}} />
      </>,
    );
    expect(screen.getByRole("radiogroup", { name: "Button size" })).toBeInTheDocument();
  });

  it("always has a group name, and only one kind", () => {
    // @ts-expect-error A segmented control needs a label or aria-labelledby.
    render(<SegmentedControl options={SIZES} value="large" onValueChange={() => {}} />);
    // @ts-expect-error aria-label can't replace label.
    render(<SegmentedControl aria-label="Size" options={SIZES} value="large" onValueChange={() => {}} />);
    render(
      // @ts-expect-error Not both label and aria-labelledby.
      <SegmentedControl label="Size" aria-labelledby="x" options={SIZES} value="large" onValueChange={() => {}} />,
    );
    // @ts-expect-error The value must be one of the options' type.
    render(<SegmentedControl label="Size" options={SIZES} value="huge" onValueChange={() => {}} />);
    expect(screen.getAllByRole("radiogroup")).toHaveLength(4);
  });

  it("warns in development with fewer than two or more than four choices", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<SegmentedControl label="Size" options={SIZES.slice(0, 1)} value="standard" onValueChange={() => {}} />);
    expect(error).toHaveBeenCalledWith(expect.stringContaining("two to four"));
    error.mockRestore();
  });

  it("forwards its ref to the group and passes other props through", async () => {
    const user = userEvent.setup();
    const ref = createRef<HTMLDivElement>();
    const onKeyDown = vi.fn();
    render(
      <SegmentedControl
        ref={ref}
        id="mode"
        data-kind="x"
        label="Mode"
        options={SIZES}
        value="standard"
        onValueChange={() => {}}
        onKeyDown={onKeyDown}
      />,
    );
    expect(ref.current).toBe(screen.getByRole("radiogroup"));
    expect(ref.current).toHaveAttribute("id", "mode");
    expect(ref.current).toHaveAttribute("data-kind", "x");
    radio("Standard").focus();
    await user.keyboard("{ArrowRight}");
    expect(onKeyDown).toHaveBeenCalled();
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <>
        <Sizes />
        <Sizes disabled />
        <SegmentedControl
          label="Mode"
          options={[
            { value: "student", label: "Student", icon: <Icon /> },
            { value: "teacher", label: "Teacher", disabled: true },
          ]}
          value="student"
          onValueChange={() => {}}
        />
      </>,
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});
