import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { UpdateNotice } from "./UpdateNotice";
import { useUpdate } from "./update";
import { UPDATE_WORDS } from "./words";

beforeEach(() => useUpdate.setState({ waiting: null, otherTabs: false, dismissed: false }));

describe("the new-version notice", () => {
  const waiting = { postMessage: () => {} } as unknown as ServiceWorker;

  it("is a polite live region, empty until there is a new version, and takes no focus", () => {
    render(<UpdateNotice />);
    const region = screen.getByRole("status");
    expect(region).toBeEmptyDOMElement();
    act(() => useUpdate.setState({ waiting }));
    expect(region).toHaveTextContent(UPDATE_WORDS.ready);
    expect(screen.getByRole("button", { name: UPDATE_WORDS.reload })).toBeVisible();
    expect(document.body).toHaveFocus();
  });

  it("can be put away, and says to close other tabs when they are in the way", () => {
    render(<UpdateNotice />);
    act(() => useUpdate.setState({ waiting, otherTabs: true }));
    expect(screen.getByRole("status")).toHaveTextContent(UPDATE_WORDS.otherTabs);
    act(() => screen.getByRole("button", { name: UPDATE_WORDS.later }).click());
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});
