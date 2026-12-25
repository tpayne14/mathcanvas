/** "Start from a ready-made set": the drafts, each to add to one's own assignments. */
import { useState } from "react";
import type { MeBody } from "../../../../shared/auth";
import { Button, Dialog } from "../../../ui/base";
import { addReadyMade } from "../../logic/assignments/addReadyMade";
import { ALGEBRA_SET } from "../../logic/assignments/algebraSet";
import { useAction } from "../hooks";
import { LIST, Problem, ROW, Select, WRAP } from "../ui";

export function ReadyMade({ me, onAdded, onClose }: { me: MeBody; onAdded(title: string): void; onClose(): void }) {
  const [place, setPlace] = useState(me.organizations[0]?.id ?? "");
  const action = useAction();
  return (
    <Dialog open title="Start from a ready-made set" onClose={onClose}>
      <div className={`flex flex-col gap-(--mc-size-gap) ${WRAP}`}>
        <p className="m-0">
          Algebra 1. These are drafts: check every question and answer before you use one with students.
        </p>
        {me.organizations.length > 1 ? (
          <Select
            label="Where it belongs"
            value={place}
            onChange={setPlace}
            options={me.organizations.map((o) => ({ value: o.id, label: o.name }))}
          />
        ) : null}
        <Problem failure={action.failure} />
        <ul className={LIST} aria-label="Ready-made assignments">
          {ALGEBRA_SET.map((ready) => (
            <li key={ready.id} className={ROW}>
              <span className={WRAP}>
                {ready.title} <span className="text-muted">({ready.questions.length} questions)</span>
              </span>
              <Button
                aria-disabled={action.busy}
                onClick={() =>
                  void action.run(async () => {
                    await addReadyMade(me.user.id, place, ready);
                    onAdded(ready.title);
                  })
                }
              >
                Add to my assignments<span className="sr-only"> for {ready.title}</span>
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}
