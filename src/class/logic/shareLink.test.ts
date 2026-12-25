// The share link: what goes after the #, taking it out of the address, and forgetting it once used.
import { beforeEach, describe, expect, it } from "vitest";
import { forgetShareLink, shareLink, sharedToken, takeShareLink } from "./shareLink";

const TOKEN = "a".repeat(40) + "B_-";

const at = (address: string) => window.history.replaceState(null, "", address);

beforeEach(() => {
  forgetShareLink();
  sessionStorage.clear();
  at("/class/copy");
});

describe("a share link", () => {
  it("has its token after the #", () => {
    expect(shareLink(TOKEN, "https://math.example")).toBe(`https://math.example/class/copy#${TOKEN}`);
  });

  it("is taken out of the address at once and kept in this tab only until forgotten", () => {
    at(`/class/copy#${TOKEN}`);
    takeShareLink();
    expect(window.location.href).not.toContain(TOKEN);
    expect(window.location.pathname).toBe("/class/copy");
    expect(sharedToken()).toBe(TOKEN);
    expect(Object.values({ ...sessionStorage })).toContain(TOKEN);
    expect(JSON.stringify({ ...localStorage })).not.toContain(TOKEN);
    // A second look, with nothing after the #, keeps it.
    takeShareLink();
    expect(sharedToken()).toBe(TOKEN);
    forgetShareLink();
    expect(sharedToken()).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  it("says so when what follows the # isn't a token, and drops the one before", () => {
    at(`/class/copy#${TOKEN}`);
    takeShareLink();
    at("/class/copy#short");
    takeShareLink();
    expect(window.location.hash).toBe("");
    expect(sharedToken()).toBe("unreadable");
    expect(sessionStorage.length).toBe(0);
  });
});
