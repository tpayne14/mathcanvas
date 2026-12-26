// The documents drawn with the board's but never reached: a backdrop under it, an overlay above it.
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createFreehand, createNote, createShape } from "../../doc/factories";
import { marksSpeech, referenceOn } from "../../doc/pages";
import { DEFAULT_PAGE_ID, emptyDocument, type DocObject, type WorkspaceDocument } from "../../doc/types";
import { axeViolations } from "../../test/axe";
import type { CanvasViewProps } from "../types";
import { pictured, withReference } from "./reference";
import SvgCanvas from "./SvgCanvas";

vi.mock("../../math/mathlive-setup", () => ({ plainLetters: () => {} }));
vi.mock("../../ui/math/GraphView", () => ({ GraphView: () => <div /> }));

const docOf = (...objects: DocObject[]): WorkspaceDocument => ({
  ...emptyDocument(),
  objects: Object.fromEntries(objects.map((o) => [o.id, o])),
  order: objects.map((o) => o.id),
});

const mine = createShape({ id: "mine", kind: "rectangle", position: { x: 0, y: 0 }, label: "Rectangle 1" });
const below = createShape({ id: "below", kind: "ellipse", position: { x: 0, y: 0 }, label: "Ellipse 1" });
const note = createNote({ id: "note", text: "Check line 2", position: { x: 10, y: 10 } });
const pen = createFreehand({
  id: "pen",
  position: { x: 5, y: 5 },
  points: [
    { x: 0, y: 0 },
    { x: 9, y: 9 },
  ],
});

describe("withReference", () => {
  it("is the board's own document when nothing else is drawn", () => {
    const shown = docOf(mine);
    expect(withReference(shown, null, emptyDocument())).toEqual({ drawn: shown, inertIds: undefined });
  });

  it("puts the backdrop first and the overlay last, both out of reach", () => {
    const { drawn, inertIds } = withReference(docOf(mine), docOf(below), docOf(pen, note));
    expect(drawn.order).toEqual(["below", "mine", "pen", "note"]);
    expect([...inertIds!].sort()).toEqual(["below", "note", "pen"]);
  });

  it("keeps the board's own object reachable when another has its id", () => {
    const { drawn, inertIds } = withReference(docOf(mine), null, docOf(mine, note));
    expect(drawn.order).toEqual(["mine", "note"]);
    expect(inertIds!.has("mine")).toBe(false);
  });
});

describe("what a picture of the whole board holds", () => {
  const ids = (objects: DocObject[]) => objects.map((o) => o.id);
  const theirs = { ...below, byStudent: true } as DocObject;
  const own = { ...mine, byStudent: true } as DocObject;

  it("is everything drawn, as seen: the student's work under, or the teacher's marks over", () => {
    expect(ids(pictured(docOf(own), null, docOf(note, pen)))).toEqual(["mine", "note", "pen"]);
    expect(ids(pictured(docOf(note), docOf(theirs), null))).toEqual(["below", "note"]);
    expect(ids(pictured(docOf(mine), null, null))).toEqual(["mine"]);
    expect(ids(pictured(docOf(mine), null, docOf(mine, note)))).toEqual(["mine", "note"]);
  });

  it("has no student's work and no marks on a blank worksheet", () => {
    expect(ids(pictured(docOf(own, pen), docOf(below), docOf(note), { withoutStudents: true }))).toEqual([
      "below",
      "pen",
    ]);
  });
});

describe("an overlay on the board", () => {
  it("is drawn above the board's objects, with no name, Tab stop or pointer", async () => {
    const props: CanvasViewProps = {
      document: docOf(mine),
      overlay: docOf(note, pen),
      selection: [],
      theme: "light",
      reducedMotion: false,
      onChanges: vi.fn(),
      onSelectionChange: vi.fn(),
      onToolChange: vi.fn(),
      onZoomChange: vi.fn(),
      onUnsupported: vi.fn(),
    };
    const { container } = render(<SvgCanvas {...props} />);
    const drawn = [...container.querySelectorAll(".mc-objects > [data-object-id]")];
    expect(drawn.map((el) => el.getAttribute("data-object-id"))).toEqual(["mine", "note", "pen"]);
    for (const el of drawn.slice(1)) {
      expect(el).toHaveAttribute("aria-hidden", "true");
      expect(el).toHaveClass("mc-inert");
      expect(el).not.toHaveAttribute("tabindex");
      expect(el.querySelector("[tabindex]")).toBeNull();
    }
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("what is drawn with the board, by page", () => {
  const pages = {
    pages: [
      { id: DEFAULT_PAGE_ID, name: "" },
      { id: "p2", name: "" },
    ],
  };

  it("is only what is on the page shown, and nothing when that is nothing", () => {
    const marks = docOf(note, { ...pen, page: "p2" });
    expect(referenceOn(marks, pages, DEFAULT_PAGE_ID)!.order).toEqual(["note"]);
    expect(referenceOn(marks, pages, "p2")!.order).toEqual(["pen"]);
    expect(referenceOn(docOf(note), pages, "p2")).toBeNull();
  });

  it("says the marks in words", () => {
    expect(marksSpeech(docOf(pen, note))).toBe("Your teacher's marks: a pen mark, a note: 'Check line 2'");
  });
});
