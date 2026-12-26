import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQuestionSet } from "../../logic/questions/set";
import { EXAMPLES } from "../../logic/questions/examples";
import { QuestionContent } from "./QuestionCard";

// MathLive needs a real browser. This stands in for the one thing that matters here: it says what was typed from a
// timer of its own, not as the key goes down.
vi.mock("../../../ui/math/MathField", () => ({
  MathField: ({ label, onInput }: { label: string; onInput(latex: string): void }) => (
    <input aria-label={label} onChange={(e) => (({ value }) => setTimeout(() => onInput(value)))(e.target)} />
  ),
}));

vi.mock("../../../ui/math/EquationView", () => ({ MathText: ({ latex }: { latex: string }) => latex }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const [number] = EXAMPLES.questions;

describe("checking an answer", () => {
  it("checks what was just typed, even when Check is pressed before the field has said it", () => {
    vi.useFakeTimers();
    const set = createQuestionSet({
      mode: "answer",
      questions: [number!],
      keys: { [number!.id]: EXAMPLES.keys[number!.id]! },
      check: true,
      tries: 2,
    });
    render(<QuestionContent set={set} id={number!.id} name="Question 1" />);
    const type = (value: string) => fireEvent.change(screen.getByRole("textbox"), { target: { value } });
    const check = () => fireEvent.click(screen.getByRole("button", { name: "Check Question 1" }));

    type("4");
    act(() => void vi.runAllTimers());
    check();
    act(() => void vi.runAllTimers());
    expect(set.getState().results[number!.id]?.verdict).toBe("wrong");

    type("5");
    check();
    act(() => void vi.runAllTimers());
    expect(set.getState().results[number!.id]?.verdict).toBe("right");
    expect(set.getState().used[number!.id]).toBe(2);
  });
});
