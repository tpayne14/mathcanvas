import { describe, expect, it } from "vitest";
import { createActions } from "./actions";
import { describe as describeObject } from "./describe";
import { createEquation, createShape, createText } from "./factories";
import { canLink, linkInText, linkName, linkOf, webLink } from "./links";
import { createWorkspaceStore } from "./store";
import { validateDocument } from "./validate";

describe("webLink", () => {
  it("makes a full web address of one typed the short way", () => {
    expect(webLink("example.com")).toBe("https://example.com/");
    expect(webLink(" www.desmos.com/calculator ")).toBe("https://www.desmos.com/calculator");
    expect(webLink("http://example.org/a?b=1#c")).toBe("http://example.org/a?b=1#c");
    expect(webLink("example.com:8080/board")).toBe("https://example.com:8080/board");
    expect(webLink("mailto:teacher@school.org")).toBe("mailto:teacher@school.org");
  });

  it("turns away anything that isn't a web or email address", () => {
    for (const typed of [
      "",
      "   ",
      "hello",
      "two words.com",
      "javascript:alert(1)",
      "JavaScript:alert(1)",
      "data:text/html,<b>hi</b>",
      "file:///etc/passwd",
      "mailto:nobody",
      "https://",
    ]) {
      expect(webLink(typed), typed).toBeNull();
    }
  });
});

describe("links in text", () => {
  it("finds the first web address written in text, without the full stop after it", () => {
    expect(linkInText("See www.desmos.com for graphs.")).toBe("https://www.desmos.com/");
    expect(linkInText("Notes: https://example.com/page). Then https://other.org")).toBe("https://example.com/page");
    expect(linkInText("No address here, just example dot com")).toBeNull();
  });

  it("is an object's link unless it was given one of its own; equations never have one", () => {
    const text = createText({ text: "Go to www.desmos.com", position: { x: 0, y: 0 } });
    expect(linkOf(text)).toBe("https://www.desmos.com/");
    expect(linkOf({ ...text, link: "https://example.com/" })).toBe("https://example.com/");
    const shape = createShape({ kind: "rectangle", position: { x: 0, y: 0 } });
    expect(linkOf(shape)).toBeNull();
    const equation = { ...createEquation({ latex: "y=x", position: { x: 0, y: 0 } }), link: "https://example.com/" };
    expect(canLink(equation)).toBe(false);
    expect(linkOf(equation)).toBeNull();
  });

  it("names a link briefly, as it's shown and said", () => {
    expect(linkName("https://www.desmos.com/")).toBe("desmos.com");
    expect(linkName("https://example.com/math/graphs?x=1")).toBe("example.com/math/graphs?x=1");
    expect(linkName("mailto:teacher@school.org")).toBe("teacher@school.org");
    expect(linkName(`https://example.com/${"a".repeat(80)}`)).toHaveLength(46);
  });
});

describe("setLink", () => {
  it("links an object, says so, and undoes as one step", () => {
    const store = createWorkspaceStore();
    const actions = createActions(store);
    const shape = actions.addShape({ kind: "rectangle", position: { x: 0, y: 0 } });
    expect(actions.setLink([shape.id], "example.com/math")).toBe(true);
    const linked = store.getState().doc.objects[shape.id]!;
    expect(linked.link).toBe("https://example.com/math");
    expect(store.getState().lastEvent?.label).toBe("Linked Rectangle 1 to example.com/math");
    expect(describeObject(linked)).toMatch(/\. Links to example\.com\/math$/);

    // Not a web address: nothing changes.
    expect(actions.setLink([shape.id], "javascript:alert(1)")).toBe(false);
    expect(store.getState().doc.objects[shape.id]!.link).toBe("https://example.com/math");

    expect(actions.setLink([shape.id], null)).toBe(true);
    expect(store.getState().doc.objects[shape.id]!.link).toBeUndefined();
    expect(store.getState().lastEvent?.label).toBe("Removed the link from Rectangle 1");
    actions.undo();
    expect(store.getState().doc.objects[shape.id]!.link).toBe("https://example.com/math");
    actions.undo();
    expect(store.getState().doc.objects[shape.id]!.link).toBeUndefined();
  });

  it("leaves equations and graphs alone", () => {
    const store = createWorkspaceStore();
    const actions = createActions(store);
    const equation = actions.addEquation({ latex: "y=x", position: { x: 0, y: 0 } });
    expect(actions.setLink([equation.id], "example.com")).toBe(false);
  });
});

describe("links in a saved board", () => {
  const board = (link: unknown, type = "text") => ({
    schemaVersion: 1,
    order: ["a"],
    objects: {
      a: {
        id: "a",
        type,
        position: { x: 0, y: 0 },
        style: { stroke: "#1e1e1e", fill: null, strokeWidth: 2 },
        text: "hi",
        latex: "y=x",
        link,
      },
    },
  });

  it("keeps a web address, and quietly drops any other kind of link", () => {
    expect(validateDocument(board("https://example.com/")).objects.a!.link).toBe("https://example.com/");
    expect(validateDocument(board("javascript:alert(1)")).objects.a!.link).toBeUndefined();
    expect(validateDocument(board("https://example.com/", "equation")).objects.a!.link).toBeUndefined();
  });
});
