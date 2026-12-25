/**
 * What needs the teacher in an assignment, wherever they are working on it: the same thing changed in two places, a
 * question with no box on the board, and a box with no question. Nothing here is settled without being asked.
 */
import { useStore } from "zustand";
import { announce } from "../../../a11y/announcer";
import { Button } from "../../../ui/base";
import type { Clash } from "../../logic/assignments/content";
import type { OpenAssignment } from "../../logic/assignments/open";
import { Words } from "../questions/parts";
import { MakeBody } from "../questions/MakeBody";
import { WRAP } from "../ui";
import { useAssignmentState } from "./useAssignment";
import { clashName } from "./words";

const BOX =
  "flex flex-col items-start gap-(--mc-size-gap) rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-line p-3";
const ROW = "flex flex-wrap gap-(--mc-size-gap)";

function Version({
  heading,
  open,
  clash,
  other,
}: {
  heading: string;
  open: OpenAssignment;
  clash: Clash;
  other: boolean;
}) {
  const { saved } = useAssignmentState(open);
  const mine = saved.mine;
  let shown = null;
  if (clash.kind === "title") shown = <p className="m-0">{other ? clash.other : mine.title}</p>;
  else if (clash.kind === "setting")
    shown = <p className="m-0">{JSON.stringify(other ? clash.other : mine.settings[clash.field])}</p>;
  else {
    const pair = other ? clash.other : mine.items[clash.id];
    shown = pair ? (
      <>
        <p className="m-0 font-bold">
          <Words text={pair.question.prompt} />
        </p>
        <MakeBody question={pair.question} answerKey={pair.key} />
      </>
    ) : (
      <p className="m-0">Deleted.</p>
    );
  }
  return (
    <div className={`${BOX} ${WRAP}`}>
      <h4 className="m-0 text-(length:--mc-text-base)">{heading}</h4>
      {shown}
    </div>
  );
}

export function Problems({ open }: { open: OpenAssignment }) {
  const { saved } = useAssignmentState(open);
  // Looked at again when the board changes.
  useStore(open.board.workspace.store, (s) => s.doc);
  const questions = useStore(open.set, (s) => s.questions);
  const { unplaced, empty } = open.audit();
  const clash = saved.clashes[0];
  const settle = (choice: "keep" | "other" | "both", said: string) => {
    open.settle(choice);
    announce(said);
  };
  return (
    <div className="flex flex-col gap-4">
      {clash ? (
        <section aria-label="Changed in two places" className={BOX}>
          <h3 className="m-0 text-(length:--mc-text-base)">{clashName(clash)} was changed in two places</h3>
          <Version heading="This one" open={open} clash={clash} other={false} />
          <Version heading="The other one" open={open} clash={clash} other />
          <div className={ROW}>
            <Button onClick={() => settle("keep", "Kept this one")}>Keep this one</Button>
            <Button onClick={() => settle("other", "Using the other one")}>Use the other one</Button>
            {clash.kind === "question" ? (
              <Button variant="primary" onClick={() => settle("both", "Both kept, as two questions")}>
                Keep both
              </Button>
            ) : null}
          </div>
          {saved.clashes.length > 1 ? (
            <p className="m-0">{saved.clashes.length - 1} more to choose after this.</p>
          ) : null}
        </section>
      ) : null}
      {unplaced.length ? (
        <section aria-label="Not on the board" className={BOX}>
          <h3 className="m-0 text-(length:--mc-text-base)">Not on the board</h3>
          <p className="m-0">These questions have no box, so students wouldn't see them.</p>
          {unplaced.map((id) => (
            <div key={id} className={`${ROW} w-full items-center`}>
              <span className={WRAP}>
                <Words text={questions[id]?.prompt ?? ""} />
              </span>
              <Button aria-label={`Put on the board: ${questions[id]?.prompt ?? ""}`} onClick={() => open.place(id)}>
                Put on the board
              </Button>
              <Button
                variant="danger"
                aria-label={`Delete the question: ${questions[id]?.prompt ?? ""}`}
                onClick={() => open.set.getState().drop(id)}
              >
                Delete the question
              </Button>
            </div>
          ))}
        </section>
      ) : null}
      {empty.length ? (
        <section aria-label="Empty boxes" className={BOX}>
          <h3 className="m-0 text-(length:--mc-text-base)">Boxes with no question</h3>
          <p className="m-0">Their question hasn't arrived on this device, or was deleted.</p>
          {empty.map((box) => (
            <Button
              key={box.id}
              aria-label={`Remove the box ${box.label}`}
              onClick={() => open.board.workspace.actions.remove([box.id])}
            >
              Remove {box.label || "the box"}
            </Button>
          ))}
        </section>
      ) : null}
    </div>
  );
}
