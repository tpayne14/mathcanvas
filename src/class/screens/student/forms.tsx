/** Typing a code: a personal one of one's own, or the class's with a name. */
import { useState, type FormEvent } from "react";
import { Button, Field } from "../../../ui/base";
import { joinWithClassCode, joinWithCode, type JoinProblem } from "../../logic/student";
import { NameField, STACK } from "../ui";
import { joinWords } from "./words";

function useTry() {
  const [problem, setProblem] = useState<JoinProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (what: () => Promise<JoinProblem | null>) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    setProblem(await what());
    setBusy(false);
  };
  return { problem, busy, run };
}

const Words = ({ problem }: { problem: JoinProblem | null }) =>
  problem ? (
    <p role="alert" className="m-0 rounded-(--mc-radius) bg-warn-bg p-3">
      {joinWords(problem)}
    </p>
  ) : null;

export function PersonalCodeForm({ shared }: { shared: boolean }) {
  const [code, setCode] = useState("");
  const { problem, busy, run } = useTry();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(() => joinWithCode(code, shared));
  };
  return (
    <form noValidate className={STACK} onSubmit={submit}>
      <Field
        label="Your personal code"
        data-text-entry=""
        value={code}
        maxLength={20}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        onChange={(e) => setCode(e.target.value)}
      />
      <Words problem={problem} />
      <Button type="submit" variant="primary" aria-disabled={busy || !code.trim()}>
        Join with my code
      </Button>
    </form>
  );
}

/** `asName`: false for a student already signed in, who asks as themselves. */
export function ClassCodeForm({ shared, asName }: { shared: boolean; asName: boolean }) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const { problem, busy, run } = useTry();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(() => joinWithClassCode(code, asName ? name : null, shared));
  };
  return (
    <form noValidate className={STACK} onSubmit={submit}>
      <Field
        label="Class code"
        data-text-entry=""
        value={code}
        maxLength={20}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        onChange={(e) => setCode(e.target.value)}
      />
      {asName ? (
        <NameField label="Your first name and last initial" value={name} maxLength={80} onChange={setName} />
      ) : null}
      <Words problem={problem} />
      <Button type="submit" variant="primary" aria-disabled={busy || !code.trim() || (asName && !name.trim())}>
        Ask to join
      </Button>
    </form>
  );
}
