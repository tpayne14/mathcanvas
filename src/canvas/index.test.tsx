import { render, screen, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { describe, expect, it, vi } from "vitest";
import { emptyDocument } from "../doc/types";
import { Canvas } from "./index";

// MathLive's element setup needs a real browser; the math layer only uses its markup.
vi.mock("../math/mathlive-setup", () => ({ plainLetters: () => {} }));

describe("the canvas", () => {
  it("draws MathCanvas's own board", async () => {
    const onReady = vi.fn();
    render(
      <Suspense fallback={<p>Loading</p>}>
        <Canvas
          document={emptyDocument()}
          selection={[]}
          theme="light"
          reducedMotion={false}
          onChanges={vi.fn()}
          onSelectionChange={vi.fn()}
          onToolChange={vi.fn()}
          onZoomChange={vi.fn()}
          onUnsupported={vi.fn()}
          onReady={onReady}
        />
      </Suspense>,
    );
    // The new board loads MathLive and JSXGraph for its math layer, which takes a while in jsdom.
    expect(await screen.findByRole("group", { name: "Board" }, { timeout: 10_000 })).toBeInTheDocument();
    // onReady runs in an effect after the board mounts, which can land after it first appears.
    await waitFor(() => expect(onReady).toHaveBeenCalled());
    // Loading the math layer can take longer than a test's usual 5 seconds when the whole suite runs at once.
  }, 20_000);
});
