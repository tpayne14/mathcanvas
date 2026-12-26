/** The quick question: asking one, and its answers as they arrive. */
import { useState } from "react";
import { newId } from "../../../doc/factories";
import { PROMPT_MAX, type Question } from "../../../../shared/questions";
import type { LiveStudent } from "../../../../shared/live";
import { Button, Dialog, Switch } from "../../../ui/base";
import { answerWords } from "../../logic/live/answerWords";
import type { Person } from "../../logic/live/wall";
import { LIST, NameField, Problem, ROW, Select, WRAP } from "../ui";
import type { Failure } from "../../logic/api";
import { ASK_KINDS, type AskKind } from "./words";
import { useReadOnly } from "../keeping/useReadOnly";

const choice = (prompt: string, names: string[]): Question => ({
  id: newId(),
  prompt,
  points: null,
  type: "choice",
  choices: names.map((text) => ({ id: newId(), text })),
  several: false,
});

function quickQuestion(kind: AskKind, prompt: string): Question {
  if (kind === "yes") return choice(prompt, ["Yes", "No"]);
  if (kind === "abc") return choice(prompt, ["A", "B", "C"]);
  return { id: newId(), prompt, points: null, type: kind === "number" ? "number" : "open" };
}

export function AskDialog({
  onAsk,
  onClose,
  busy,
  failure,
}: {
  onAsk(question: Question): void;
  onClose(): void;
  busy: boolean;
  failure: Failure | null;
}) {
  const [prompt, setPrompt] = useState("");
  const [kind, setKind] = useState<AskKind>("short");
  const [empty, setEmpty] = useState(false);
  const ask = () => {
    const words = prompt.trim();
    if (!words) return setEmpty(true);
    if (!busy) onAsk(quickQuestion(kind, words));
  };
  return (
    <Dialog
      open
      title="Quick question"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" aria-disabled={busy} onClick={ask}>
            Ask the class
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-(--mc-size-gap)"
        onSubmit={(e) => {
          e.preventDefault();
          ask();
        }}
      >
        <NameField
          label="Your question"
          value={prompt}
          maxLength={PROMPT_MAX}
          error={empty && !prompt.trim() ? "Write the question first." : undefined}
          onChange={setPrompt}
        />
        <Select
          label="Students answer with"
          value={kind}
          onChange={(value) => setKind(value as AskKind)}
          options={[...ASK_KINDS]}
        />
        <Problem failure={failure} />
      </form>
    </Dialog>
  );
}

export function Answers({
  question,
  order,
  live,
  roster,
  onClose,
  busy,
}: {
  question: Question;
  /** The students who have answered, in the order they did. */
  order: readonly string[];
  live: readonly LiveStudent[];
  roster: readonly Person[];
  onClose(): void;
  busy: boolean;
}) {
  const { off } = useReadOnly();
  const [noNames, setNoNames] = useState(false);
  return (
    <section
      aria-labelledby="question-heading"
      className="flex flex-col gap-(--mc-size-gap) rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-line p-3"
    >
      <h2 id="question-heading" className="m-0 text-(length:--mc-text-lg)">
        Quick question
      </h2>
      <p className={`m-0 font-bold ${WRAP}`}>{question.prompt}</p>
      <p role="status" className="m-0">
        Answers: {order.length} of {roster.length}
      </p>
      <Switch label="Show answers without names" checked={noNames} onCheckedChange={setNoNames} />
      <ul className={LIST} aria-label="Answers">
        {order.map((id, i) => {
          const answer = live.find((s) => s.id === id)?.answer;
          if (!answer) return null;
          return (
            <li key={id} className={ROW}>
              <span className={`font-bold ${WRAP}`}>
                {noNames ? `Answer ${i + 1}` : (roster.find((s) => s.id === id)?.name ?? "A student")}
              </span>
              <span className={WRAP}>{answerWords(question, answer)}</span>
            </li>
          );
        })}
      </ul>
      <Button className="self-start" aria-disabled={busy} onClick={onClose} {...off}>
        Close question
      </Button>
    </section>
  );
}
