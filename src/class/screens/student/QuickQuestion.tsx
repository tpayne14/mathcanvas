/**
 * The teacher's quick question, answered with the same controls as a class question of its kind. Nothing is checked
 * (there is no key), and the answer can be changed until the teacher closes it.
 */
import { useEffect, useState } from "react";
import { MessageCircleQuestion } from "lucide-react";
import { announce } from "../../../a11y/announcer";
import { Button, Dialog } from "../../../ui/base";
import type { Answer } from "../../../../shared/questions";
import { studentRooms, type ClassNow } from "../../logic/live/rooms";
import { AnswerBody } from "../questions/AnswerBody";
import { Words } from "../questions/parts";
import { WRAP } from "../ui";
import { useRooms } from "./useRooms";
import { QUESTION, SENDING, sendWords } from "./words";

function Card({ classId, now }: { classId: string; now: ClassNow }) {
  const { asked, question } = now.room!.question!;
  const [draft, setDraft] = useState<Answer | undefined>(now.answered?.answer);
  const sending = now.answered?.sending;
  useEffect(() => {
    if (sending && sending !== "sending") announce(SENDING[sending]);
  }, [sending]);
  return (
    <div className={`flex flex-col items-start gap-(--mc-size-gap) ${WRAP}`}>
      <p className="m-0 font-bold">
        <Words text={question.prompt} />
      </p>
      <AnswerBody question={question} name={QUESTION} answer={draft} result={undefined} onAnswer={setDraft} />
      <Button
        variant="primary"
        className="max-w-full whitespace-normal"
        aria-disabled={!draft || undefined}
        onClick={() => draft && studentRooms.answer(classId, asked, draft)}
      >
        {sendWords(Boolean(now.answered))}
      </Button>
      {sending ? <p className="m-0">{SENDING[sending]}</p> : null}
    </div>
  );
}

/** On a student's home: the question right on the page. */
export function QuestionSections() {
  const { classes } = useRooms();
  return Object.entries(classes).map(([classId, now]) =>
    now.room?.question ? (
      <section
        key={`${classId}:${now.room.question.asked}`}
        aria-label={QUESTION}
        className="rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border p-3"
      >
        <h2 className="mt-0 text-(length:--mc-text-lg)">{QUESTION}</h2>
        <Card classId={classId} now={now} />
      </section>
    ) : null,
  );
}

/** On a board: a button that opens the card (it opens by itself when the question arrives). */
export function QuestionButton() {
  const { classes, dialog } = useRooms();
  const found = Object.entries(classes).find(([, now]) => now.room?.question);
  if (!found) return null;
  const [classId, now] = found;
  return (
    <>
      <Button
        className="max-w-full whitespace-normal"
        icon={<MessageCircleQuestion size={20} />}
        aria-haspopup="dialog"
        onClick={() => studentRooms.openQuestion(classId)}
      >
        {QUESTION}
      </Button>
      <Dialog
        open={dialog === classId}
        title={QUESTION}
        bodyClassName="my-(--mc-size-gap)"
        onClose={() => studentRooms.openQuestion(null)}
        footer={<Button onClick={() => studentRooms.openQuestion(null)}>Close</Button>}
      >
        <Card key={now.room!.question!.asked} classId={classId} now={now} />
      </Dialog>
    </>
  );
}
