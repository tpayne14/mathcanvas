import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./endpoints";
import { hold } from "./leave";
import { useSession } from "./session";

/** A server whose sign-in has ended, or is there again. */
function server() {
  const state = { signedIn: false, asked: [] as string[] };
  vi.stubGlobal("fetch", async (address: string) => {
    state.asked.push(address);
    const json = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    if (address === "/api/auth/providers") return json(200, { providers: [] });
    return state.signedIn ? json(200, {}) : json(401, { error: { code: "signed_out", message: "Signed out" } });
  });
  return state;
}

const signedIn = () =>
  useSession.setState({
    session: { status: "signed-in", me: { user: { id: "u" } } } as never,
  });

afterEach(() => vi.unstubAllGlobals());

describe("a sign-in that ended", () => {
  it("doesn't take away a screen with something unsaved until nothing would be lost", async () => {
    const s = server();
    signedIn();
    let what: object | null = {};
    let changed = () => {};
    const release = hold({
      what: () => what,
      save: async () => {},
      why: () => "",
      subscribe: (listener) => ((changed = listener), () => {}),
    });
    await api.me().catch(() => {});
    await api.me().catch(() => {});
    expect(useSession.getState().session.status).toBe("signed-in");

    what = null;
    changed();
    await vi.waitFor(() => expect(useSession.getState().session).toMatchObject({ status: "signed-out", ended: true }));
    // Asked once more who they are, however often it was heard while it waited.
    expect(s.asked.filter((a) => a === "/api/auth/me")).toHaveLength(3);
    release();
  });

  it("stays signed in if they have signed in again by then", async () => {
    const s = server();
    signedIn();
    let what: object | null = {};
    let changed = () => {};
    const release = hold({
      what: () => what,
      save: async () => {},
      why: () => "",
      subscribe: (listener) => ((changed = listener), () => {}),
    });
    await api.me().catch(() => {});
    s.signedIn = true;
    what = null;
    changed();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(useSession.getState().session.status).toBe("signed-in");
    release();
  });

  it("shows the sign-in page at once with nothing to lose", async () => {
    server();
    signedIn();
    await api.me().catch(() => {});
    await vi.waitFor(() => expect(useSession.getState().session.status).toBe("signed-out"));
  });
});
