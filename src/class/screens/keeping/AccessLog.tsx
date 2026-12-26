/** An access log, newest first: who did what and when, more on request, and a filter by what was done. */
import { useState } from "react";
import { LOG_ACTIONS, type AccessLogBody } from "../../../../shared/accessLog";
import { Button } from "../../../ui/base";
import { ShellKeyHint } from "../../../ui/shell/KeyHint";
import { failureOf, type Failure } from "../../logic/api";
import { useLoad } from "../hooks";
import { LIST, Problem, ROW, Select, WRAP } from "../ui";
import { ACTION_LABELS, logTime, logWords } from "./words";

export function LogList({ load }: { load(before?: string): Promise<AccessLogBody> }) {
  const first = useLoad("log", () => load());
  /** The pages after the first, as asked for. */
  const [older, setOlder] = useState<AccessLogBody[]>([]);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState("");
  const pages = first.data ? [first.data, ...older] : [];
  const lines = first.data ? pages.flatMap((p) => p.lines) : null;
  const next = pages.at(-1)?.next ?? null;

  const more = async () => {
    if (busy || !next) return;
    setBusy(true);
    setFailure(null);
    try {
      const page = await load(next);
      setOlder((now) => [...now, page]);
    } catch (caught) {
      setFailure(failureOf(caught));
    }
    setBusy(false);
  };

  const shown = lines?.filter((l) => !kind || l.action === kind);
  return (
    <div className="flex flex-col items-start gap-3">
      <Select
        label="Show"
        value={kind}
        onChange={setKind}
        options={[
          { value: "", label: "Everything" },
          ...LOG_ACTIONS.map((a) => ({ value: a, label: ACTION_LABELS[a] })),
        ]}
      />
      <Problem failure={first.failure} onRetry={() => void first.reload()} />
      <Problem failure={failure} onRetry={() => void more()} />
      {lines === null && !first.failure ? <p>Loading…</p> : null}
      {lines?.length === 0 ? <p>Nothing in the log yet.</p> : null}
      {lines?.length && !shown?.length ? (
        <p>Nothing of that kind in the lines shown so far. Load more looks further back.</p>
      ) : null}
      <ul className={`${LIST} w-full`} aria-label="Access log">
        {shown?.map((line) => (
          <li key={line.id} className={ROW}>
            <span className={WRAP}>{logWords(line)}</span>
            <span className="text-muted">{logTime(line.at)}</span>
          </li>
        ))}
      </ul>
      {next ? (
        <Button aria-disabled={busy} onClick={() => void more()}>
          Load more
        </Button>
      ) : null}
      <ShellKeyHint context={{ kind: "mode", mode: "accessLog" }} />
    </div>
  );
}
