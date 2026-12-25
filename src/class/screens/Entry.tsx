/** What someone sees before they are in: no server here, no internet, and signing in. */
import { useState } from "react";
import type { SignInRefusal } from "../../../shared/auth";
import { Button } from "../../ui/base";
import { loadSession, signInAddress, type Session } from "../logic/session";
import { Problem, Screen, STACK, CHECK, CHECKBOX, PRIMARY_LINK, LINK } from "./ui";
import { REFUSALS } from "./words";

export function Unavailable() {
  return (
    <Screen heading="Classes aren't available here yet">
      <p>This copy of MathCanvas has no classes switched on. The board works as it always has.</p>
      <p>
        <a href="/" className={LINK}>
          Back to the board
        </a>
      </p>
    </Screen>
  );
}

export function Failed({ session }: { session: Extract<Session, { status: "failed" }> }) {
  return (
    <Screen heading="Classes couldn't be opened">
      <Problem failure={session.failure} />
      <Button onClick={() => void loadSession()}>Try again</Button>
    </Screen>
  );
}

export function SignIn({
  session,
  refusal,
  returnTo,
}: {
  session: Extract<Session, { status: "signed-out" }>;
  refusal: SignInRefusal | null;
  /** Where to come back to. */
  returnTo?: Parameters<typeof signInAddress>[2];
}) {
  const [shared, setShared] = useState(false);
  return (
    <Screen
      heading="Sign in to MathCanvas classes"
      notice={session.ended ? "You've been signed out. Sign in again to carry on." : ""}
    >
      {refusal ? (
        <p role="alert" className="rounded-(--mc-radius) bg-warn-bg p-3">
          {REFUSALS[refusal]}
        </p>
      ) : null}
      <p>For teachers. You need an invitation to make an account.</p>
      {returnTo === "/class/copy" ? <p>Sign in to get your copy of the shared assignment.</p> : null}
      <div className={STACK}>
        <label className={CHECK}>
          <input type="checkbox" className={CHECKBOX} checked={shared} onChange={(e) => setShared(e.target.checked)} />
          <span>This is a shared computer (stay signed in for 8 hours only)</span>
        </label>
        {session.providers.length ? (
          session.providers.map((p) => (
            <a key={p.id} className={PRIMARY_LINK} href={signInAddress(p.id, shared, returnTo)}>
              Sign in with {p.name}
            </a>
          ))
        ) : (
          <p>Signing in isn't set up on this site yet.</p>
        )}
        <p className="m-0">
          Students join here:{" "}
          <a href="/join" className={LINK}>
            Join your class
          </a>
        </p>
        <a href="/" className={LINK}>
          Back to the board
        </a>
      </div>
    </Screen>
  );
}
