/**
 * The question box on the test bench only (scripts/dev-class.mjs), for the browser tests and for a person to try:
 * made-up questions of every type.
 *
 *   ?view=all                    every type in each state, as a page
 *   ?view=board&state=make       the app's own board with a box for each, being made
 *   ?view=board&state=answer     the same, being answered: the teacher's things locked
 *   ?view=board&state=held       answered with no key on the device (a test, or checked later)
 *   ?view=board&state=look       looked at, with verdicts
 */
import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import "../../src/index.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { useStore } from "zustand";
import { checkAnswer, type Checked } from "../../shared/checking";
import type { Answer } from "../../shared/questions";
import { LiveRegions } from "../../src/a11y/LiveRegions";
import { App } from "../../src/App";
import { EXAMPLES } from "../../src/class/logic/questions/examples";
import { boardQuestions, forSaving } from "../../src/class/logic/questions/saving";
import { createQuestionSet, type Mode, type QuestionSetStore } from "../../src/class/logic/questions/set";
import { Printed } from "../../src/class/screens/questions/Printed";
import { QuestionContent } from "../../src/class/screens/questions/QuestionCard";
import { createQuestionSlot } from "../../src/class/screens/questions/slot";
import { TYPE_NAMES } from "../../src/class/screens/questions/words";
import { createQuestionBox, createShape } from "../../src/doc/factories";
import { setQuestionSlot } from "../../src/doc/questionSlot";
import type { DocObject } from "../../src/doc/types";
import { workspace } from "../../src/doc/workspace";
import { enforceTrustedTypes, trustedTypesReport } from "../../src/security/trustedTypes";
import { useApplySettings, useResolvedSettings } from "../../src/settings/settings";

const { questions, keys } = EXAMPLES;
const id = (type: string) => `example-${type}`;

/** One answer to each, part right and part not, for looking at. */
const ANSWERS: Record<string, Answer> = {
  [id("number")]: { text: "about five" },
  [id("choice")]: { chosen: ["p2"] },
  [id("graph")]: {
    points: [
      [0, 1],
      [2, 5],
    ],
  },
  [id("steps")]: { lines: ["2x = 14", "x = 7"] },
  [id("table")]: { cells: { "0,1": "3", "1,1": "7" } },
  [id("match")]: { pairs: { p1: "t1", p2: "t1" } },
  [id("geometry")]: { chosen: ["p1"] },
  [id("open")]: { text: "I put the answer back into the equation and both sides were equal." },
};
const RESULTS: Record<string, Checked> = Object.fromEntries(
  questions.map((q) => [q.id, checkAnswer(q, keys[q.id], ANSWERS[q.id]!, true)]),
);

function makeSet(state: string): QuestionSetStore {
  const mode: Mode = state === "make" ? "make" : state === "look" ? "look" : "answer";
  return createQuestionSet({
    mode,
    questions,
    // A held back key never comes to the device.
    keys: state === "held" || mode === "look" ? {} : keys,
    check: state === "answer",
    ...(mode === "look" && { answers: ANSWERS, results: RESULTS }),
  });
}

const STATES = [
  ["make", "Being made"],
  ["answer", "Being answered"],
  ["look", "Being looked at"],
  ["print", "Printed"],
] as const;

function Shown({ state, set, questionId }: { state: string; set: QuestionSetStore; questionId: string }) {
  const question = useStore(set, (s) => s.questions[questionId]!);
  const name = `${TYPE_NAMES[question.type]}, ${STATES.find(([s]) => s === state)![1].toLowerCase()}`;
  return (
    <section
      aria-label={name}
      className="flex min-w-0 flex-col items-start gap-3 rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border p-3"
    >
      <h2 className="m-0 text-(length:--mc-text-base)">{name}</h2>
      {state === "print" ? <Printed question={question} /> : <QuestionContent set={set} id={questionId} name={name} />}
    </section>
  );
}

const SETS = Object.fromEntries(STATES.map(([state]) => [state, makeSet(state)]));

function All() {
  useApplySettings(useResolvedSettings());
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 bg-bg p-3 font-sans text-(length:--mc-text-base) leading-(--mc-leading) text-fg">
      <h1 className="m-0 text-(length:--mc-text-base)">Every question in every state</h1>
      {questions.flatMap((q) =>
        STATES.map(([state]) => <Shown key={`${q.id}-${state}`} state={state} set={SETS[state]!} questionId={q.id} />),
      )}
      <LiveRegions />
    </main>
  );
}

/** A box for each question in two columns, and one shape of the teacher's. */
function fillBoard() {
  const boxes: DocObject[] = questions.map((q, i) => ({
    ...createQuestionBox({
      id: `box-${q.type}`,
      questionId: q.id,
      position: { x: 40 + (i % 2) * 500, y: 40 + Math.floor(i / 2) * 440 },
    }),
    label: `Question ${i + 1}`,
  }));
  const shape: DocObject = {
    ...createShape({ id: "teachers-shape", kind: "rectangle", position: { x: 1040, y: 40 } }),
    label: "Rectangle 1",
  };
  const all = [...boxes, shape];
  workspace.store.getState().load({
    schemaVersion: 1,
    objects: Object.fromEntries(all.map((o) => [o.id, o])),
    order: all.map((o) => o.id),
  });
}

const search = new URLSearchParams(window.location.search);
const state = search.get("state") ?? "answer";
const board = search.get("view") === "board";

enforceTrustedTypes();
let set: QuestionSetStore | null = null;
if (board) {
  set = makeSet(state);
  setQuestionSlot(createQuestionSlot(set));
  fillBoard();
  if (state === "answer" || state === "held") workspace.actions.lockTeachersWork(true);
}
(window as unknown as { __mathcanvas: unknown }).__mathcanvas = { workspace, trustedTypes: trustedTypesReport };
(window as unknown as { __questions: unknown }).__questions = {
  answers: () => set?.getState().answers,
  saved: () => set && forSaving(set.getState(), boardQuestions(workspace.store.getState().doc)),
};

createRoot(document.getElementById("root")!).render(<StrictMode>{board ? <App /> : <All />}</StrictMode>);
