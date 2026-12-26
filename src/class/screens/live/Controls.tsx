/** The live screens' controls over every screen: pause, show my board, tools. Each says what it has set. */
import { useState } from "react";
import type { ClassBody } from "../../../../shared/classes";
import { PAUSE_WORDS_MAX, type Tools } from "../../../../shared/live";
import { Button, Dialog, Switch } from "../../../ui/base";
import { api } from "../../logic/endpoints";
import type { Failure } from "../../logic/api";
import { useLoad } from "../hooks";
import { Go, NameField, Problem, WRAP } from "../ui";
import { SUPPORTS_NOTE } from "./words";

interface Common {
  onClose(): void;
  busy: boolean;
  failure: Failure | null;
}

export function PauseDialog({ onPause, onClose, busy, failure }: Common & { onPause(words: string): void }) {
  const [words, setWords] = useState("");
  return (
    <Dialog
      open
      title="Pause all screens"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" aria-disabled={busy} onClick={() => !busy && onPause(words)}>
            Pause
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-(--mc-size-gap)"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) onPause(words);
        }}
      >
        <NameField
          label="Words for the screens (you can leave this empty)"
          value={words}
          maxLength={PAUSE_WORDS_MAX}
          onChange={setWords}
        />
        <Problem failure={failure} />
      </form>
    </Dialog>
  );
}

export function ShowBoardDialog({
  c,
  userId,
  onShow,
  onClose,
  busy,
  failure,
}: Common & { c: ClassBody; userId: string; onShow(boardId: string, name: string): void }) {
  const loaded = useLoad(c.id, () => api.boards(userId));
  const boards = loaded.data?.boards.filter((b) => b.organizationId === c.organizationId);
  return (
    <Dialog open title="Show my board" onClose={onClose}>
      <div className="flex flex-col items-stretch gap-(--mc-size-gap)">
        <p className="m-0">Every screen in the class shows it, to look at only.</p>
        {boards?.map((b) => (
          <Button key={b.id} aria-disabled={busy} onClick={() => !busy && onShow(b.id, b.name)}>
            <span className={WRAP}>{b.name}</span>
          </Button>
        ))}
        {boards && !boards.length ? (
          <p className="m-0">
            You have no boards in this school yet. <Go to={{ name: "boards" }}>My boards</Go>
          </p>
        ) : null}
        <Problem failure={loaded.failure ?? failure} />
      </div>
    </Dialog>
  );
}

export function ToolsDialog({
  tools,
  onChange,
  onClose,
  failure,
}: Common & { tools: Tools; onChange(t: Tools): void }) {
  return (
    <Dialog open title="Tools for everyone" onClose={onClose} footer={<Button onClick={onClose}>Done</Button>}>
      <div className="flex flex-col gap-(--mc-size-gap)">
        <Switch
          label="Calculator"
          checked={tools.calculator}
          onCheckedChange={(calculator) => onChange({ ...tools, calculator })}
        />
        <Switch label="Hints" checked={tools.hints} onCheckedChange={(hints) => onChange({ ...tools, hints })} />
        <p className="m-0 text-muted">{SUPPORTS_NOTE}</p>
        <Problem failure={failure} />
      </div>
    </Dialog>
  );
}
