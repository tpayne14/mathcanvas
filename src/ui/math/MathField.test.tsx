import { describe, expect, it } from "vitest";
import source from "./MathField.tsx?raw";

// MathLive needs a real browser (e2e/third-list-menus.spec.ts renders the button); this checks what the code asks for.
describe("the math field's read-out button (T2)", () => {
  it("has a speaker icon, not a location pin, and a name and tooltip that say what it does", () => {
    expect(source).toContain("<Volume2 ");
    expect(source).not.toContain("MapPin");
    expect(source).toContain("Read out where the cursor is in ");
    expect(source).toContain("Read the formula out, and say where the cursor is");
  });
});
