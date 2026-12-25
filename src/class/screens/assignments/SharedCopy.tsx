/** /class/copy: where a share link leads. Signed in by now; "Make my copy" copies the assignment and opens it. */
import { useEffect, useState } from "react";
import type { MeBody } from "../../../../shared/auth";
import { Button } from "../../../ui/base";
import { api } from "../../logic/endpoints";
import { failureOf } from "../../logic/api";
import { navigate } from "../../logic/router";
import { forgetShareLink, sharedToken, takeShareLink } from "../../logic/shareLink";
import { useAction } from "../hooks";
import { Go, Problem, Screen, Select, STACK, WRAP } from "../ui";

export function SharedCopy({ me }: { me: MeBody }) {
  const [token, setToken] = useState(sharedToken);
  const [place, setPlace] = useState(me.organizations[0]?.id ?? "");
  const [dead, setDead] = useState(false);
  const action = useAction();
  const { clear } = action;
  // Another link pasted into this tab.
  useEffect(() => {
    const again = () => {
      takeShareLink();
      setToken(sharedToken());
      setDead(false);
      clear();
    };
    window.addEventListener("hashchange", again);
    return () => window.removeEventListener("hashchange", again);
  }, [clear]);

  const make = () =>
    void action.run(async () => {
      try {
        const { id } = await api.copyShared(me.user.id, token!, place);
        forgetShareLink();
        navigate({ name: "assignment", assignmentId: id });
      } catch (caught) {
        if (failureOf(caught) !== "not_found") throw caught;
        forgetShareLink();
        setDead(true);
      }
    });

  const usable = token !== null && token !== "unreadable" && !dead;
  return (
    <Screen heading="Copy a shared assignment">
      <div className={`${STACK} ${WRAP}`}>
        {dead ? (
          <p role="alert" className="m-0 rounded-(--mc-radius) bg-warn-bg p-3">
            This link doesn't work. Its owner may have stopped sharing it. Ask them for a new one.
          </p>
        ) : token === "unreadable" ? (
          <p role="alert" className="m-0 rounded-(--mc-radius) bg-warn-bg p-3">
            That link isn't complete. Copy the whole link and open it again.
          </p>
        ) : token === null ? (
          <p className="m-0">Open the share link you were sent to get your copy.</p>
        ) : null}
        {usable ? (
          <>
            <p className="m-0">
              You get your own copy of the questions, answers and board. Changing it doesn't change theirs.
            </p>
            {me.organizations.length > 1 ? (
              <Select
                label="Where it belongs"
                value={place}
                onChange={setPlace}
                options={me.organizations.map((o) => ({ value: o.id, label: o.name }))}
              />
            ) : null}
            <Button variant="primary" aria-disabled={action.busy} onClick={make}>
              Make my copy
            </Button>
            {action.busy ? <p role="status">Making your copy…</p> : null}
          </>
        ) : null}
        <Problem failure={action.failure} />
        <Go to={{ name: "assignments" }}>All assignments</Go>
      </div>
    </Screen>
  );
}
