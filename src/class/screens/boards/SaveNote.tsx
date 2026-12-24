/** Where the open board's work is, in words, with what can be done about it. */
import { useState } from "react";
import { CloudCheck, CloudOff } from "lucide-react";
import { Button, Dialog } from "../../../ui/base";
import { downloadDocument } from "../../../persistence/file";
import type { OpenBoard } from "../../logic/boards/open";
import { useStatus } from "./status";
import { also, where } from "./words";

/**
 * On the board when something needs saying: a few words, and the whole of it (with what to do) a press away. The words
 * in full don't fit beside the zoom buttons on a narrow screen with large text.
 */
export function SaveWarning({ board }: { board: OpenBoard }) {
  const status = useStatus(board);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="danger" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <CloudOff size={20} aria-hidden="true" />
        {status.device === "failed" ? "Not saved" : "Not sent"}
      </Button>
      <Dialog open={open} title="Your work" onClose={() => setOpen(false)}>
        <SaveNote board={board} />
      </Dialog>
    </>
  );
}

export function SaveNote({ board }: { board: OpenBoard }) {
  const status = useStatus(board);
  const said = where(status);
  const more = also(status);
  const Icon = said.warn ? CloudOff : CloudCheck;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-(--mc-size-gap)">
      <Icon size={16} aria-hidden="true" className="shrink-0" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{[said.words, ...more].join(" ")}</span>
      {status.server === "full" || status.server === "server" ? (
        <Button onClick={() => board.sync.wake()}>Try again</Button>
      ) : null}
      {status.server === "signed_out" ? (
        <a href="/class" className="underline">
          Sign in
        </a>
      ) : null}
      {status.device === "failed" || status.server === "gone" || status.server === "full" || status.bad ? (
        <Button onClick={() => downloadDocument(board.workspace.store.getState().doc)}>Save a copy</Button>
      ) : null}
    </div>
  );
}
