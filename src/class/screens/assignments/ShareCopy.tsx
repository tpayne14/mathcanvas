/** "Share a copy": makes the link, shows it once to be copied, and stops it. */
import { useEffect, useId, useRef, useState } from "react";
import { announce } from "../../../a11y/announcer";
import { Button, Dialog } from "../../../ui/base";
import { FOCUS_RING } from "../../../ui/base/styles";
import { isShared, makeShareLink, stopSharing } from "../../logic/assignments/share";
import { useAction } from "../hooks";
import { Problem, WRAP } from "../ui";

const SHARE_WARNING =
  "Anyone with this link who has a MathCanvas teacher account gets their own copy of the questions, answers and " +
  "board. Nothing about your students goes with it.";

function Sharing({
  userId,
  assignmentId,
  flush,
  onClose,
}: {
  userId: string;
  assignmentId: string;
  flush(): Promise<unknown>;
  onClose(): void;
}) {
  const [live, setLive] = useState<boolean | null>(null);
  const [link, setLink] = useState("");
  const [said, setSaid] = useState("");
  const action = useAction();
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const { run } = action;
  useEffect(() => void run(async () => setLive(await isShared(userId, assignmentId))), [run, userId, assignmentId]);
  const say = (words: string) => {
    setSaid(words);
    announce(words);
  };
  const make = () =>
    void run(async () => {
      // What is waiting to be saved goes first, so the copy has it.
      await flush();
      setLink(await makeShareLink(userId, assignmentId));
      setLive(true);
      say("Link made");
    });
  const stop = () =>
    void run(async () => {
      await stopSharing(userId, assignmentId);
      setLink("");
      setLive(false);
      say("Sharing stopped. The link no longer works.");
    });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      say("Link copied");
    } catch {
      field.current?.select();
      say("Couldn't copy by itself. The link is selected: copy it.");
    }
  };
  return (
    <Dialog open title="Share a copy" onClose={onClose}>
      <div className={`flex flex-col items-start gap-(--mc-size-gap) ${WRAP}`}>
        <p className="m-0">{SHARE_WARNING}</p>
        <p className="m-0">They get the assignment as it is when they open the link.</p>
        {link ? (
          <>
            <div className="flex w-full flex-col gap-1">
              <label htmlFor={id} className="text-(length:--mc-text-sm) text-muted">
                Share link
              </label>
              <textarea
                id={id}
                ref={field}
                readOnly
                rows={2}
                value={link}
                onFocus={(e) => e.currentTarget.select()}
                className={`field-sizing-content w-full min-h-(--mc-size-target) resize-none break-all rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-bg px-3 py-2 font-sans text-(length:--mc-text-base) leading-(--mc-leading) text-fg ${FOCUS_RING}`}
              />
            </div>
            <p className="m-0">Copy it now: it can't be shown again.</p>
            <Button variant="primary" onClick={() => void copy()}>
              Copy link
            </Button>
          </>
        ) : live ? (
          <p className="m-0">
            A link is working. It can't be shown again; a new link takes its place, and the old one stops working.
          </p>
        ) : null}
        {live !== null && !link ? (
          <Button variant="primary" aria-disabled={action.busy} onClick={make}>
            {live ? "Make a new link" : "Make a link"}
          </Button>
        ) : null}
        {live ? (
          <Button aria-disabled={action.busy} onClick={stop}>
            Stop sharing
          </Button>
        ) : null}
        {said ? <p className="m-0 font-bold">{said}</p> : null}
        <Problem failure={action.failure} />
      </div>
    </Dialog>
  );
}

export function ShareCopy(props: { userId: string; assignmentId: string; flush(): Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <Button aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Share a copy
      </Button>
      {open ? <Sharing {...props} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}
