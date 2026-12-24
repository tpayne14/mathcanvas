/**
 * Editing one question, in a dialog: its words, choices, points, right answer and made-up numbers, with what each
 * student would get and a place to try an answer. Nothing changes until Save, and Save waits until the computer can
 * read everything it must check against.
 */
import { useMemo, useState } from "react";
import { useStore } from "zustand";
import { announce } from "../../../a11y/announcer";
import { Button, Dialog, SegmentedControl, Switch, ToggleButton } from "../../../ui/base";
import { newId } from "../../../doc/factories";
import { PROMPT_MAX, type Key, type Labelled, type Question } from "../../../../shared/questions";
import {
  build,
  draftOf,
  newVariable,
  nextName,
  preview,
  type Draft,
  type VariableDraft,
} from "../../logic/questions/draft";
import { canCheck, createQuestionSet, type QuestionSetStore } from "../../logic/questions/set";
import { NameField } from "../ui";
import { AnswerBody } from "./AnswerBody";
import { MakeBody } from "./MakeBody";
import { Verdict, Words } from "./parts";
import { PROBLEMS, TYPE_NAMES } from "./words";

const GROUP = "m-0 flex min-w-0 flex-col gap-(--mc-size-gap) border-0 p-0";
/** A switch's words wrap rather than spill at large text. */
const WRAPS = "[&>span:first-child]:min-w-0 [&>span:first-child]:[overflow-wrap:anywhere]";
const ROW = "flex flex-wrap items-end gap-(--mc-size-gap)";

/** What is wrong with a field: shown once something is typed in it, and for an empty one once Save was pressed. */
type ErrorOf = (field: string, value: string) => string | undefined;

function Items({
  what,
  list,
  field,
  error,
  onChange,
  children,
}: {
  what: string;
  list: Labelled[];
  field: string;
  error: ErrorOf;
  onChange(list: Labelled[]): void;
  children?(item: Labelled, at: number): React.ReactNode;
}) {
  return (
    <fieldset className={GROUP}>
      <legend className="mb-2 p-0 font-bold">{what}s</legend>
      {list.map((item, i) => (
        <div key={item.id} className={ROW}>
          <NameField
            label={`${what} ${i + 1}`}
            value={item.text}
            maxLength={500}
            error={error(`${field}:${item.id}`, item.text)}
            onChange={(value) => onChange(list.map((o) => (o.id === item.id ? { ...o, text: value } : o)))}
          />
          {children?.(item, i)}
          <Button
            aria-label={`Remove ${what.toLowerCase()} ${i + 1}`}
            onClick={() => onChange(list.filter((o) => o.id !== item.id))}
          >
            Remove
          </Button>
        </div>
      ))}
      <Button className="self-start" onClick={() => onChange([...list, { id: newId(), text: "" }])}>
        Add a {what.toLowerCase()}
      </Button>
    </fieldset>
  );
}

function MathKey({ draft, set, error }: Fields) {
  return (
    <>
      <NameField
        maxLength={500}
        label="Right answer"
        value={draft.answer}
        error={error("answer", draft.answer)}
        onChange={(value) => set({ answer: value })}
      />
      <SegmentedControl
        // Its parts are one control (docs/design-system.md, section 5).
        className="seg self-start"
        label="How an answer must be written"
        value={draft.form}
        options={[
          { value: "equal", label: "Any equal form" },
          { value: "exact", label: "Exactly so" },
        ]}
        onValueChange={(form) => set({ form })}
      />
      <Tolerance draft={draft} set={set} error={error} />
    </>
  );
}

interface Fields {
  draft: Draft;
  set(change: Partial<Draft>): void;
  error: ErrorOf;
}

function Tolerance({ draft, set, error }: Fields) {
  return (
    <NameField
      maxLength={500}
      label="How far off a decimal may be"
      hint="Leave empty for none"
      value={draft.tolerance}
      error={error("tolerance", draft.tolerance)}
      onChange={(value) => set({ tolerance: value })}
    />
  );
}

/** A choice marked as right: a toggle, so it is a button to the keyboard, dwell and switch scanning alike. */
function RightToggle({ draft, set, item, at, several }: Fields & { item: Labelled; at: number; several: boolean }) {
  const on = draft.correct.includes(item.id);
  return (
    <ToggleButton
      pressed={on}
      aria-label={`Right: choice ${at + 1}`}
      onPressedChange={() => {
        const others = draft.correct.filter((id) => id !== item.id);
        set({ correct: on ? others : several ? [...others, item.id] : [item.id] });
      }}
    >
      <span aria-hidden="true">{on ? "✓ " : "○ "}</span>Right
    </ToggleButton>
  );
}

function TableFields({ draft, set, error }: Fields) {
  const setRow = (r: number, c: number, cell: string | null) =>
    set({ rows: draft.rows.map((row, i) => (i === r ? row.map((v, j) => (j === c ? cell : v)) : row)) });
  return (
    <fieldset className={GROUP}>
      <legend className="mb-2 p-0 font-bold">Table</legend>
      <div className={ROW}>
        {draft.columns.map((column, c) => (
          <NameField
            maxLength={500}
            key={c}
            label={`Heading of column ${c + 1}`}
            value={column}
            onChange={(value) => set({ columns: draft.columns.map((v, i) => (i === c ? value : v)) })}
          />
        ))}
      </div>
      {draft.rows.map((row, r) => (
        <fieldset key={r} className={GROUP}>
          <legend className="mb-2 p-0">Row {r + 1}</legend>
          {row.map((cell, c) => {
            const name = `row ${r + 1}, column ${c + 1}`;
            const at = `${r},${c}`;
            return (
              <div key={c} className={ROW}>
                {cell === null ? (
                  <NameField
                    maxLength={500}
                    label={`Right value of ${name}`}
                    value={draft.cells[at] ?? ""}
                    error={error(`cell:${at}`, draft.cells[at] ?? "")}
                    onChange={(value) => set({ cells: { ...draft.cells, [at]: value } })}
                  />
                ) : (
                  <NameField
                    maxLength={500}
                    label={`Shown in ${name}`}
                    value={cell}
                    onChange={(value) => setRow(r, c, value)}
                  />
                )}
                <ToggleButton
                  pressed={cell === null}
                  aria-label={`Students fill it: ${name}`}
                  onPressedChange={(fills) => setRow(r, c, fills ? null : "")}
                >
                  <span aria-hidden="true">{cell === null ? "✓ " : "○ "}</span>Students fill it
                </ToggleButton>
              </div>
            );
          })}
        </fieldset>
      ))}
      {error("table", "x") ? <p className="m-0 text-danger">{error("table", "x")}</p> : null}
      <div className={ROW}>
        <Button onClick={() => set({ rows: [...draft.rows, draft.columns.map(() => null)] })}>Add a row</Button>
        <Button onClick={() => draft.rows.length > 1 && set({ rows: draft.rows.slice(0, -1) })}>
          Remove the last row
        </Button>
        <Button
          onClick={() =>
            draft.columns.length < 6 &&
            set({ columns: [...draft.columns, ""], rows: draft.rows.map((row) => [...row, null]) })
          }
        >
          Add a column
        </Button>
        <Button
          onClick={() =>
            draft.columns.length > 1 &&
            set({ columns: draft.columns.slice(0, -1), rows: draft.rows.map((row) => row.slice(0, -1)) })
          }
        >
          Remove the last column
        </Button>
      </div>
    </fieldset>
  );
}

function TypeFields(props: Fields) {
  const { draft, set, error } = props;
  switch (draft.type) {
    case "number":
      return <MathKey {...props} />;
    case "open":
      return <p className="m-0">Students type, dictate or draw an answer. You look at it.</p>;
    case "choice":
      return (
        <>
          <Items
            what="Choice"
            field="choice"
            list={draft.choices}
            error={error}
            onChange={(choices) => set({ choices })}
          >
            {(item, at) => <RightToggle {...props} item={item} at={at} several={draft.several} />}
          </Items>
          {error("correct", "x") ? <p className="m-0 text-danger">{error("correct", "x")}</p> : null}
          <Switch
            className={WRAPS}
            label="Students may choose several"
            checked={draft.several}
            onCheckedChange={(several) => set({ several, correct: draft.correct.slice(0, several ? undefined : 1) })}
          />
        </>
      );
    case "geometry":
      return (
        <>
          <p className="m-0">Draw the figure on the board beside the question.</p>
          <Switch
            className={WRAPS}
            label="Students give a measure instead of picking a part"
            checked={draft.measure}
            onCheckedChange={(measure) => set({ measure })}
          />
          {draft.measure ? (
            <MathKey {...props} />
          ) : (
            <>
              <Items
                what="Part"
                field="choice"
                list={draft.choices}
                error={error}
                onChange={(choices) => set({ choices })}
              >
                {(item, at) => <RightToggle {...props} item={item} at={at} several />}
              </Items>
              {error("correct", "x") ? <p className="m-0 text-danger">{error("correct", "x")}</p> : null}
            </>
          )}
        </>
      );
    case "steps":
      return (
        <>
          <NameField
            maxLength={500}
            label="The problem students start from"
            value={draft.given}
            error={error("given", draft.given)}
            onChange={(value) => set({ given: value })}
          />
          <MathKey {...props} />
        </>
      );
    case "graph":
      return (
        <>
          <fieldset className={GROUP}>
            <legend className="mb-2 p-0 font-bold">The grid</legend>
            <div className={ROW}>
              {(
                [
                  ["xMin", "Across from"],
                  ["xMax", "Across to"],
                  ["yMin", "Up from"],
                  ["yMax", "Up to"],
                ] as const
              ).map(([side, label]) => (
                <NameField
                  maxLength={500}
                  key={side}
                  label={label}
                  value={draft.window[side]}
                  onChange={(value) => set({ window: { ...draft.window, [side]: value } })}
                />
              ))}
            </div>
            {error("window", "x") ? <p className="m-0 text-danger">{error("window", "x")}</p> : null}
          </fieldset>
          <Switch
            className={WRAPS}
            label="Any points on a line are right"
            checked={draft.onLine}
            onCheckedChange={(onLine) => set({ onLine })}
          />
          {draft.onLine ? (
            <NameField
              maxLength={500}
              label="The line"
              value={draft.line}
              error={error("line", draft.line)}
              onChange={(value) => set({ line: value })}
            />
          ) : (
            <NameField
              maxLength={500}
              label="Right points"
              hint="Like (1, 2), (3, 4)"
              value={draft.plotted}
              error={error("plotted", draft.plotted)}
              onChange={(value) => set({ plotted: value })}
            />
          )}
          <Tolerance {...props} />
        </>
      );
    case "table":
      return (
        <>
          <TableFields {...props} />
          <Tolerance {...props} />
        </>
      );
    case "match":
      return (
        <>
          <Items what="Item" field="item" list={draft.items} error={error} onChange={(items) => set({ items })} />
          <Items
            what="Target"
            field="target"
            list={draft.targets}
            error={error}
            onChange={(targets) => set({ targets })}
          />
          <fieldset className={GROUP}>
            <legend className="mb-2 p-0 font-bold">Which goes with which</legend>
            {draft.items.map((item, i) => (
              <div key={item.id} className="flex flex-col gap-1">
                <span>{item.text || `Item ${i + 1}`} goes with</span>
                <div className={ROW}>
                  {draft.targets.map((target, t) => (
                    <ToggleButton
                      key={target.id}
                      pressed={draft.pairs[item.id] === target.id}
                      aria-label={`${item.text || `Item ${i + 1}`} goes with ${target.text || `target ${t + 1}`}`}
                      onPressedChange={() => set({ pairs: { ...draft.pairs, [item.id]: target.id } })}
                    >
                      <span aria-hidden="true">{draft.pairs[item.id] === target.id ? "◉ " : "○ "}</span>
                      {target.text || `Target ${t + 1}`}
                    </ToggleButton>
                  ))}
                </div>
                {error(`pair:${item.id}`, "x") ? (
                  <p className="m-0 text-danger">{error(`pair:${item.id}`, "x")}</p>
                ) : null}
              </div>
            ))}
          </fieldset>
        </>
      );
  }
}

function Numbers({ draft, set, error }: Fields) {
  const change = (at: number, to: Partial<VariableDraft>) =>
    set({ variables: draft.variables.map((v, i) => (i === at ? { ...v, ...to } : v)) });
  const next = nextName(draft.variables);
  return (
    <fieldset className={GROUP}>
      <legend className="mb-2 p-0 font-bold">Made-up numbers</legend>
      <p className="m-0">
        Write [[a]] where a number should be made up for each student, in the question and its answer.
      </p>
      {draft.variables.map((v, i) => (
        <fieldset key={v.name} className={GROUP}>
          <legend className="mb-2 p-0">[[{v.name}]]</legend>
          <Switch
            className={WRAPS}
            label="Worked out from the others"
            checked={v.worked}
            onCheckedChange={(worked) => change(i, { worked })}
          />
          {v.worked ? (
            <NameField
              maxLength={500}
              label={`How [[${v.name}]] is worked out`}
              hint="Like 2 * [[a]] + 1"
              value={v.from}
              error={error(`variable:${i}`, v.from)}
              onChange={(value) => change(i, { from: value })}
            />
          ) : (
            <div className={ROW}>
              {(
                [
                  ["min", "Smallest"],
                  ["max", "Largest"],
                  ["step", "Step"],
                  ["not", "Never (commas)"],
                ] as const
              ).map(([key, label]) => (
                <NameField
                  maxLength={500}
                  key={key}
                  label={`${label} for [[${v.name}]]`}
                  value={v[key]}
                  error={key === "min" ? error(`variable:${i}`, v.min) : undefined}
                  onChange={(value) => change(i, { [key]: value })}
                />
              ))}
            </div>
          )}
          <Button className="self-start" onClick={() => set({ variables: draft.variables.filter((_, j) => j !== i) })}>
            Remove [[{v.name}]]
          </Button>
        </fieldset>
      ))}
      {next ? (
        <Button className="self-start" onClick={() => set({ variables: [...draft.variables, newVariable(next)] })}>
          Add a made-up number
        </Button>
      ) : null}
    </fieldset>
  );
}

/** One student's copy of the question as written, and a place to answer it and have it checked. */
function TryIt({ built }: { built: NonNullable<ReturnType<typeof build>["result"]> }) {
  const [seed, setSeed] = useState(1);
  const { question, key } = useMemo(() => preview(built.question, built.key, seed), [built, seed]);
  const store = useMemo(
    () =>
      createQuestionSet({
        mode: "answer",
        questions: [question],
        keys: key ? { [question.id]: key } : {},
        check: true,
      }),
    [question, key],
  );
  const state = useStore(store);
  return (
    <section aria-label="What a student gets" className="flex flex-col gap-(--mc-size-gap)">
      <h3 className="m-0 text-(length:--mc-text-base)">What a student gets</h3>
      <p className="m-0">
        <Words text={question.prompt} />
      </p>
      {built.question.variables?.length ? (
        <Button className="self-start" onClick={() => setSeed((s) => s + 1)}>
          Show other numbers
        </Button>
      ) : null}
      <MakeBody question={question} answerKey={key} />
      {question.type !== "open" ? (
        <>
          <h3 className="m-0 text-(length:--mc-text-base)">Try it</h3>
          <AnswerBody
            question={question}
            name="Try it"
            answer={state.answers[question.id]}
            result={state.results[question.id]}
            onAnswer={(answer) => state.answer(question.id, answer)}
          />
          <Button
            className="self-start"
            aria-disabled={!canCheck(state, question.id) || !state.answers[question.id] || undefined}
            onClick={() => state.checkNow(question.id)}
          >
            Check the answer
          </Button>
          <Verdict result={state.results[question.id]} />
        </>
      ) : null}
    </section>
  );
}

export function Editor({
  set: store,
  id,
  name,
  onClose,
  fresh,
  onSave,
}: {
  set: QuestionSetStore;
  id: string;
  name: string;
  onClose(): void;
  /** For a question that doesn't exist yet: what it starts as. */
  fresh?: Draft;
  /** What Save does with it, in place of changing it in the set. False: it couldn't be. */
  onSave?(question: Question, key: Key | undefined): boolean;
}) {
  // How it was when editing began, so that a change made elsewhere meanwhile isn't written over unseen.
  const [from] = useState(() => {
    const { questions, keys } = store.getState();
    const question = questions[id];
    return question && { question, ...(keys[id] && { key: keys[id] }) };
  });
  const [draft, setDraft] = useState(() => fresh ?? draftOf(from!.question, from!.key));
  const [tried, setTried] = useState(false);
  const built = useMemo(() => build(draft), [draft]);
  const change = (part: Partial<Draft>) => setDraft((d) => ({ ...d, ...part }));
  const error: ErrorOf = (field, value) => {
    const problem = built.problems.find((p) => p.field === field);
    return problem && (tried || value.trim()) ? PROBLEMS[problem.code] : undefined;
  };
  const save = () => {
    const done =
      built.result &&
      (onSave
        ? onSave(built.result.question, built.result.key)
        : store.getState().change(built.result.question, built.result.key, from));
    if (done) {
      announce(`${name} saved`);
      onClose();
      return;
    }
    setTried(true);
    announce("Not saved yet. Fix what is marked.", "assertive");
  };
  return (
    <Dialog
      open
      onClose={onClose}
      // A short title and nothing under it: at 200% text on a phone the header and buttons leave little room.
      title={name}
      bodyClassName="my-(--mc-size-gap)"
    >
      <div className="flex flex-col gap-4">
        <p className="m-0 text-muted">Editing: {TYPE_NAMES[draft.type]}</p>
        <NameField
          label="Question"
          value={draft.prompt}
          maxLength={PROMPT_MAX}
          error={error("prompt", draft.prompt)}
          onChange={(prompt) => change({ prompt })}
        />
        <NameField
          maxLength={500}
          label="Points"
          hint="Leave empty for none"
          value={draft.points}
          error={error("points", draft.points)}
          onChange={(value) => change({ points: value })}
        />
        <TypeFields draft={draft} set={change} error={error} />
        <Numbers draft={draft} set={change} error={error} />
        {tried && built.problems.length ? (
          <p role="alert" className="m-0 text-danger">
            {built.problems.length === 1 ? "1 thing" : `${built.problems.length} things`} to fix before it can be saved.
          </p>
        ) : null}
        {built.result ? <TryIt built={built.result} /> : <p className="m-0">Fill in the answer to try it.</p>}
        {/* At the end of the form, not in a footer that stays put: on a phone at 200% text there isn't room for one. */}
        <div className="flex flex-wrap justify-end gap-(--mc-size-gap)">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save}>
            Save
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
