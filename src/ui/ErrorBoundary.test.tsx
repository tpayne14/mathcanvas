import { fireEvent, render, screen } from "@testing-library/react";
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
    expect(screen.getByRole("alert")).toHaveTextContent(/The board ran into a problem and stopped/);
    expect(screen.getByRole("alert")).toHaveTextContent(/Your work is/);
    expect(screen.getByRole("button", { name: "Save a copy to a file" })).toBeInTheDocument();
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
    expect(screen.getByRole("heading", { name: "MathCanvas ran into a problem and stopped." })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload the page" })).toBeInTheDocument();
  });
});
