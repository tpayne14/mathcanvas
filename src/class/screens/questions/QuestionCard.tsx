/**
 * What fills a question box: its name, its words and, by the set's mode, the teacher's view, the answering controls or
 * the verdicts. On the board it scrolls inside the box, and opens larger in a dialog, which follows the text size.
 */
import { Maximize2, Pencil } from "lucide-react";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useStore } from "zustand";
import { announce } from "../../../a11y/announcer";
import type { QuestionCardProps } from "../../../doc/questionSlot";
import { Button, Dialog } from "../../../ui/base";
import { canCheck, type QuestionSetStore } from "../../logic/questions/set";
import { AnswerBody } from "./AnswerBody";
import { Editor } from "./Editor";
import { MakeBody } from "./MakeBody";
import { Verdict, Words } from "./parts";
import { TypeIcon } from "./TypeIcon";
import { NOT_HERE, pointsWords, TYPE_NAMES, VERDICTS } from "./words";

/** The question's words and what goes with them, without the box round it. */
export function QuestionContent({
  set: store,
  id,
  name,
  theirs,
}: {
  set: QuestionSetStore;
  id: string;
  name: string;
  /** Looked at by a teacher: the answer is the student's. */
  theirs?: boolean;
}) {
  const state = useStore(store);
  const question = state.questions[id];
  if (!question) return <p className="m-0">{NOT_HERE}</p>;
  const result = state.results[id];
  const answering = state.mode === "answer";
  // A math field says what was typed from a timer of its own (MathLive's "input"), so a press that follows the keys
  // closely can come first and would check the answer before, using up a try. After a timer of ours, set later, it has.
  const check = () =>
    void setTimeout(() => {
      store.getState().checkNow(id);
      const made = store.getState().results[id];
      if (made) announce(`${name}: ${VERDICTS[made.verdict].words}`);
    });
  return (
    <div className="flex flex-col items-start tgap-3">
      <p className="m-0 font-semibold">
        <Words text={question.prompt} />
      </p>
      {state.mode === "make" ? (
        <MakeBody question={question} answerKey={state.keys[id]} />
      ) : (
        <>
          <AnswerBody
            question={question}
            name={name}
            answer={state.answers[id]}
            result={result}
            theirs={theirs}
            onAnswer={answering ? (answer) => store.getState().answer(id, answer) : undefined}
          />
          {answering && state.check && question.type !== "open" && state.keys[id] ? (
            <Button
              aria-disabled={!canCheck(state, id) || !state.answers[id] || undefined}
              aria-label={`Check ${name}`}
              onClick={check}
            >
              Check
            </Button>
          ) : null}
          {answering && state.tries !== null ? (
            <p className="m-0">
              Tries left: {Math.max(0, state.tries - (state.used[id] ?? 0))} of {state.tries}
            </p>
          ) : null}
          <Verdict result={result} theirs={theirs} />
        </>
      )}
    </div>
  );
}

const unchanging = () => () => {};

/** How a teacher sees a student's card: the answer is theirs, and the teacher's mark is said under it. */
export interface Looking {
  theirs?: boolean;
  note?(id: string): string | null;
  /** Says when a note may have changed. */
  watch?(listener: () => void): () => void;
}

export function QuestionCard({
  set: store,
  object,
  name,
  where,
  theirs,
  note,
  watch = unchanging,
}: QuestionCardProps & { set: QuestionSetStore } & Looking) {
  const id = object.questionId;
  const mode = useStore(store, (s) => s.mode);
  const question = useStore(store, (s) => s.questions[id]);
  const showPoints = useStore(store, (s) => s.showPoints);
  const [open, setOpen] = useState<"larger" | "edit" | null>(null);
  const head: ReactNode = (
    <p className="m-0 text-(length:--mc-text-sm) text-muted">
      {question
        ? [TYPE_NAMES[question.type], showPoints && pointsWords(question.points)].filter(Boolean).join(" · ")
        : ""}
    </p>
  );
  const marked = useSyncExternalStore(watch, () => note?.(id) ?? null);
  const said = marked ? <p className="m-0 [overflow-wrap:anywhere]">{marked}</p> : null;
  if (where === "dialog")
    return (
      <div className="flex flex-col gap-(--mc-size-gap)">
        {head}
        <QuestionContent set={store} id={id} name={name} theirs={theirs} />
        {said}
      </div>
    );
  return (
    <section
      aria-label={name}
      className={`mc-question-card flex h-full w-full flex-col overflow-hidden rounded-(--mc-radius) border border-solid border-border bg-bg font-sans text-(length:--mc-text-base) leading-(--mc-leading) text-fg ${mode === "make" ? "" : "mc-question-live"}`}
    >
      <header className="flex flex-wrap items-center justify-between tgap-2 border-0 border-b border-solid border-line bg-surface py-2 ps-3 pe-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {question ? (
            <span className="text-accent">
              <TypeIcon type={question.type} />
            </span>
          ) : null}
          <div className="min-w-0 leading-snug">
            <h2 className="m-0 text-(length:--mc-text-base) font-semibold">{name}</h2>
            {head}
          </div>
        </div>
        {question ? (
          <Button
            data-question-open=""
            icon={mode === "make" ? <Pencil size={18} /> : <Maximize2 size={18} />}
            aria-label={mode === "make" ? `Edit ${name}` : `Open larger: ${name}`}
            onClick={() => setOpen(mode === "make" ? "edit" : "larger")}
          >
            {mode === "make" ? "Edit" : "Open larger"}
          </Button>
        ) : null}
      </header>
      <div
        className="mc-question-scroll min-h-0 flex-1 overflow-auto p-3 pt-2.5"
        // It scrolls, so the keyboard must be able to reach it (axe: scrollable-region-focusable).
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        role="group"
        aria-label={`${name}, scrolls`}
      >
        <QuestionContent set={store} id={id} name={name} theirs={theirs} />
        {said}
      </div>
      {open
        ? createPortal(
            open === "edit" ? (
              <Editor set={store} id={id} name={name} onClose={() => setOpen(null)} />
            ) : (
              <Dialog open onClose={() => setOpen(null)} title={name} bodyClassName="my-(--mc-size-gap)">
                <QuestionCard
                  set={store}
                  object={object}
                  name={name}
                  where="dialog"
                  theirs={theirs}
                  note={note}
                  watch={watch}
                />
              </Dialog>
            ),
            document.body,
          )
        : null}
    </section>
  );
}
