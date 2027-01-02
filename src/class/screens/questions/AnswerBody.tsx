/** A question being answered or looked at: what to fill in or pick, and what the computer says of it. */
import { useRef } from "react";
import type { Checked } from "../../../../shared/checking";
import { LINES_MAX, OPEN_TEXT_MAX, type Answer, type Question } from "../../../../shared/questions";
import { Button, ToggleButton } from "../../../ui/base";
import { FIELD_LOOK } from "../../../ui/fields";
import { MathField } from "../../../ui/math/MathField";
import { speechInputSupported } from "../../../voice/recognition";
import { toggleVoice } from "../../../voice/voice";
import {
  addPoint,
  cellsOf,
  chosenOf,
  linesOf,
  pairsOf,
  pointsOf,
  removePoint,
  setCell,
  setLine,
  setPair,
  textOf,
  toggleChosen,
} from "../../logic/questions/answers";
import { GraphAnswer } from "./GraphAnswer";
import { MathText, PartMark, Sign, Words } from "./parts";

export interface BodyProps {
  question: Question;
  name: string;
  answer: Answer | undefined;
  result: Checked | undefined;
  /** Missing: the answer is only shown. */
  onAnswer?(answer: Answer): void;
  /** A teacher is looking at a student's answer: it is "Their answer", not "Your answer". */
  theirs?: boolean;
}

const CHOICES = "m-0 flex list-none flex-col items-start gap-(--mc-size-gap) p-0";

function Picks({
  choices,
  chosen,
  several,
  label,
  onPick,
}: {
  choices: readonly { id: string; text: string }[];
  chosen: readonly string[];
  several: boolean;
  label: string;
  onPick?(id: string): void;
}) {
  return (
    <fieldset className="m-0 flex flex-col gap-(--mc-size-gap) border-0 p-0">
      <legend className="mb-2 p-0">{label}</legend>
      <ul className={CHOICES}>
        {choices.map((choice) => {
          const on = chosen.includes(choice.id);
          return (
            <li key={choice.id} className="max-w-full">
              {onPick ? (
                <ToggleButton pressed={on} onPressedChange={() => onPick(choice.id)}>
                  <Sign mark={on ? (several ? "☑" : "◉") : several ? "☐" : "○"} />
                  <Words text={choice.text} />
                </ToggleButton>
              ) : (
                <span className={on ? "font-bold" : ""}>
                  <span aria-hidden="true">{on ? (several ? "☑ " : "◉ ") : several ? "☐ " : "○ "}</span>
                  <Words text={choice.text} />
                  {on ? <span className="sr-only">, chosen</span> : null}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

/** A math box to type in, or what was typed, typeset. */
function MathBox({ label, value, onChange }: { label: string; value: string; onChange?(latex: string): void }) {
  if (onChange)
    return (
      // The field and its two buttons wrap, and keep the button size's gap (the app's panels are wider than a box).
      <div className="w-full [&_math-field]:min-w-32 [&>div>div]:flex-wrap [&>div>div]:gap-(--mc-size-gap)">
        <MathField label={label} value={value} onInput={onChange} />
      </div>
    );
  return (
    <p className="m-0">
      {label}: {value.trim() ? <MathText latex={value} /> : "nothing written"}
    </p>
  );
}

function Writing({ answer, onAnswer, theirs }: Pick<BodyProps, "answer" | "onAnswer" | "theirs">) {
  const box = useRef<HTMLTextAreaElement>(null);
  if (!onAnswer)
    return (
      <p className="m-0 whitespace-pre-wrap [overflow-wrap:anywhere]">
        {theirs ? "Their" : "Your"} answer: {textOf(answer).trim() ? textOf(answer) : "nothing written"}
      </p>
    );
  return (
    <div className="flex w-full flex-col items-start gap-(--mc-size-gap)">
      <label className="flex w-full flex-col gap-1">
        <span>Your answer</span>
        <textarea
          ref={box}
          // Dwell and switch scanning go into it (src/access).
          data-text-entry=""
          rows={4}
          maxLength={OPEN_TEXT_MAX}
          value={textOf(answer)}
          onChange={(e) => onAnswer({ text: e.target.value })}
          className={`w-full px-3 py-2 ${FIELD_LOOK}`}
        />
      </label>
      {speechInputSupported() ? (
        <Button
          onClick={() => {
            box.current?.focus();
            toggleVoice();
          }}
        >
          Dictate
        </Button>
      ) : null}
      <p className="m-0 text-(length:--mc-text-sm) text-muted">To draw, draw on the board beside this question.</p>
    </div>
  );
}

export function AnswerBody({ question, name, answer, result, onAnswer, theirs }: BodyProps) {
  const parts = result?.parts;
  const whose = theirs ? "Their" : "Your";
  switch (question.type) {
    case "number":
      return (
        <MathBox
          label={`${whose} answer`}
          value={textOf(answer)}
          onChange={onAnswer && ((text) => onAnswer({ text }))}
        />
      );
    case "choice":
      return (
        <Picks
          choices={question.choices}
          chosen={chosenOf(answer)}
          several={question.several}
          label={question.several ? "Choose every one that fits" : "Choose one"}
          onPick={onAnswer && ((id) => onAnswer(toggleChosen(answer, id, question.several)))}
        />
      );
    case "geometry":
      return question.labels ? (
        <Picks
          choices={question.labels}
          chosen={chosenOf(answer)}
          several
          label="Pick every part that fits"
          onPick={onAnswer && ((id) => onAnswer(toggleChosen(answer, id, true)))}
        />
      ) : (
        <MathBox
          label={`${whose} measure`}
          value={textOf(answer)}
          onChange={onAnswer && ((text) => onAnswer({ text }))}
        />
      );
    case "steps": {
      const lines = linesOf(answer);
      const count = Math.max(onAnswer ? 3 : 1, lines.length);
      return (
        <div className="flex w-full flex-col items-start gap-(--mc-size-gap)">
          <p className="m-0">
            Start: <MathText latex={question.given} />
          </p>
          {Array.from({ length: count }, (_, i) => (
            <div key={i} className="flex w-full flex-col gap-1">
              <MathBox
                label={`Line ${i + 1}`}
                value={lines[i] ?? ""}
                onChange={onAnswer && ((text) => onAnswer(setLine(answer, i, text)))}
              />
              <PartMark part={parts?.[i]} of={`Line ${i + 1}`} theirs={theirs} />
            </div>
          ))}
          {onAnswer && count < LINES_MAX ? (
            <Button onClick={() => onAnswer(setLine(answer, count, ""))}>Add a line</Button>
          ) : null}
        </div>
      );
    }
    case "table": {
      const cells = cellsOf(answer);
      return (
        <div className="w-full overflow-x-auto">
          <table className="border-collapse" aria-label={`${name}: table`}>
            <thead>
              <tr>
                {question.columns.map((column, c) => (
                  <th key={c} scope="col" className="border border-border p-2 text-start">
                    <Words text={column} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {question.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((given, c) => {
                    const cell = `${r},${c}`;
                    const label = `${question.columns[c] || `Column ${c + 1}`}, row ${r + 1}`;
                    return (
                      <td key={c} className="border border-border p-2 align-top">
                        {given !== null ? (
                          <Words text={given} />
                        ) : (
                          <div className="flex min-w-24 flex-col gap-1">
                            {onAnswer ? (
                              // A box that grows with its words, so none are cut off at large text.
                              <textarea
                                data-text-entry=""
                                aria-label={label}
                                rows={1}
                                value={cells[cell] ?? ""}
                                onChange={(e) =>
                                  onAnswer(setCell(answer, cell, e.target.value.replace(/[\r\n]+/g, " ")))
                                }
                                className={`field-sizing-content min-h-(--mc-size-target) w-full resize-none px-2 py-2 ${FIELD_LOOK}`}
                              />
                            ) : (
                              <span>{cells[cell]?.trim() || "empty"}</span>
                            )}
                            <PartMark part={parts?.[cell]} of={label} theirs={theirs} />
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    case "match": {
      const pairs = pairsOf(answer);
      return (
        <div className="flex w-full flex-col gap-(--mc-size-gap)">
          {question.items.map((item) => (
            <fieldset key={item.id} className="m-0 flex flex-col items-start gap-(--mc-size-gap) border-0 p-0">
              <legend className="mb-2 p-0">
                <Words text={item.text} /> goes with
              </legend>
              {onAnswer ? (
                <div className="flex flex-wrap gap-(--mc-size-gap)">
                  {question.targets.map((target) => (
                    <ToggleButton
                      key={target.id}
                      pressed={pairs[item.id] === target.id}
                      onPressedChange={() => onAnswer(setPair(answer, item.id, target.id))}
                    >
                      <Sign mark={pairs[item.id] === target.id ? "◉" : "○"} />
                      <Words text={target.text} />
                    </ToggleButton>
                  ))}
                </div>
              ) : (
                <span className="font-bold">
                  <Words text={question.targets.find((t) => t.id === pairs[item.id])?.text ?? "nothing chosen"} />
                </span>
              )}
              <PartMark part={parts?.[item.id]} of={item.text} theirs={theirs} />
            </fieldset>
          ))}
        </div>
      );
    }
    case "graph":
      return (
        <GraphAnswer
          window={question.window}
          points={pointsOf(answer)}
          parts={parts}
          theirs={theirs}
          onAdd={onAnswer && ((point) => onAnswer(addPoint(answer, point)))}
          onRemove={onAnswer && ((at) => onAnswer(removePoint(answer, at)))}
        />
      );
    case "open":
      return <Writing answer={answer} onAnswer={onAnswer} theirs={theirs} />;
  }
}
