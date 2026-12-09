import { fireEvent, render, screen } from "@testing-library/react";
import { axeViolations } from "../test/axe";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "./ErrorBoundary";

/** The safety net for errors (the owner's request, 1 December 2026). */
describe("the safety net for errors", () => {
  afterEach(() => vi.restoreAllMocks());
  let broken = true;
  function Board() {
    if (broken) throw new Error("drawing failed");
    return <p>The board</p>;
  }

  it("keeps the rest of the app when the board stops, says the work is kept, and brings the board back", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    broken = true;
    render(
      <div>
        <p>The toolbar</p>
        <ErrorBoundary scope="board">
          <Board />
        </ErrorBoundary>
      </div>,
    );
    expect(screen.getByText("The toolbar")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/Something went wrong while drawing it/);
    expect(screen.getByRole("alert")).toHaveTextContent(/Your work is/);
    expect(screen.getByRole("button", { name: "Save a copy" })).toBeInTheDocument();
    broken = false;
    fireEvent.click(screen.getByRole("button", { name: "Show the board again" }));
    expect(screen.getByText("The board")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows a page with Reload when the whole app stops", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    broken = true;
    render(
      <ErrorBoundary scope="app">
        <Board />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("heading", { name: "MathCanvas stopped" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
  });

  it("is plain enough to pass an accessibility check, and says what happened for a helper", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    broken = true;
    const { container } = render(
      <ErrorBoundary scope="board">
        <Board />
      </ErrorBoundary>,
    );
    expect(screen.getByText(/Error: drawing failed/)).toBeInTheDocument();
    expect(screen.getByTestId("board-stopped")).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });
});
