/** One student's ways to join: their two cards and their personal code, as equal choices. */
import { useState, type RefObject } from "react";
import type { CardKind } from "../../../shared/join";
import { Button, Dialog } from "../../ui/base";
import { api } from "../logic/endpoints";
import { inHalves, makeCard, type PrintedCard } from "../logic/joining";
import { useAction } from "./hooks";
import { useReadOnly } from "./keeping/useReadOnly";
import { Problem, STACK, WRAP } from "./ui";

const CARD_KINDS: readonly { kind: CardKind; words: string; about: string }[] = [
  { kind: "own", words: "Card for their own device", about: "A printed card that works once." },
  { kind: "shared", words: "Card for shared computers", about: "A printed card they use every time." },
];

export function JoinWays({
  classId,
  student,
  returnFocus,
  onClose,
  onCard,
}: {
  classId: string;
  student: { id: string; name: string };
  returnFocus: RefObject<HTMLElement | null>;
  onClose(): void;
  onCard(card: PrintedCard): void;
}) {
  const [code, setCode] = useState("");
  const [said, setSaid] = useState("");
  const action = useAction();
  const { off } = useReadOnly();
  const act = (words: string, what: () => Promise<unknown>) => {
    setSaid("");
    void action.run(async () => {
      await what();
      setSaid(words);
    });
  };

  return (
    <Dialog open title="Ways to join" returnFocus={returnFocus} onClose={onClose}>
      <div className={STACK}>
        <p className={`m-0 font-bold ${WRAP}`}>{student.name}</p>
        <p className="m-0">All three work the same. Making a new one stops the old one of that kind.</p>
        {CARD_KINDS.map(({ kind, words, about }) => (
          <section key={kind} aria-label={words} className={STACK}>
            <h3 className="m-0 text-(length:--mc-text-base)">{words}</h3>
            <p className="m-0 text-muted">{about}</p>
            <p className="m-0 flex flex-wrap gap-(--mc-size-gap)">
              <Button
                aria-label={`Make and show a ${kind === "own" ? "card for their own device" : "shared card"}`}
                aria-disabled={action.busy}
                onClick={() => void action.run(async () => onCard(await makeCard(classId, student, kind)))}
                {...off}
              >
                Make and show
              </Button>
              <Button
                aria-label={`Cancel the ${kind === "own" ? "card for their own device" : "shared card"}`}
                aria-disabled={action.busy}
                onClick={() => act("That card no longer works.", () => api.cancelCard(classId, student.id, kind))}
              >
                Cancel
              </Button>
            </p>
          </section>
        ))}
        <section aria-label="Personal code" className={STACK}>
          <h3 className="m-0 text-(length:--mc-text-base)">Personal code</h3>
          <p className="m-0 text-muted">A short code of their own, which they type.</p>
          {code ? (
            <p className={`m-0 ${WRAP}`}>
              Their code is{" "}
              <b className="font-mono text-(length:--mc-text-xl)" data-testid="personal-code">
                {inHalves(code)}
              </b>
              . Note it down now: it can't be shown again.
            </p>
          ) : null}
          <p className="m-0 flex flex-wrap gap-(--mc-size-gap)">
            <Button
              aria-label="Make and show a personal code"
              aria-disabled={action.busy}
              onClick={() => void action.run(async () => setCode((await api.makeCode(classId, student.id)).code))}
              {...off}
            >
              Make and show
            </Button>
            <Button
              aria-label="Cancel the personal code"
              aria-disabled={action.busy}
              onClick={() =>
                act("That code no longer works.", async () => {
                  await api.cancelCode(classId, student.id);
                  setCode("");
                })
              }
            >
              Cancel
            </Button>
          </p>
        </section>
        <p role="status" className="m-0 font-bold">
          {said}
        </p>
        <Problem failure={action.failure} />
      </div>
    </Dialog>
  );
}
