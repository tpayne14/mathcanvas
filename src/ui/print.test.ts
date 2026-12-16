import { describe, expect, it, vi } from "vitest";
import {
  NAME_LINE,
  PRINT_ROOT_ID,
  buildPrintRoot,
  clearPrintRoot,
  footerText,
  isPreparingPrint,
  pagesToPrint,
  picturesReady,
  printBoard,
  printFit,
  type PrintHost,
} from "./print";
import type { Page } from "../doc/types";

const pages: Page[] = [
  { id: "a", name: "Warm-up" },
  { id: "b", name: "" },
  { id: "c", name: "Exit ticket" },
];

describe("what is printed", () => {
  it("is every page, or the one being looked at", () => {
    expect(pagesToPrint(pages, "b", "all")).toEqual(["a", "b", "c"]);
    expect(pagesToPrint(pages, "b", "this")).toEqual(["b"]);
    expect(pagesToPrint(pages, "gone", "this")).toEqual([]);
  });
  it("fits a picture to the printable area, never enlarging it", () => {
    expect(printFit(1400, 940, { width: 700, height: 940 })).toEqual({ width: 700, height: 470 });
    expect(printFit(300, 200, { width: 700, height: 940 })).toEqual({ width: 300, height: 200 });
    expect(printFit(500, 2000, { width: 700, height: 940 })).toEqual({ width: 235, height: 940 });
  });
  it("tells each page's name and place in its footer", () => {
    expect(footerText("Warm-up", 0, 3)).toBe("Warm-up, page 1 of 3");
  });
});

describe("the print view", () => {
  it("has a section for each page with its picture, a description and its footer, and replaces an older one", () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>';
    buildPrintRoot([{ name: "Page 1", svg: null, width: 0, height: 0 }]);
    const root = buildPrintRoot([
      { name: "Warm-up", svg, width: 10, height: 10 },
      { name: "Page 2", svg: null, width: 0, height: 0 },
    ]);
    expect(document.querySelectorAll(`#${PRINT_ROOT_ID}`)).toHaveLength(1);
    const sections = root.querySelectorAll("section.print-page");
    expect(sections).toHaveLength(2);
    const img = sections[0]!.querySelector("img")!;
    expect(img.alt).toBe("Warm-up: a picture of the page");
    expect(img.src.startsWith("data:image/svg+xml")).toBe(true);
    expect(sections[0]!.querySelector(".print-footer")!.textContent).toBe("Warm-up, page 1 of 2");
    expect(sections[1]!.textContent).toContain("Nothing on this page.");
    clearPrintRoot();
    expect(document.getElementById(PRINT_ROOT_ID)).toBeNull();
  });
});

describe("the print view of a worksheet", () => {
  it("has a name and date line at the top of each page, and an ordinary print has none", () => {
    const pages = [
      { name: "A", svg: null, width: 0, height: 0 },
      { name: "B", svg: null, width: 0, height: 0 },
    ];
    const plain = buildPrintRoot(pages);
    expect(plain.querySelectorAll(".print-name-line")).toHaveLength(0);
    const sheet = buildPrintRoot(pages, { worksheet: true });
    const lines = sheet.querySelectorAll(".print-name-line");
    expect(lines).toHaveLength(2);
    expect(lines[0]!.textContent).toBe(NAME_LINE);
    expect(sheet.querySelector("section")!.firstElementChild).toBe(lines[0]);
    clearPrintRoot();
  });
  it("asks the board for the page without students' work, and says it is a worksheet", async () => {
    const asked: boolean[] = [];
    const h: PrintHost = {
      pages: () => [{ id: "a", name: "" }],
      current: () => "a",
      show: async () => {},
      picture: async (worksheet) => {
        asked.push(worksheet);
        return null;
      },
      say: vi.fn(),
      print: vi.fn(),
    };
    await printBoard(h, "this", { worksheet: true });
    expect(asked).toEqual([true]);
    expect(h.say).toHaveBeenCalledWith("Preparing the worksheet to print");
    window.dispatchEvent(new Event("afterprint"));
  });
});

describe("printing the board", () => {
  /** jsdom has no `decode`; this gives images one for a test (undefined takes it away again). */
  const stubDecode = (decode: (() => Promise<void>) | undefined) =>
    Object.defineProperty(HTMLImageElement.prototype, "decode", { value: decode, configurable: true, writable: true });
  const host = (scope: { current: string }) => {
    const visited: string[] = [];
    const h: PrintHost = {
      pages: () => pages,
      current: () => scope.current,
      show: async (id) => {
        expect(isPreparingPrint()).toBe(true);
        scope.current = id;
        visited.push(id);
      },
      picture: async () => ({ svg: "<svg xmlns='http://www.w3.org/2000/svg'/>", width: 10, height: 10 }),
      say: vi.fn(),
      print: vi.fn(),
    };
    return { h, visited };
  };
  it("goes to each page in turn, comes back to where it was, builds the view and opens the print dialog", async () => {
    const at = { current: "b" };
    const { h, visited } = host(at);
    expect(await printBoard(h, "all")).toBe(true);
    expect(visited).toEqual(["a", "b", "c", "b"]);
    expect(at.current).toBe("b");
    expect(isPreparingPrint()).toBe(false);
    expect(h.say).toHaveBeenCalledWith("Preparing 3 pages to print");
    expect(h.print).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll(`#${PRINT_ROOT_ID} section`)).toHaveLength(3);
    expect(document.querySelector(`#${PRINT_ROOT_ID} .print-footer`)!.textContent).toBe("Warm-up, page 1 of 3");
    window.dispatchEvent(new Event("afterprint"));
    expect(document.getElementById(PRINT_ROOT_ID)).toBeNull();
  });
  it("prints just this page without going anywhere, and says so when there is nothing to print", async () => {
    const at = { current: "c" };
    const { h, visited } = host(at);
    expect(await printBoard(h, "this")).toBe(true);
    expect(visited).toEqual([]);
    expect(h.say).toHaveBeenCalledWith("Preparing the page to print");
    window.dispatchEvent(new Event("afterprint"));
    const none = host({ current: "zzz" });
    expect(await printBoard(none.h, "this")).toBe(false);
    expect(none.h.print).not.toHaveBeenCalled();
  });

  it("opens the print dialog only once every page's picture is decoded (owner list item 51)", async () => {
    const order: string[] = [];
    stubDecode(() => new Promise<void>((r) => setTimeout(() => (order.push("decoded"), r()), 20)));
    const { h } = host({ current: "a" });
    h.print = vi.fn(() => void order.push("print"));
    await printBoard(h, "all");
    stubDecode(undefined);
    expect(order).toEqual(["decoded", "decoded", "decoded", "print"]);
    window.dispatchEvent(new Event("afterprint"));
  });
  it("doesn't wait forever for a picture that can't be read", async () => {
    const root = document.createElement("div");
    root.append(document.createElement("img"));
    stubDecode(() => new Promise(() => {}));
    await picturesReady(root, 20);
    stubDecode(undefined);
  });
});
