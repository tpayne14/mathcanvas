import "@testing-library/jest-dom/vitest";
import "fake-indexeddb/auto";
import { cleanup } from "@testing-library/react";
import fc from "fast-check";
import { afterEach } from "vitest";

// Property tests run the same cases every time, so a rare slow or stuck case can't stall CI at random (as one
// did on main on 30 November 2026, the same code having passed twice on redesign). A test that gives its own
// seed keeps it. One that still takes over 30 seconds fails, saying so, instead of running on.
fc.configureGlobal({ seed: 20261130, interruptAfterTimeLimit: 30_000, markInterruptAsFailure: true });

afterEach(() => cleanup());

// jsdom has no layout engine and only partial <dialog> support.
if (typeof HTMLDialogElement !== "undefined" && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
}
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}
if (!window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}
