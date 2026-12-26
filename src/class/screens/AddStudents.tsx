/** Adding students by typing, pasting or a CSV file, checking first whether some are students one already teaches. */
import { useState, type ChangeEvent } from "react";
import type { ClassBody } from "../../../shared/classes";
import { ROSTER_MAX } from "../../../shared/roster";
import { Button } from "../../ui/base";
import { FOCUS_RING, TARGET } from "../../ui/base/styles";
import { api } from "../logic/endpoints";
import { may } from "../logic/permissions";
import { navigate } from "../logic/router";
import { findCandidates, readRoster, sendable, toAdd, type Candidate } from "../logic/roster";
import { useAction } from "./hooks";
import { useReadOnly } from "./keeping/useReadOnly";
import { setNotice } from "./notice";
import { CHECK, CHECKBOX, Go, LIST, Problem, ROW, STACK, WRAP } from "./ui";
import { NAME_PROBLEMS } from "./words";

const EXAMPLE = "First name,Last name\nMaya,R.\nMaximiliano-Alexander,V.";

export function AddStudents({ c }: { c: ClassBody }) {
  const [input, setInput] = useState("");
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [fileNote, setFileNote] = useState("");
  const action = useAction();
  const roster = readRoster(input);

  const { off } = useReadOnly();
  if (!may(c).change) return <p>Students can't be added to this class.</p>;

  const send = async (list: Candidate[]) => {
    const added = await api.addStudents(c.id, toAdd(list));
    const n = added.students.length;
    setNotice(n === 1 ? "1 student added." : `${n} students added.`);
    navigate({ name: "students", classId: c.id });
  };

  const add = () =>
    action.run(async () => {
      const found = await findCandidates(c.id, roster);
      if (found.some((f) => f.matches.length)) setCandidates(found);
      else await send(found);
    });

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setInput(await file.text());
    setFileNote(`${file.name} is in the box above. Check it, then add.`);
    event.target.value = "";
  };

  if (candidates) {
    const set = (index: number, sameAs: string | null) =>
      setCandidates(candidates.map((x, i) => (i === index ? { ...x, sameAs } : x)));
    return (
      <div className={STACK}>
        <p className="m-0">
          Some of these names are students you already teach. Choose the same student to keep them as one person.
        </p>
        <ul className={`${LIST} w-full`} aria-label="Possible matches">
          {candidates.map((candidate, index) =>
            candidate.matches.length ? (
              <li key={index} className={ROW}>
                <fieldset className="m-0 min-w-0 border-0 p-0">
                  <legend className={`p-0 font-bold ${WRAP}`}>{candidate.name}</legend>
                  <div className="flex flex-col gap-(--mc-size-gap)">
                    {[null, ...candidate.matches].map((studentId, n) => (
                      <label key={n} className={CHECK}>
                        <input
                          type="radio"
                          name={`match-${index}`}
                          className={CHECKBOX}
                          checked={candidate.sameAs === studentId}
                          onChange={() => set(index, studentId)}
                        />
                        <span className={WRAP}>
                          {studentId === null
                            ? "A new student"
                            : `The student you already teach${candidate.matches.length > 1 ? ` (${n})` : ""}`}
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </li>
            ) : null,
          )}
        </ul>
        <Problem failure={action.failure} />
        <p className="m-0 flex flex-wrap gap-(--mc-size-gap)">
          <Button onClick={() => setCandidates(null)}>Back to the list</Button>
          <Button
            variant="primary"
            aria-disabled={action.busy}
            onClick={() => void action.run(() => send(candidates))}
            {...off}
          >
            Add students
          </Button>
        </p>
      </div>
    );
  }

  const count = roster.rows.length;
  return (
    <div className={STACK}>
      <div className="flex w-full flex-col gap-1">
        <label htmlFor="names" className="font-bold">
          Names, one on each line
        </label>
        <span id="names-hint" className="text-muted">
          Type them or paste a list. A first name and last initial is enough.
        </span>
        <textarea
          id="names"
          rows={8}
          aria-describedby="names-hint"
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            setFileNote("");
          }}
          className={`field-sizing-content min-h-48 w-full rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-bg p-3 font-sans text-(length:--mc-text-base) text-fg ${FOCUS_RING}`}
        />
      </div>
      <div className="flex w-full flex-col gap-1">
        <label htmlFor="csv" className="font-bold">
          Or choose a CSV file
        </label>
        <span id="csv-hint" className="text-muted">
          Lay it out like this:
        </span>
        <pre className="m-0 w-full overflow-x-auto rounded-(--mc-radius) bg-surface p-3 whitespace-pre-wrap [overflow-wrap:anywhere]">
          {EXAMPLE}
        </pre>
        <input
          id="csv"
          type="file"
          accept=".csv,.txt,text/csv,text/plain"
          aria-describedby="csv-hint"
          onChange={(e) => void choose(e)}
          className={`w-full max-w-full text-(length:--mc-text-base) ${TARGET} ${FOCUS_RING}`}
        />
        <p role="status" className="m-0">
          {fileNote}
        </p>
      </div>
      <div role="status">
        {count ? (
          <p className="m-0 font-bold">
            {count === 1 ? "1 name." : `${count} names.`}
            {roster.rows.some((r) => r.duplicate)
              ? " Some names are there twice: that's fine if they're two people."
              : ""}
          </p>
        ) : null}
        {roster.tooMany ? <p className="m-0">That is more than {ROSTER_MAX} names. Add them in two goes.</p> : null}
        {roster.problems.length ? (
          <ul className="m-0">
            {roster.problems.slice(0, 5).map((p) => (
              <li key={`${p.line}-${p.problem}`}>
                Line {p.line} {NAME_PROBLEMS[p.problem]}.
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <Problem failure={action.failure} />
      <p className="m-0 flex flex-wrap items-center gap-(--mc-size-gap)">
        <Button variant="primary" aria-disabled={action.busy || !sendable(roster)} onClick={() => void add()} {...off}>
          Add students
        </Button>
        <Go to={{ name: "students", classId: c.id }}>Cancel</Go>
      </p>
    </div>
  );
}
