/** Who is using the class area: found out once on arrival, and again whenever the server says the session is over. */
import { create } from "zustand";
import type { MeBody, ProvidersBody, RETURN_PATHS } from "../../../shared/auth";
import { ApiFailure, failureOf, onLicenseEnded, onSignedOut, type Failure } from "./api";
import { clearSaved } from "./assignments/record";
import { forgetMe, rememberedMe, rememberMe } from "./boards/identity";
import { clearCopies } from "./boards/library";
import { api } from "./endpoints";
import { mayLeave, stayed, unsaved, whenNothingUnsaved } from "./leave";
import { forgetShareLink } from "./shareLink";

export type Session =
  | { status: "loading" }
  /** There is no server at this address: classes aren't switched on here. */
  | { status: "unavailable" }
  /** `ended`: they were signed in a moment ago (the session ran out, or they were signed out elsewhere). */
  | { status: "signed-out"; providers: ProvidersBody["providers"]; ended: boolean }
  /** `offline`: the server couldn't be asked, and this is who was last signed in here. */
  | { status: "signed-in"; me: MeBody; offline?: true }
  | { status: "failed"; failure: Failure };

/** `testSite`: this is the preview, for made-up students only, and says so. */
export const useSession = create<{ session: Session; testSite: boolean }>(() => ({
  session: { status: "loading" },
  testSite: false,
}));

export const noteSite = (site: ProvidersBody) => useSession.setState({ testSite: !!site.testSite });

const set = (session: Session) => useSession.setState({ session });

/** What the startup check says about a failure: "no such thing" from the first question means no server. */
export function startFailure(failure: Failure): Session {
  return failure === "unavailable" || failure === "not_found"
    ? { status: "unavailable" }
    : { status: "failed", failure };
}

/** Without internet, whoever was last signed in here still has their boards on this device. */
function withoutServer(failure: Failure): Session {
  const me = failure === "offline" ? rememberedMe() : null;
  return me ? { status: "signed-in", me, offline: true } : startFailure(failure);
}

export async function loadSession(): Promise<void> {
  set({ status: "loading" });
  let providers: ProvidersBody["providers"];
  try {
    const site = await api.providers();
    noteSite(site);
    providers = site.providers;
  } catch (caught) {
    set(withoutServer(failureOf(caught)));
    return;
  }
  try {
    const me = await api.me();
    rememberMe(me);
    set({ status: "signed-in", me });
  } catch (caught) {
    const failure = failureOf(caught);
    // A student's session is answered here as "no such thing": to the teachers' pages they are not signed in.
    if (failure === "signed_out" || (caught instanceof ApiFailure && failure === "not_found")) {
      forgetMe();
      set({ status: "signed-out", providers, ended: false });
    } else set(withoutServer(failure));
  }
}

let held = false;

async function sessionEnded() {
  if (useSession.getState().session.status !== "signed-in") return;
  // The sign-in page would take away something unsaved. Once nothing would be lost it is asked again who they are:
  // they may have signed in again by then.
  if (unsaved()) {
    if (held) return;
    held = true;
    whenNothingUnsaved(() => {
      held = false;
      void api.me().catch(() => {});
    });
    return;
  }
  forgetMe();
  try {
    set({ status: "signed-out", providers: (await api.providers()).providers, ended: true });
  } catch (caught) {
    set(startFailure(failureOf(caught)));
  }
}
onSignedOut(() => void sessionEnded());

/** Asks who they are again, leaving the screens up: what `me` says about licenses or classes may have changed. */
export async function refreshMe(): Promise<void> {
  if (useSession.getState().session.status !== "signed-in") return;
  try {
    const me = await api.me();
    rememberMe(me);
    if (useSession.getState().session.status === "signed-in") set({ status: "signed-in", me });
  } catch (caught) {
    console.warn(caught);
  }
}
onLicenseEnded(() => void refreshMe());

/** Signs out, here or everywhere. */
export async function signOut(everywhere: boolean): Promise<void> {
  if (!(await mayLeave())) return;
  const { session } = useSession.getState();
  try {
    await (everywhere ? api.signOutEverywhere() : api.signOut());
  } catch (caught) {
    stayed();
    throw caught;
  }
  await leaveDevice(session);
}

/** What this device keeps of a sign-in that is over, and the signed-out page. */
async function leaveDevice(session: Session): Promise<void> {
  forgetMe();
  forgetShareLink();
  // Copies of boards and assignments that are all online go with the sign-in; anything not sent yet stays.
  if (session.status === "signed-in") {
    clearSaved(session.me.user.id);
    await clearCopies(session.me.user.id).catch((e: unknown) => console.warn(e));
  }
  const { providers } = await api.providers();
  set({ status: "signed-out", providers, ended: false });
}

/**
 * Deletes the account. Refused (an ApiFailure: `last_teacher` or `last_admin`) while a class would be left without a
 * teacher or a school without an admin; then nothing has changed, here or there.
 */
export async function deleteAccount(): Promise<void> {
  if (!(await mayLeave())) return;
  const { session } = useSession.getState();
  try {
    await api.deleteAccount();
  } catch (caught) {
    stayed();
    throw caught;
  }
  await leaveDevice(session);
}

/** Where signing in starts: an address to go to, not one to fetch. */
export function signInAddress(
  provider: string,
  sharedDevice: boolean,
  returnTo: (typeof RETURN_PATHS)[number] = "/class",
): string {
  const query = new URLSearchParams({ provider, return: returnTo, ...(sharedDevice && { shared: "1" }) });
  return `/api/auth/start?${query}`;
}
