/** A question as the teacher sees it on the board while making it: what students will get, and what is right. */
import type { ReactNode } from "react";
import type { Key, Question } from "../../../../shared/questions";
import { MathText, Words } from "./parts";
import { pointWords } from "./words";

const LIST = "m-0 flex list-none flex-col gap-1 p-0";

function Right({ children }: { children: ReactNode }) {
  return (
    <p className="m-0">
      <span aria-hidden="true">✓ </span>Right answer: {children}
    </p>
  );
}

function Picks({ choices, correct }: { choices: { id: string; text: string }[]; correct: string[] }) {
  return (
    <ul className={LIST}>
      {choices.map((c) => (
        <li key={c.id}>
          <span aria-hidden="true">{correct.includes(c.id) ? "✓ " : "○ "}</span>
          <Words text={c.text} />
          {correct.includes(c.id) ? <span> (right)</span> : null}
        </li>
      ))}
    </ul>
  );
}

export function MakeBody({ question, answerKey: key }: { question: Question; answerKey: Key | undefined }) {
  const math = () => (
    <Right>
      <MathText latex={key?.answer ?? ""} />
      {key?.form === "exact" ? " (written exactly so)" : ""}
    </Right>
  );
  switch (question.type) {
    case "number":
      return math();
    case "open":
      return <p className="m-0">Students write an answer. You look at it.</p>;
    case "choice":
      return <Picks choices={question.choices} correct={key?.correct ?? []} />;
    case "geometry":
      return question.labels ? <Picks choices={question.labels} correct={key?.correct ?? []} /> : math();
    case "steps":
      return (
        <>
          <p className="m-0">
            Start: <MathText latex={question.given} />
          </p>
          {math()}
        </>
      );
    case "graph":
      return (
        <Right>
          {key?.line !== undefined ? (
            <>
              any points on <MathText latex={key.line} />
            </>
          ) : (
            (key?.points ?? []).map(pointWords).join(", ")
          )}
        </Right>
      );
    case "table":
      return (
        <div className="w-full overflow-x-auto">
          <table className="border-collapse">
            <thead>
              <tr>
                {question.columns.map((c, i) => (
                  <th key={i} scope="col" className="border border-border p-2 text-start">
                    <Words text={c} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {question.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td key={c} className="border border-border p-2">
                      {cell !== null ? (
                        <Words text={cell} />
                      ) : (
                        <span>
                          <span aria-hidden="true">✓ </span>
                          {key?.cells?.[`${r},${c}`]}
                          <span className="sr-only"> (the student fills this)</span>
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "match":
      return (
        <ul className={LIST}>
          {question.items.map((item) => (
            <li key={item.id}>
              <Words text={item.text} /> goes with{" "}
              <Words text={question.targets.find((t) => t.id === key?.pairs?.[item.id])?.text ?? ""} />
            </li>
          ))}
        </ul>
      );
  }
}
