/** Who is using the class area: found out once on arrival, and again whenever the server says the session is over. */
import { create } from "zustand";
import type { MeBody, ProvidersBody } from "../../../shared/auth";
import { ApiFailure, failureOf, onSignedOut, type Failure } from "./api";
import { api } from "./endpoints";

export type Session =
  | { status: "loading" }
  /** There is no server at this address: classes aren't switched on here. */
  | { status: "unavailable" }
  /** `ended`: they were signed in a moment ago (the session ran out, or they were signed out elsewhere). */
  | { status: "signed-out"; providers: ProvidersBody["providers"]; ended: boolean }
  | { status: "signed-in"; me: MeBody }
  | { status: "failed"; failure: Failure };

export const useSession = create<{ session: Session }>(() => ({ session: { status: "loading" } }));

const set = (session: Session) => useSession.setState({ session });

/** What the startup check says about a failure: "no such thing" from the first question means no server. */
export function startFailure(failure: Failure): Session {
  return failure === "unavailable" || failure === "not_found"
    ? { status: "unavailable" }
    : { status: "failed", failure };
}

export async function loadSession(): Promise<void> {
  set({ status: "loading" });
  let providers: ProvidersBody["providers"];
  try {
    providers = (await api.providers()).providers;
  } catch (caught) {
    set(startFailure(failureOf(caught)));
    return;
  }
  try {
    set({ status: "signed-in", me: await api.me() });
  } catch (caught) {
    const failure = failureOf(caught);
    // A student's session is answered here as "no such thing": to the teachers' pages they are not signed in.
    if (failure === "signed_out" || (caught instanceof ApiFailure && failure === "not_found")) {
      set({ status: "signed-out", providers, ended: false });
    } else set({ status: "failed", failure });
  }
}

async function sessionEnded() {
  if (useSession.getState().session.status !== "signed-in") return;
  try {
    set({ status: "signed-out", providers: (await api.providers()).providers, ended: true });
  } catch (caught) {
    set(startFailure(failureOf(caught)));
  }
}
onSignedOut(() => void sessionEnded());

/** Signs out, here or everywhere. */
export async function signOut(everywhere: boolean): Promise<void> {
  await (everywhere ? api.signOutEverywhere() : api.signOut());
  const { providers } = await api.providers();
  set({ status: "signed-out", providers, ended: false });
}

/** Where signing in starts: an address to go to, not one to fetch. */
export function signInAddress(provider: string, sharedDevice: boolean): string {
  const query = new URLSearchParams({ provider, return: "/class", ...(sharedDevice && { shared: "1" }) });
  return `/api/auth/start?${query}`;
}
