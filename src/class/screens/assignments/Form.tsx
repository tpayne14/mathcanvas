/**
 * The form that makes the same board: the questions in the order their boxes read, to add, edit, move and remove. The
 * board and the form are two views of one thing.
 */
import { useMemo, useState } from "react";
import { useStore } from "zustand";
import { announce } from "../../../a11y/announcer";
import { QUESTION_TYPES, type QuestionType } from "../../../../shared/questions";
import { Button } from "../../../ui/base";
import { boxes, renumbered, swap, type Box } from "../../logic/assignments/board";
import type { OpenAssignment } from "../../logic/assignments/open";
import { newDraft } from "../../logic/questions/draft";
import { Editor } from "../questions/Editor";
import { Words } from "../questions/parts";
import { MakeBody } from "../questions/MakeBody";
import { TYPE_NAMES } from "../questions/words";
import { Confirm, LIST, NameField, Select, WRAP } from "../ui";

const CARD =
  "flex flex-col items-start gap-(--mc-size-gap) rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-line p-3";

export function Form({ open }: { open: OpenAssignment }) {
  const doc = useStore(open.board.workspace.store, (s) => s.doc);
  const questions = useStore(open.set, (s) => s.questions);
  const keys = useStore(open.set, (s) => s.keys);
  const title = open.state().saved.mine.title;
  const [typed, setTyped] = useState<string | null>(null);
  const [kind, setKind] = useState<QuestionType>("number");
  const [editing, setEditing] = useState<Box | null>(null);
  const [adding, setAdding] = useState<QuestionType | null>(null);
  const [removing, setRemoving] = useState<Box | null>(null);
  const draft = useMemo(() => adding && newDraft(adding), [adding]);
  const all = boxes(doc);
  const { actions } = open.board.workspace;

  const move = (at: number, by: -1 | 1) => {
    const [a, b] = [all[at]!, all[at + by]];
    if (!b) return;
    actions.applyChanges(swap(a, b));
    announce(`Moved ${a.label} ${by < 0 ? "up" : "down"}`);
  };
  return (
    <div className="flex flex-col gap-4">
      <NameField
        label="Title"
        value={typed ?? title}
        maxLength={200}
        onChange={(value) => {
          setTyped(value);
          open.setTitle(value);
        }}
      />
      {all.length === 0 ? <p className="m-0">No questions yet.</p> : null}
      <ol className={LIST} aria-label="Questions">
        {all.map((box, i) => {
          const question = questions[box.questionId];
          return (
            <li key={box.id} className={CARD}>
              <h2 className="m-0 text-(length:--mc-text-base)">
                {box.label}
                {question ? ` · ${TYPE_NAMES[question.type]}` : ""}
              </h2>
              {question ? (
                <>
                  <p className={`m-0 font-bold ${WRAP}`}>
                    <Words text={question.prompt} />
                  </p>
                  <MakeBody question={question} answerKey={keys[box.questionId]} />
                </>
              ) : (
                <p className="m-0">Its question isn't here.</p>
              )}
              <div className="flex flex-wrap gap-(--mc-size-gap)">
                {question ? (
                  <Button aria-label={`Edit ${box.label}`} onClick={() => setEditing(box)}>
                    Edit
                  </Button>
                ) : null}
                <Button aria-label={`Move ${box.label} up`} aria-disabled={i === 0} onClick={() => move(i, -1)}>
                  Move up
                </Button>
                <Button
                  aria-label={`Move ${box.label} down`}
                  aria-disabled={i === all.length - 1}
                  onClick={() => move(i, 1)}
                >
                  Move down
                </Button>
                <Button variant="danger" aria-label={`Remove ${box.label}`} onClick={() => setRemoving(box)}>
                  Remove
                </Button>
              </div>
            </li>
          );
        })}
      </ol>
      <div className={CARD}>
        <Select
          label="Kind of question"
          value={kind}
          onChange={(value) => setKind(value as QuestionType)}
          options={QUESTION_TYPES.map((type) => ({ value: type, label: TYPE_NAMES[type] }))}
        />
        <Button variant="primary" onClick={() => setAdding(kind)}>
          Add a question
        </Button>
      </div>
      {renumbered(doc).length ? (
        <Button
          className="self-start"
          onClick={() => {
            actions.applyChanges(renumbered(open.board.workspace.store.getState().doc));
            announce("Renumbered in the order they read");
          }}
        >
          Number them in the order they read
        </Button>
      ) : null}
      {editing && questions[editing.questionId] ? (
        <Editor set={open.set} id={editing.questionId} name={editing.label} onClose={() => setEditing(null)} />
      ) : null}
      {draft ? (
        <Editor
          set={open.set}
          id={draft.id}
          name="New question"
          fresh={draft}
          onSave={(question, key) => open.addQuestion(question, key)}
          onClose={() => setAdding(null)}
        />
      ) : null}
      {removing ? (
        <Confirm
          heading="Remove this question?"
          confirm="Remove it"
          onConfirm={() => {
            actions.remove([removing.id]);
            open.set.getState().drop(removing.questionId);
            announce(`Removed ${removing.label}`);
            setRemoving(null);
          }}
          onClose={() => setRemoving(null)}
        >
          <p className={WRAP}>
            {removing.label}: {questions[removing.questionId]?.prompt}
          </p>
          <p>Its box and its answer go too.</p>
        </Confirm>
      ) : null}
    </div>
  );
}
